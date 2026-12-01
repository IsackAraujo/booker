import { createTestDb, type TestDb } from '@tests/support/db'
import { makeBook, makeCopy, makeLoan, makeStudent, makeUser } from '@tests/factories'
import { fixedClock } from '@/lib/clock'
import { registerLoan, registerReturn } from './service'
import { teacherOpenLoans } from './teacher'

const clock = fixedClock('2026-12-01')
let db: TestDb
let genilse: { id: number }
beforeEach(async () => {
  db = await createTestDb()
  genilse = await makeUser(db, { role: 'professor', name: 'Genilse' })
})

describe('US11 Acompanhar os livros emprestados à turma', () => {
  it('[US11-CA1] [US11-CA2] lista só os exemplares em nome da professora, com aluno e data limite', async () => {
    const outra = await makeUser(db, { role: 'professor' })
    const student = await makeStudent(db, { name: 'Raissa', className: '5A' })
    const book = await makeBook(db, { title: 'Iracema' })
    await makeLoan(db, {
      student,
      copy: await makeCopy(db, { book, code: 'IR-1' }),
      teacherId: genilse.id,
      dueDate: '2026-12-10',
    })
    await makeLoan(db, { copy: await makeCopy(db, { book }), teacherId: outra.id, dueDate: '2026-12-10' })
    await makeLoan(db, { copy: await makeCopy(db, { book }), dueDate: '2026-12-10' })

    expect(await teacherOpenLoans(db, clock, genilse.id)).toEqual([
      expect.objectContaining({
        copyCode: 'IR-1',
        bookTitle: 'Iracema',
        studentName: 'Raissa',
        className: '5A',
        dueDate: '2026-12-10',
        daysLate: 0,
      }),
    ])
  })

  it('[US11-CA3] atrasados vêm primeiro e com os dias de atraso', async () => {
    await makeLoan(db, { teacherId: genilse.id, dueDate: '2026-12-10' })
    await makeLoan(db, { teacherId: genilse.id, dueDate: '2026-11-28' })

    const list = await teacherOpenLoans(db, clock, genilse.id)

    expect(list.map((l) => [l.dueDate, l.daysLate])).toEqual([
      ['2026-11-28', 3],
      ['2026-12-10', 0],
    ])
  })

  it('[US11-CA4] exemplar devolvido sai da lista (fluxo real de empréstimo e devolução)', async () => {
    const bib = await makeUser(db)
    const student = await makeStudent(db)
    const copy = await makeCopy(db)
    const loan = await registerLoan(db, clock, bib.id, {
      studentId: student.id,
      copyId: copy.id,
      teacherId: genilse.id,
    })
    expect(await teacherOpenLoans(db, clock, genilse.id)).toHaveLength(1)

    await registerReturn(db, clock, bib.id, { loanId: loan.loanId, condition: 'ok' })

    expect(await teacherOpenLoans(db, clock, genilse.id)).toEqual([])
  })

  it('o balcão só aceita professora ativa como responsável', async () => {
    const bib = await makeUser(db)
    const coord = await makeUser(db, { role: 'coordenacao' })
    const inativa = await makeUser(db, { role: 'professor', active: false })

    for (const teacherId of [coord.id, inativa.id, 9999]) {
      await expect(
        registerLoan(db, clock, bib.id, {
          studentId: (await makeStudent(db)).id,
          copyId: (await makeCopy(db)).id,
          teacherId,
        }),
      ).rejects.toMatchObject({ code: 'LOAN_TEACHER' })
    }
  })
})
