import { createTestDb, type TestDb } from '@tests/support/db'
import { setTestDeps } from '@tests/support/deps'
import { makeBook, makeCopy, makeLoan, makeStudent } from '@tests/factories'
import { fakeUser, loginAs } from '@tests/support/session'
import { holdQueue } from '@/db/schema'
import { fixedClock } from '@/lib/clock'
import { ForbiddenError } from '@/lib/errors'
import { loadPopular, parsePeriod, popularCsv, popularTitles, waitingTitles } from './popular'

const PERIOD = { from: '2026-03-01', to: '2026-03-18' }
const at = (iso: string, time = '10:00') => new Date(`${iso}T${time}:00-03:00`)

let db: TestDb
beforeEach(async () => {
  db = await createTestDb()
  setTestDeps({ db, clock: fixedClock('2026-03-18') })
})

async function loansOf(title: string, dates: string[]) {
  const book = await makeBook(db, { title })
  for (const d of dates) {
    const copy = await makeCopy(db, { book, status: 'emprestado' })
    await makeLoan(db, { copy, loanedAt: at(d) })
  }
  return book
}

async function hold(
  bookId: number,
  status: 'aguardando' | 'avisado' | 'atendida' | 'cancelada' | 'expirada',
) {
  const student = await makeStudent(db)
  await db.insert(holdQueue).values({ bookId, studentId: student.id, status })
}

describe('US14 Relatório de títulos mais procurados', () => {
  it('[US14-CA1] sem período informado não gera o relatório', () => {
    expect(parsePeriod({})).toEqual({ error: 'Informe a data inicial e a data final do período.' })
    expect(parsePeriod({ de: '2026-03-01' })).toHaveProperty('error')
    expect(parsePeriod({ de: '2026-03-10', ate: '2026-03-01' })).toEqual({
      error: 'A data inicial deve ser anterior ou igual à data final.',
    })
    expect(parsePeriod({ de: '2026-03-01', ate: '2026-03-18' })).toEqual(PERIOD)
  })

  it('[US14-CA1] a tela sem período não consulta nada', async () => {
    loginAs(fakeUser('coordenacao'))
    const data = await loadPopular({})
    expect(data.period).toBeNull()
    expect(data.error).toMatch(/Informe/)
    expect(data.titles).toEqual([])
  })

  it('[US14-CA2] títulos em ordem decrescente de empréstimos no período', async () => {
    await loansOf('Pouco', ['2026-03-05'])
    await loansOf('Muito', ['2026-03-02', '2026-03-03', '2026-03-04'])
    await loansOf('Médio', ['2026-03-10', '2026-03-18', '2026-02-27']) // um fora do período
    await loansOf('Fora', ['2026-03-19'])

    const titles = await popularTitles(db, PERIOD)

    expect(titles.map((t) => [t.title, t.loans])).toEqual([
      ['Muito', 3],
      ['Médio', 2],
      ['Pouco', 1],
    ])
  })

  it('[US14-CA3] títulos com reserva pendente e sem exemplar disponível', async () => {
    const semExemplar = await loansOf('Sem exemplar', ['2026-03-05'])
    await hold(semExemplar.id, 'aguardando')
    await hold(semExemplar.id, 'avisado')
    await hold(semExemplar.id, 'atendida') // não conta

    const comExemplar = await makeBook(db, { title: 'Com exemplar' })
    await makeCopy(db, { book: comExemplar })
    await hold(comExemplar.id, 'aguardando')

    const encerrada = await loansOf('Fila encerrada', ['2026-03-05'])
    await hold(encerrada.id, 'expirada')

    expect(await waitingTitles(db)).toEqual([
      { bookId: semExemplar.id, title: 'Sem exemplar', author: semExemplar.author, waiting: 2 },
    ])
  })

  it('[US14-CA4] exporta o resultado em CSV', () => {
    const csv = popularCsv(PERIOD, {
      titles: [{ bookId: 1, title: 'Livro; com "aspas"', author: 'Autora', loans: 3 }],
      waiting: [{ bookId: 2, title: 'Fila', author: 'Autor', waiting: 2 }],
    })
    const lines = csv.replace(/^﻿/, '').split('\r\n')
    expect(csv.startsWith('﻿')).toBe(true)
    expect(lines).toEqual([
      'Relatório de títulos mais procurados;01/03/2026 a 18/03/2026',
      '',
      'Posição;Título;Autor;Empréstimos no período',
      '1;"Livro; com ""aspas""";Autora;3',
      '',
      'Títulos com reserva pendente e sem exemplar disponível',
      'Título;Autor;Reservas pendentes',
      'Fila;Autor;2',
      '',
    ])
  })

  it.each(['coordenacao', 'bibliotecaria'] as const)('perfil %s gera o relatório', async (role) => {
    loginAs(fakeUser(role))
    await loansOf('Um', ['2026-03-05'])
    const data = await loadPopular({ de: PERIOD.from, ate: PERIOD.to })
    expect(data.period).toEqual(PERIOD)
    expect(data.titles).toHaveLength(1)
  })

  it('professor não acessa o relatório', async () => {
    loginAs(fakeUser('professor'))
    await expect(loadPopular({ de: PERIOD.from, ate: PERIOD.to })).rejects.toBeInstanceOf(ForbiddenError)
  })
})
