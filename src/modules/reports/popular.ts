import 'server-only'
import { and, asc, count, desc, eq, gte, inArray, lt } from 'drizzle-orm'
import { books, copies, holdQueue, loans } from '@/db/schema'
import type { Db } from '@/db/types'
import { schoolDayRange, type IsoDate } from '@/lib/clock'
import { getDeps } from '@/lib/deps'
import { requireRole } from '@/lib/session'

// US14: títulos mais procurados (para decidir compras).

export interface Period {
  from: IsoDate
  to: IsoDate
}

export interface PopularTitle {
  bookId: number
  title: string
  author: string
  loans: number
}

export interface WaitingTitle {
  bookId: number
  title: string
  author: string
  waiting: number
}

export interface PopularReport {
  titles: PopularTitle[]
  waiting: WaitingTitle[]
}

const ISO = /^\d{4}-\d{2}-\d{2}$/

/** CA1: o período é obrigatório (sem período padrão, ao contrário do painel). */
export function parsePeriod(params: { de?: string; ate?: string }): Period | { error: string } {
  const from = params.de?.trim()
  const to = params.ate?.trim()
  if (!from || !to || !ISO.test(from) || !ISO.test(to))
    return { error: 'Informe a data inicial e a data final do período.' }
  if (from > to) return { error: 'A data inicial deve ser anterior ou igual à data final.' }
  return { from, to }
}

/** CA2: títulos emprestados no período, do mais para o menos emprestado (empate: ordem alfabética). */
export async function popularTitles(db: Db, period: Period): Promise<PopularTitle[]> {
  const { start, end } = schoolDayRange(period.from, period.to)
  const n = count(loans.id)
  return db
    .select({ bookId: books.id, title: books.title, author: books.author, loans: n })
    .from(loans)
    .innerJoin(copies, eq(copies.id, loans.copyId))
    .innerJoin(books, eq(books.id, copies.bookId))
    .where(and(gte(loans.loanedAt, start), lt(loans.loanedAt, end)))
    .groupBy(books.id, books.title, books.author)
    .orderBy(desc(n), asc(books.title))
}

/** CA3: títulos com reserva pendente (aguardando ou avisado) e nenhum exemplar disponível agora. */
export async function waitingTitles(db: Db): Promise<WaitingTitle[]> {
  const n = count(holdQueue.id)
  const rows = await db
    .select({ bookId: books.id, title: books.title, author: books.author, waiting: n })
    .from(holdQueue)
    .innerJoin(books, eq(books.id, holdQueue.bookId))
    .where(inArray(holdQueue.status, ['aguardando', 'avisado']))
    .groupBy(books.id, books.title, books.author)
    .orderBy(desc(n), asc(books.title))
  if (rows.length === 0) return []
  const available = await db
    .selectDistinct({ bookId: copies.bookId })
    .from(copies)
    .where(
      and(
        eq(copies.status, 'disponivel'),
        inArray(
          copies.bookId,
          rows.map((r) => r.bookId),
        ),
      ),
    )
  const withCopy = new Set(available.map((a) => a.bookId))
  return rows.filter((r) => !withCopy.has(r.bookId))
}

const dateBr = (iso: string) => iso.split('-').reverse().join('/')

function cell(value: string | number) {
  const s = String(value)
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** CA4: CSV com ";" e BOM, que o Excel em português abre direto. */
export function popularCsv(period: Period, report: PopularReport): string {
  const row = (...cells: (string | number)[]) => cells.map(cell).join(';')
  const lines = [
    row('Relatório de títulos mais procurados', `${dateBr(period.from)} a ${dateBr(period.to)}`),
    '',
    row('Posição', 'Título', 'Autor', 'Empréstimos no período'),
    ...report.titles.map((t, i) => row(i + 1, t.title, t.author, t.loans)),
    '',
    row('Títulos com reserva pendente e sem exemplar disponível'),
    row('Título', 'Autor', 'Reservas pendentes'),
    ...report.waiting.map((w) => row(w.title, w.author, w.waiting)),
    '',
  ]
  return '﻿' + lines.join('\r\n')
}

/** Dados da tela e do CSV. Só coordenação e bibliotecária. */
export async function loadPopular(params: { de?: string; ate?: string }) {
  await requireRole('coordenacao', 'bibliotecaria')
  const parsed = parsePeriod(params)
  if ('error' in parsed) return { period: null, error: parsed.error, titles: [], waiting: [] }
  const { db } = await getDeps()
  const [titles, waiting] = await Promise.all([popularTitles(db, parsed), waitingTitles(db)])
  return { period: parsed, error: null, titles, waiting }
}
