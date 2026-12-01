import { eq } from 'drizzle-orm'
import { createTestDb, type TestDb } from '@tests/support/db'
import { makeBook, makeCopy, makeLoan, makeSettings, makeStudent, makeUser } from '@tests/factories'
import { auditLog, copies, holdQueue, notifications } from '@/db/schema'
import { fixedClock } from '@/lib/clock'
import { registerLoan, registerReturn } from '@/modules/loans/service'
import { FakeMessageSender } from '@/modules/notifications/sender'
import {
  booksWithoutAvailable,
  cancelHold,
  expireHolds,
  holdDeadline,
  holdReadyText,
  joinQueue,
  listQueues,
  notifyHold,
} from './holds'

const clock = fixedClock('2026-12-01')
let db: TestDb
let userId: number
let sender: FakeMessageSender
beforeEach(async () => {
  db = await createTestDb()
  userId = (await makeUser(db)).id
  sender = new FakeMessageSender()
  await makeSettings(db, { holdPickupDays: 2 })
})

/** Título com um único exemplar, emprestado. */
async function scenario() {
  const book = await makeBook(db, { title: 'Iracema' })
  const copy = await makeCopy(db, { book, code: 'IR-1' })
  const loan = await makeLoan(db, { copy, dueDate: '2026-12-05' })
  const ana = await makeStudent(db, { name: 'Ana', registration: 'A1', telegramChatId: '11' })
  const bia = await makeStudent(db, { name: 'Bia', registration: 'B2', telegramChatId: '22' })
  return { book, copy, loan, ana, bia }
}

async function copyStatus(id: number) {
  const [c] = await db.select({ s: copies.status }).from(copies).where(eq(copies.id, id))
  return c!.s
}

describe('US12 Fila de reserva — regras', () => {
  it('prazo para retirar: hoje + dias da escola', () => {
    expect(holdDeadline('2026-12-01', 2)).toBe('2026-12-03')
    expect(holdDeadline('2026-12-31', 2)).toBe('2027-01-02')
  })

  it('[US12-CA3] aviso traz aluno, título e o prazo para retirar', () => {
    const text = holdReadyText({ studentName: 'Ana', bookTitle: 'Iracema', holdUntil: '2026-12-03' })

    expect(text).toContain('Ana')
    expect(text).toContain('"Iracema"')
    expect(text).toContain('03/12/2026')
  })
})

describe('US12 Entrar na fila', () => {
  it('coloca o aluno na fila pela matrícula e registra no histórico', async () => {
    const { book } = await scenario()

    const r = await joinQueue(db, clock, userId, { bookId: book.id, registration: ' A1 ' })

    expect(r).toMatchObject({ studentName: 'Ana', bookTitle: 'Iracema' })
    const [log] = await db.select().from(auditLog)
    expect(log).toMatchObject({ action: 'fila.entrar', entityId: r.holdId })
  })

  it('[US12-CA1] não aceita fila para título com exemplar disponível', async () => {
    const { book } = await scenario()
    await makeCopy(db, { book })

    await expect(joinQueue(db, clock, userId, { bookId: book.id, registration: 'A1' })).rejects.toMatchObject(
      {
        code: 'HOLD_AVAILABLE',
      },
    )
  })

  it('[US12-CA2] o aluno não entra duas vezes na fila do mesmo título', async () => {
    const { book } = await scenario()
    await joinQueue(db, clock, userId, { bookId: book.id, registration: 'A1' })

    await expect(joinQueue(db, clock, userId, { bookId: book.id, registration: 'A1' })).rejects.toMatchObject(
      {
        code: 'HOLD_DUPLICATE',
      },
    )
  })

  it('aluno transferido, aluno ou livro inexistente', async () => {
    const { book } = await scenario()
    await makeStudent(db, { registration: 'T9', status: 'transferido' })

    await expect(joinQueue(db, clock, userId, { bookId: book.id, registration: 'T9' })).rejects.toMatchObject(
      {
        code: 'HOLD_TRANSFERRED',
      },
    )
    await expect(joinQueue(db, clock, userId, { bookId: book.id, registration: 'X' })).rejects.toThrow(
      'Aluno não encontrado',
    )
    await expect(joinQueue(db, clock, userId, { bookId: 999, registration: 'A1' })).rejects.toThrow(
      'Livro não encontrado',
    )
  })

  it('lista só títulos sem exemplar disponível para a fila', async () => {
    await scenario()
    await makeCopy(db, { book: await makeBook(db, { title: 'Com exemplar' }) })

    expect((await booksWithoutAvailable(db)).map((b) => b.title)).toEqual(['Iracema'])
  })
})

