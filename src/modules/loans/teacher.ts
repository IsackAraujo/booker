import { and, asc, eq, isNull } from 'drizzle-orm'
import { books, copies, loans, students } from '@/db/schema'
import type { Db } from '@/db/types'
import type { Clock, IsoDate } from '@/lib/clock'
import { daysLate } from './rules'

// US11: a professora acompanha os exemplares retirados em nome dela para a turma.

export interface TeacherLoan {
  loanId: number
  copyCode: string
  bookTitle: string
  studentName: string
  className: string
  dueDate: IsoDate
  /** CA3: dias de atraso (0 = no prazo), para destacar na lista. */
  daysLate: number
}

/**
 * CA1: só exemplares em nome da professora e ainda não devolvidos (CA4). CA2: aluno e data limite.
 * Ordem: atrasados primeiro (prazo mais antigo), depois turma e aluno.
 */
export async function teacherOpenLoans(db: Db, clock: Clock, teacherId: number): Promise<TeacherLoan[]> {
  const today = clock.today()
  const rows = await db
    .select({
      loanId: loans.id,
      copyCode: copies.code,
      bookTitle: books.title,
      studentName: students.name,
      className: students.className,
      dueDate: loans.dueDate,
    })
    .from(loans)
    .innerJoin(copies, eq(copies.id, loans.copyId))
    .innerJoin(books, eq(books.id, copies.bookId))
    .innerJoin(students, eq(students.id, loans.studentId))
    .where(and(eq(loans.teacherId, teacherId), isNull(loans.returnedAt)))
    .orderBy(asc(loans.dueDate), asc(students.className), asc(students.name))
  return rows.map((r) => ({ ...r, daysLate: daysLate(r.dueDate, today) }))
}
