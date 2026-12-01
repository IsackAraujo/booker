import { and, asc, eq, ilike, inArray, isNull, or } from 'drizzle-orm'
import { books, copies, loans } from '@/db/schema'
import type { Db } from '@/db/types'
import type { IsoDate } from '@/lib/clock'
import { BusinessError } from '@/lib/errors'

// US09: consulta do acervo (professora pelo celular, e também bibliotecária e coordenação).

export const MIN_TERM = 2

/** US09-CA1: precisa informar parte do título, do autor ou da categoria. */
export function validateLookupTerm(term: string): string {
  const q = term.replace(/\s+/g, ' ').trim()
  if (q.length < MIN_TERM)
    throw new BusinessError(
      `Digite pelo menos ${MIN_TERM} letras do título, do autor ou da categoria.`,
      'LOOKUP_TERM',
    )
  return q
}

export interface LookupResult {
  bookId: number
  title: string
  author: string
  category: string
  ageRange: string
  /** Exemplares que existem para empréstimo (sem perdidos e danificados). */
  total: number
  available: number
  /** US09-CA4: exemplares emprestados e a data prevista de devolução, em ordem de data. */
  onLoan: { copyCode: string; dueDate: IsoDate }[]
  /** Separados para a fila de reserva de algum aluno (US12). */
  held: number
}

/** US09-CA2: título, autor, categoria, faixa etária, total e disponíveis. Só livros ativos. */
export async function lookupCatalog(db: Db, term: string, limit = 30): Promise<LookupResult[]> {
  const q = validateLookupTerm(term)
  const found = await db
    .select({
      bookId: books.id,
      title: books.title,
      author: books.author,
      category: books.category,
      ageRange: books.ageRange,
    })
    .from(books)
    .where(
      and(
        eq(books.active, true),
        or(ilike(books.title, `%${q}%`), ilike(books.author, `%${q}%`), ilike(books.category, `%${q}%`)),
      ),
    )
    .orderBy(asc(books.title))
    .limit(limit)
  if (found.length === 0) return []

  const ids = found.map((b) => b.bookId)
  const copyRows = await db
    .select({ bookId: copies.bookId, status: copies.status })
    .from(copies)
    .where(and(inArray(copies.bookId, ids), inArray(copies.status, ['disponivel', 'emprestado', 'separado'])))
  const loanRows = await db
    .select({ bookId: copies.bookId, copyCode: copies.code, dueDate: loans.dueDate })
    .from(loans)
    .innerJoin(copies, eq(copies.id, loans.copyId))
    .where(and(inArray(copies.bookId, ids), isNull(loans.returnedAt)))
    .orderBy(asc(loans.dueDate), asc(copies.code))

  return found.map((b) => {
    const mine = copyRows.filter((c) => c.bookId === b.bookId)
    return {
      ...b,
      total: mine.length,
      available: mine.filter((c) => c.status === 'disponivel').length,
      held: mine.filter((c) => c.status === 'separado').length,
      onLoan: loanRows
        .filter((l) => l.bookId === b.bookId)
        .map(({ copyCode, dueDate }) => ({ copyCode, dueDate })),
    }
  })
}