describe('US12 Devolução com fila', () => {
  it('[US12-CA3] devolvido em bom estado: fica separado só para o primeiro da fila', async () => {
    const { book, copy, loan } = await scenario()
    await joinQueue(db, clock, userId, { bookId: book.id, registration: 'A1' })
    await joinQueue(db, clock, userId, { bookId: book.id, registration: 'B2' })

    const ret = await registerReturn(db, clock, userId, { loanId: loan.id, condition: 'ok' })

    expect(ret.hold).toMatchObject({
      studentName: 'Ana',
      chatId: '11',
      copyCode: 'IR-1',
      holdUntil: '2026-12-03',
    })
    expect(await copyStatus(copy.id)).toBe('separado')
    const queue = await listQueues(db)
    expect(queue.map((q) => [q.position, q.studentName, q.status])).toEqual([
      [1, 'Ana', 'avisado'],
      [2, 'Bia', 'aguardando'],
    ])
  })

  it('[US12-CA3] o aviso vai só para o primeiro da fila e fica registrado', async () => {
    const { book, loan } = await scenario()
    await joinQueue(db, clock, userId, { bookId: book.id, registration: 'A1' })
    await joinQueue(db, clock, userId, { bookId: book.id, registration: 'B2' })
    const ret = await registerReturn(db, clock, userId, { loanId: loan.id, condition: 'ok' })

    await notifyHold(db, clock, sender, ret.hold!)

    expect(sender.sent.map((m) => m.to)).toEqual(['11'])
    const [n] = await db.select().from(notifications)
    expect(n).toMatchObject({ kind: 'reserva_disponivel', holdId: ret.hold!.holdId, status: 'enviado' })
  })

  it('sem fila, o exemplar devolvido volta a ficar disponível', async () => {
    const { copy, loan } = await scenario()

    const ret = await registerReturn(db, clock, userId, { loanId: loan.id, condition: 'ok' })

    expect(ret.hold).toBeNull()
    expect(await copyStatus(copy.id)).toBe('disponivel')
  })

  it('exemplar devolvido danificado não vai para a fila', async () => {
    const { book, copy, loan } = await scenario()
    await joinQueue(db, clock, userId, { bookId: book.id, registration: 'A1' })

    const ret = await registerReturn(db, clock, userId, { loanId: loan.id, condition: 'danificado' })

    expect(ret.hold).toBeNull()
    expect(await copyStatus(copy.id)).toBe('danificado')
  })

  it('o exemplar separado só pode ser emprestado para o aluno da vez, e a reserva fica atendida', async () => {
    const { book, copy, loan, ana, bia } = await scenario()
    await joinQueue(db, clock, userId, { bookId: book.id, registration: 'A1' })
    await registerReturn(db, clock, userId, { loanId: loan.id, condition: 'ok' })

    await expect(
      registerLoan(db, clock, userId, { studentId: bia.id, copyId: copy.id }),
    ).rejects.toMatchObject({
      code: 'LOAN_BLOCKED',
    })
    await registerLoan(db, clock, userId, { studentId: ana.id, copyId: copy.id })

    const [h] = await db.select().from(holdQueue)
    expect(h!.status).toBe('atendida')
    expect(await listQueues(db)).toEqual([])
  })
})

describe('US12 Prazo de retirada (CA4) e cancelamento', () => {
  async function separatedForAna() {
    const s = await scenario()
    await joinQueue(db, clock, userId, { bookId: s.book.id, registration: 'A1' })
    await joinQueue(db, clock, userId, { bookId: s.book.id, registration: 'B2' })
    await registerReturn(db, clock, userId, { loanId: s.loan.id, condition: 'ok' })
    return s
  }

  it('[US12-CA4] não retirado no prazo: a reserva expira e passa para o próximo, que é avisado', async () => {
    const { copy } = await separatedForAna()

    expect(await expireHolds(db, fixedClock('2026-12-03'), sender)).toEqual({
      expired: 0,
      passedOn: 0,
      notified: 0,
    })
    const r = await expireHolds(db, fixedClock('2026-12-04'), sender)

    expect(r).toEqual({ expired: 1, passedOn: 1, notified: 1 })
    expect(sender.sent.map((m) => m.to)).toEqual(['22'])
    expect((await listQueues(db)).map((q) => [q.studentName, q.status, q.holdUntil])).toEqual([
      ['Bia', 'avisado', '2026-12-06'],
    ])
    expect(await copyStatus(copy.id)).toBe('separado')
  })

  it('[US12-CA4] sem próximo na fila, o exemplar volta a ficar disponível; rodar de novo não faz nada', async () => {
    const s = await scenario()
    await joinQueue(db, clock, userId, { bookId: s.book.id, registration: 'A1' })
    await registerReturn(db, clock, userId, { loanId: s.loan.id, condition: 'ok' })

    await expireHolds(db, fixedClock('2026-12-04'), sender)
    const again = await expireHolds(db, fixedClock('2026-12-04'), sender)

    expect(again).toEqual({ expired: 0, passedOn: 0, notified: 0 })
    expect(await copyStatus(s.copy.id)).toBe('disponivel')
  })

  it('cancelar a reserva separada passa o exemplar para o próximo', async () => {
    await separatedForAna()
    const [ana] = await listQueues(db)

    const r = await cancelHold(db, clock, sender, userId, ana!.holdId)

    expect(r).toEqual({ passedTo: 'Bia' })
    expect(sender.sent.map((m) => m.to)).toEqual(['22'])
  })

  it('cancelar reserva já encerrada ou inexistente', async () => {
    await separatedForAna()
    const [ana] = await listQueues(db)
    await cancelHold(db, clock, sender, userId, ana!.holdId)

    await expect(cancelHold(db, clock, sender, userId, ana!.holdId)).rejects.toMatchObject({
      code: 'HOLD_NOT_ACTIVE',
    })
    await expect(cancelHold(db, clock, sender, userId, 999)).rejects.toThrow('Reserva não encontrado')
  })
})
