import { addDays, format, parseISO } from 'date-fns'
import { and, asc, count, eq, inArray, lt } from 'drizzle-orm'
import { books, copies, holdQueue, students } from '@/db/schema'
import type { Db } from '@/db/types'
import type { Clock, IsoDate } from '@/lib/clock'
import { BusinessError, NotFoundError } from '@/lib/errors'
import { getSettings } from '@/lib/settings'
import * as audit from '@/modules/audit/service'
import type { MessageSender } from '@/modules/notifications/sender'
import { deliver } from '@/modules/notifications/service'

// US12: fila de reserva do aluno para títulos sem exemplar disponível.

const ACTIVE = ['aguardando', 'avisado'] as const
const dateBr = (iso: IsoDate) => iso.split('-').reverse().join('/')

/** Texto do aviso de que o livro reservado está separado (US12-CA3). */
export function holdReadyText(input: { studentName: string; bookTitle: string; holdUntil: IsoDate }): string {
  return (
    `Olá! A biblioteca da escola separou o livro "${input.bookTitle}" reservado para ${input.studentName}. ` +
    `Ele fica guardado até ${dateBr(input.holdUntil)}; depois disso passa para o próximo da fila.`
  )
}

/** Último dia para retirar: hoje + prazo da escola (US12-CA4). */
export function holdDeadline(today: IsoDate, pickupDays: number): IsoDate {
  return format(addDays(parseISO(today), Math.max(1, pickupDays)), 'yyyy-MM-dd')
}

export interface HoldOffer {
  holdId: number
  studentName: string
  chatId: string | null
  bookTitle: string
  copyCode: string
  holdUntil: IsoDate
}

/**
 * Entrada na fila (US12). CA1: só para título sem exemplar disponível. CA2: o aluno não entra duas vezes na fila
 * ativa do mesmo título (também garantido por índice único). Aluno transferido não entra.
 */
export async function joinQueue(
  db: Db,
  clock: Clock,
  userId: number,
  input: { bookId: number; registration: string },
) {
  return db.transaction(async (tx) => {
    const [book] = await tx.select().from(books).where(eq(books.id, input.bookId)).for('update')
    if (!book || !book.active) throw new NotFoundError('Livro')
    const [student] = await tx
      .select()
      .from(students)
      .where(eq(students.registration, input.registration.replace(/\s+/g, '')))
    if (!student) throw new NotFoundError('Aluno')
    if (student.status === 'transferido')
      throw new BusinessError('Aluno transferido não pode reservar.', 'HOLD_TRANSFERRED')
    const [available] = await tx
      .select({ n: count() })
      .from(copies)
      .where(and(eq(copies.bookId, book.id), eq(copies.status, 'disponivel')))
    if ((available?.n ?? 0) > 0)
      throw new BusinessError(
        'Este título tem exemplar disponível: faça o empréstimo direto.',
        'HOLD_AVAILABLE',
      )
    const [already] = await tx
      .select({ id: holdQueue.id })
      .from(holdQueue)
      .where(
        and(
          eq(holdQueue.bookId, book.id),
          eq(holdQueue.studentId, student.id),
          inArray(holdQueue.status, [...ACTIVE]),
        ),
      )
    if (already) throw new BusinessError(`${student.name} já está na fila deste título.`, 'HOLD_DUPLICATE')
    const [hold] = await tx
      .insert(holdQueue)
      .values({ bookId: book.id, studentId: student.id, createdAt: clock.now() })
      .returning()
    await audit.append(tx, {
      userId,
      action: 'fila.entrar',
      entity: 'hold',
      entityId: hold!.id,
      payload: { bookId: book.id, studentId: student.id },
    })
    return { holdId: hold!.id, studentName: student.name, bookTitle: book.title }
  })
}

/**
 * Separa o exemplar para o primeiro da fila do título (US12-CA3), ou o libera se não houver fila.
 * Chamada dentro da transação da devolução e da expiração. Não envia mensagem: quem chama avisa depois.
 */
export async function reserveForQueue(tx: Db, clock: Clock, copyId: number): Promise<HoldOffer | null> {
  const [copy] = await tx
    .select({ id: copies.id, code: copies.code, bookId: copies.bookId, bookTitle: books.title })
    .from(copies)
    .innerJoin(books, eq(books.id, copies.bookId))
    .where(eq(copies.id, copyId))
  if (!copy) return null
  const [next] = await tx
    .select({ id: holdQueue.id, studentName: students.name, chatId: students.telegramChatId })
    .from(holdQueue)
    .innerJoin(students, eq(students.id, holdQueue.studentId))
    .where(and(eq(holdQueue.bookId, copy.bookId), eq(holdQueue.status, 'aguardando')))
    .orderBy(asc(holdQueue.createdAt), asc(holdQueue.id))
    .limit(1)
    .for('update', { of: holdQueue })
  if (!next) {
    await tx.update(copies).set({ status: 'disponivel' }).where(eq(copies.id, copy.id))
    return null
  }
  const settings = await getSettings(tx)
  const holdUntil = holdDeadline(clock.today(), settings.holdPickupDays)
  await tx
    .update(holdQueue)
    .set({ status: 'avisado', copyId: copy.id, notifiedAt: clock.now(), holdUntil })
    .where(eq(holdQueue.id, next.id))
  await tx.update(copies).set({ status: 'separado' }).where(eq(copies.id, copy.id))
  return {
    holdId: next.id,
    studentName: next.studentName,
    chatId: next.chatId,
    bookTitle: copy.bookTitle,
    copyCode: copy.code,
    holdUntil,
  }
}

