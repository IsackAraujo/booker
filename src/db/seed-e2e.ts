import { addDays, format } from 'date-fns'
import { eq } from 'drizzle-orm'
import * as s from './schema'
import type { Db } from './types'

/**
 * Dados de cenário para os testes E2E. Cada spec usa os seus registros, porque os specs rodam em paralelo no mesmo banco.
 * Dados (E2E_FIXTURES=1), relativos à data de hoje.
 * Empréstimos são inseridos direto no banco porque o registro de empréstimo é a US04 (SEB-8).
 */
export async function seedE2E(db: Db) {
  const [already] = await db.select().from(s.books).where(eq(s.books.title, 'Livro E2E'))
  if (already) return
  const [roseli] = await db.select().from(s.users).where(eq(s.users.email, 'roseli@booker.test'))
  const today = new Date()
  const day = (n: number) => format(addDays(today, n), 'yyyy-MM-dd')

  const [book] = await db
    .insert(s.books)
    .values({ title: 'Livro E2E', author: 'Autora E2E', category: 'Literatura', ageRange: '8-10' })
    .returning()
  const [atrasado, noPrazo, , cobranca] = await db
    .insert(s.copies)
    .values([
      { bookId: book!.id, code: 'E2E-ATRASADO', status: 'emprestado' },
      { bookId: book!.id, code: 'E2E-NOPRAZO', status: 'emprestado' },
      { bookId: book!.id, code: 'E2E-LIVRE' },
      { bookId: book!.id, code: 'E2E-COBRANCA', status: 'emprestado' },
    ])
    .returning()
  const [raissa, bruno, clara] = await db
    .insert(s.students)
    .values([
      {
        registration: 'E2E-R',
        name: 'Raissa E2E',
        className: '5A',
        guardianPhone: '+5551999990101',
        telegramChatId: '9001',
      },
      {
        registration: 'E2E-B',
        name: 'Bruno E2E',
        className: '6B',
        guardianPhone: '+5551999990102',
        telegramChatId: '9002',
      },
      {
        registration: 'E2E-C',
        name: 'Clara E2E',
        className: '7C',
        guardianPhone: '+5551999990103',
        telegramChatId: '9003',
      },
    ])
    .returning()
  await db.insert(s.loans).values([
    {
      copyId: atrasado!.id,
      studentId: raissa!.id,
      loanedAt: addDays(today, -17),
      dueDate: day(-3),
      createdBy: roseli!.id,
    },
    {
      copyId: noPrazo!.id,
      studentId: bruno!.id,
      loanedAt: addDays(today, -2),
      dueDate: day(12),
      createdBy: roseli!.id,
    },
    // US08: atraso exclusivo do teste de cobrança (os outros specs não mexem nele).
    {
      copyId: cobranca!.id,
      studentId: clara!.id,
      loanedAt: addDays(today, -18),
      dueDate: day(-4),
      createdBy: roseli!.id,
    },
  ])

  // US10: livro exclusivo do teste de reserva para turma, com 3 exemplares disponíveis.
  const [reserva] = await db
    .insert(s.books)
    .values({ title: 'Livro Reserva E2E', author: 'Autor E2E', category: 'Literatura', ageRange: '8-10' })
    .returning()
  await db.insert(s.copies).values([1, 2, 3].map((n) => ({ bookId: reserva!.id, code: `E2E-RES-${n}` })))

  // US04: livro, alunos e exemplares exclusivos do teste de empréstimo.
  const [emprestimo] = await db
    .insert(s.books)
    .values({ title: 'Livro Empréstimo E2E', author: 'Autor E2E', category: 'Literatura', ageRange: '8-10' })
    .returning()
  const [, , empAtrasado] = await db
    .insert(s.copies)
    .values([
      { bookId: emprestimo!.id, code: 'E2E-EMP-1' },
      { bookId: emprestimo!.id, code: 'E2E-EMP-2' },
      { bookId: emprestimo!.id, code: 'E2E-EMP-ATR', status: 'emprestado' },
    ])
    .returning()
  const [, eva] = await db
    .insert(s.students)
    .values([
      {
        registration: 'E2E-D',
        name: 'Diego E2E',
        className: '4A',
        guardianPhone: '+5551999990104',
        telegramChatId: '9004',
      },
      {
        registration: 'E2E-E',
        name: 'Eva E2E',
        className: '4A',
        guardianPhone: '+5551999990105',
        telegramChatId: '9005',
      },
    ])
    .returning()
  await db.insert(s.loans).values({
    copyId: empAtrasado!.id,
    studentId: eva!.id,
    loanedAt: addDays(today, -20),
    dueDate: day(-6),
    createdBy: roseli!.id,
  })

  // US06: aluno exclusivo do teste de transferência, com um livro emprestado.
  const [transfer] = await db
    .insert(s.copies)
    .values({ bookId: emprestimo!.id, code: 'E2E-TRF-1', status: 'emprestado' })
    .returning()
  const [fabio] = await db
    .insert(s.students)
    .values({
      registration: 'E2E-F',
      name: 'Fabio E2E',
      className: '8B',
      guardianPhone: '+5551999990106',
      telegramChatId: '9006',
    })
    .returning()
  await db.insert(s.loans).values({
    copyId: transfer!.id,
    studentId: fabio!.id,
    loanedAt: addDays(today, -5),
    dueDate: day(9),
    createdBy: roseli!.id,
  })

  // SEB-49: ciclo completo pela tela (emprestar e devolver), com livro e aluna exclusivos.
  const [ciclo] = await db
    .insert(s.books)
    .values({ title: 'Livro Ciclo E2E', author: 'Autor E2E', category: 'Literatura', ageRange: '8-10' })
    .returning()
  await db.insert(s.copies).values([
    { bookId: ciclo!.id, code: 'E2E-CIC-1' },
    { bookId: ciclo!.id, code: 'E2E-CIC-2' },
  ])
  await db.insert(s.students).values({
    registration: 'E2E-G',
    name: 'Gabi E2E',
    className: '3C',
    guardianPhone: '+5551999990107',
    telegramChatId: '9007',
  })

  // US07: aluno sem Telegram vinculado, com lembrete que falhou (tela de avisos).
  const [hugo] = await db
    .insert(s.students)
    .values({ registration: 'E2E-H', name: 'Hugo E2E', className: '2B', guardianPhone: '+5551999990108' })
    .returning()
  const [hugoCopy] = await db
    .insert(s.copies)
    .values({ bookId: ciclo!.id, code: 'E2E-CIC-3', status: 'emprestado' })
    .returning()
  const [hugoLoan] = await db
    .insert(s.loans)
    .values({
      copyId: hugoCopy!.id,
      studentId: hugo!.id,
      loanedAt: addDays(today, -12),
      dueDate: day(2),
      createdBy: roseli!.id,
    })
    .returning()
  await db.insert(s.notifications).values({
    kind: 'lembrete',
    loanId: hugoLoan!.id,
    recipient: '',
    body: 'Lembrete E2E',
    status: 'falhou',
    error: 'Responsável sem Telegram vinculado. Envie o link de vínculo pela tela do aluno.',
  })

  // US11: livros retirados em nome da Genilse para a turma 4B (um atrasado, um no prazo).
  const [genilse] = await db.select().from(s.users).where(eq(s.users.email, 'genilse@booker.test'))
  const [iara] = await db
    .insert(s.students)
    .values({ registration: 'E2E-I', name: 'Iara E2E', className: '4B', guardianPhone: '+5551999990109' })
    .returning()
  const turmaCopies = await db
    .insert(s.copies)
    .values([
      { bookId: ciclo!.id, code: 'E2E-TUR-1', status: 'emprestado' },
      { bookId: ciclo!.id, code: 'E2E-TUR-2', status: 'emprestado' },
    ])
    .returning()
  await db.insert(s.loans).values([
    {
      copyId: turmaCopies[0]!.id,
      studentId: iara!.id,
      teacherId: genilse!.id,
      loanedAt: addDays(today, -16),
      dueDate: day(-2),
      createdBy: roseli!.id,
    },
    {
      copyId: turmaCopies[1]!.id,
      studentId: iara!.id,
      teacherId: genilse!.id,
      loanedAt: addDays(today, -1),
      dueDate: day(13),
      createdBy: roseli!.id,
    },
  ])

  // US12: título com um único exemplar, emprestado ao Kaio; a Lia entra na fila.
  const [fila] = await db
    .insert(s.books)
    .values({ title: 'Livro Fila E2E', author: 'Autor E2E', category: 'Literatura', ageRange: '8-10' })
    .returning()
  const [filaCopy] = await db
    .insert(s.copies)
    .values({ bookId: fila!.id, code: 'E2E-FIL-1', status: 'emprestado' })
    .returning()
  const [kaio] = await db
    .insert(s.students)
    .values([
      { registration: 'E2E-K', name: 'Kaio E2E', className: '6A', guardianPhone: '+5551999990110' },
      {
        registration: 'E2E-L',
        name: 'Lia E2E',
        className: '6A',
        guardianPhone: '+5551999990111',
        telegramChatId: '9011',
      },
    ])
    .returning()
  await db.insert(s.loans).values({
    copyId: filaCopy!.id,
    studentId: kaio!.id,
    loanedAt: addDays(today, -3),
    dueDate: day(11),
    createdBy: roseli!.id,
  })

  // US14: título com fila esperando e o único exemplar perdido (nenhum spec mexe nele).
  const [procurado] = await db
    .insert(s.books)
    .values({ title: 'Livro Procurado E2E', author: 'Autora E2E', category: 'Literatura', ageRange: '8-10' })
    .returning()
  await db.insert(s.copies).values({ bookId: procurado!.id, code: 'E2E-PRO-1', status: 'perdido' })
  await db.insert(s.holdQueue).values({ bookId: procurado!.id, studentId: kaio!.id })
}