/** Avisa pelo Telegram o aluno que teve o livro separado (registrado em notifications). */
export async function notifyHold(db: Db, clock: Clock, sender: MessageSender, offer: HoldOffer) {
  return deliver(db, clock, sender, {
    kind: 'reserva_disponivel',
    chatId: offer.chatId,
    body: holdReadyText(offer),
    holdId: offer.holdId,
  })
}

/**
 * US12-CA4: rotina diária. Separação vencida (prazo de retirada passou) expira e o exemplar vai para o próximo da
 * fila, que é avisado; sem fila, o exemplar volta a ficar disponível. Idempotente.
 */
export async function expireHolds(db: Db, clock: Clock, sender: MessageSender) {
  const today = clock.today()
  const offers: HoldOffer[] = []
  let expired = 0
  await db.transaction(async (tx) => {
    const due = await tx
      .select({ id: holdQueue.id, copyId: holdQueue.copyId })
      .from(holdQueue)
      .where(and(eq(holdQueue.status, 'avisado'), lt(holdQueue.holdUntil, today)))
      .for('update')
    for (const h of due) {
      await tx.update(holdQueue).set({ status: 'expirada' }).where(eq(holdQueue.id, h.id))
      expired++
      if (h.copyId) {
        const offer = await reserveForQueue(tx, clock, h.copyId)
        if (offer) offers.push(offer)
      }
    }
  })
  let notified = 0
  for (const offer of offers) if ((await notifyHold(db, clock, sender, offer)).ok) notified++
  return { expired, passedOn: offers.length, notified }
}

/** Cancela a reserva (o aluno desistiu). Se o exemplar estava separado, vai para o próximo da fila. */
export async function cancelHold(
  db: Db,
  clock: Clock,
  sender: MessageSender,
  userId: number,
  holdId: number,
) {
  const offer = await db.transaction(async (tx) => {
    const [h] = await tx.select().from(holdQueue).where(eq(holdQueue.id, holdId)).for('update')
    if (!h) throw new NotFoundError('Reserva')
    if (!ACTIVE.includes(h.status as (typeof ACTIVE)[number]))
      throw new BusinessError('Esta reserva não está mais ativa.', 'HOLD_NOT_ACTIVE')
    await tx.update(holdQueue).set({ status: 'cancelada' }).where(eq(holdQueue.id, holdId))
    await audit.append(tx, { userId, action: 'fila.cancelar', entity: 'hold', entityId: holdId })
    return h.status === 'avisado' && h.copyId ? reserveForQueue(tx, clock, h.copyId) : null
  })
  if (offer) await notifyHold(db, clock, sender, offer)
  return { passedTo: offer?.studentName ?? null }
}

/** Reserva separada para este aluno e exemplar, se houver (para o balcão liberar o empréstimo). */
export async function heldForStudent(db: Db, copyId: number, studentId: number) {
  const [h] = await db
    .select({ id: holdQueue.id })
    .from(holdQueue)
    .where(
      and(eq(holdQueue.copyId, copyId), eq(holdQueue.studentId, studentId), eq(holdQueue.status, 'avisado')),
    )
  return h ?? null
}

export interface QueueEntry {
  holdId: number
  bookId: number
  bookTitle: string
  studentName: string
  className: string
  status: 'aguardando' | 'avisado'
  position: number
  holdUntil: IsoDate | null
  copyCode: string | null
}

/** Filas ativas, por título e em ordem de chegada. */
export async function listQueues(db: Db): Promise<QueueEntry[]> {
  const rows = await db
    .select({
      holdId: holdQueue.id,
      bookId: books.id,
      bookTitle: books.title,
      studentName: students.name,
      className: students.className,
      status: holdQueue.status,
      holdUntil: holdQueue.holdUntil,
      copyCode: copies.code,
    })
    .from(holdQueue)
    .innerJoin(books, eq(books.id, holdQueue.bookId))
    .innerJoin(students, eq(students.id, holdQueue.studentId))
    .leftJoin(copies, eq(copies.id, holdQueue.copyId))
    .where(inArray(holdQueue.status, [...ACTIVE]))
    .orderBy(asc(books.title), asc(holdQueue.createdAt), asc(holdQueue.id))
  const pos = new Map<number, number>()
  return rows.map((r) => {
    const p = (pos.get(r.bookId) ?? 0) + 1
    pos.set(r.bookId, p)
    return { ...r, status: r.status as 'aguardando' | 'avisado', position: p }
  })
}

/** Títulos ativos sem exemplar disponível (os únicos que aceitam fila, CA1). */
export async function booksWithoutAvailable(db: Db) {
  const all = await db
    .select({ id: books.id, title: books.title, status: copies.status })
    .from(books)
    .leftJoin(copies, eq(copies.bookId, books.id))
    .where(eq(books.active, true))
    .orderBy(asc(books.title))
  const map = new Map<number, { id: number; title: string; available: boolean }>()
  for (const r of all) {
    const b = map.get(r.id) ?? { id: r.id, title: r.title, available: false }
    if (r.status === 'disponivel') b.available = true
    map.set(r.id, b)
  }
  return [...map.values()].filter((b) => !b.available).map(({ id, title }) => ({ id, title }))
}
