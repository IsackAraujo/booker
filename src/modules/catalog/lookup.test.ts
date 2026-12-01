import { createTestDb, type TestDb } from '@tests/support/db'
import { makeBook, makeCopy, makeLoan } from '@tests/factories'
import { lookupCatalog, validateLookupTerm } from './lookup'

let db: TestDb
beforeEach(async () => {
  db = await createTestDb()
})

describe('US09 Consultar o acervo', () => {
  it.each(['', ' ', 'a', '  b  '])('[US09-CA1] não consulta sem informar o que procurar: "%s"', (term) => {
    expect(() => validateLookupTerm(term)).toThrow('Digite pelo menos 2 letras')
  })

  it('[US09-CA2] mostra título, autor, categoria, faixa etária, total e disponíveis', async () => {
    const book = await makeBook(db, {
      title: 'O Pequeno Príncipe',
      author: 'Saint-Exupéry',
      category: 'Infantil',
      ageRange: '8-10',
    })
    await makeCopy(db, { book })
    await makeCopy(db, { book })
    await makeLoan(db, { copy: await makeCopy(db, { book, code: 'PP-3' }), dueDate: '2026-12-10' })
    await makeCopy(db, { book, status: 'perdido' })

    const [r] = await lookupCatalog(db, 'pequeno')

    expect(r).toMatchObject({
      title: 'O Pequeno Príncipe',
      author: 'Saint-Exupéry',
      category: 'Infantil',
      ageRange: '8-10',
      total: 3,
      available: 2,
      held: 0,
    })
  })

  it('[US09-CA1] encontra por parte do título, do autor ou da categoria, sem diferenciar maiúsculas', async () => {
    await makeBook(db, { title: 'Dom Casmurro', author: 'Machado de Assis', category: 'Romance' })
    await makeBook(db, { title: 'Iracema', author: 'José de Alencar', category: 'Romance' })

    expect((await lookupCatalog(db, 'CASMU')).map((r) => r.title)).toEqual(['Dom Casmurro'])
    expect((await lookupCatalog(db, 'alencar')).map((r) => r.title)).toEqual(['Iracema'])
    expect((await lookupCatalog(db, 'romance')).map((r) => r.title)).toEqual(['Dom Casmurro', 'Iracema'])
  })

  it('[US09-CA3] livro não encontrado devolve lista vazia', async () => {
    await makeBook(db, { title: 'Dom Casmurro' })

    expect(await lookupCatalog(db, 'harry')).toEqual([])
  })

  it('livro inativo não aparece', async () => {
    await makeBook(db, { title: 'Antigo', active: false })

    expect(await lookupCatalog(db, 'antigo')).toEqual([])
  })

  it('[US09-CA4] exemplares emprestados trazem a data prevista de devolução, a mais próxima primeiro', async () => {
    const book = await makeBook(db, { title: 'Capitães da Areia' })
    await makeLoan(db, { copy: await makeCopy(db, { book, code: 'CA-2' }), dueDate: '2026-12-15' })
    await makeLoan(db, { copy: await makeCopy(db, { book, code: 'CA-1' }), dueDate: '2026-12-05' })
    await makeLoan(db, {
      copy: await makeCopy(db, { book, code: 'CA-3' }),
      dueDate: '2026-11-20',
      returnedAt: new Date('2026-11-19T12:00:00Z'),
    })

    const [r] = await lookupCatalog(db, 'capitães')

    expect(r!.onLoan).toEqual([
      { copyCode: 'CA-1', dueDate: '2026-12-05' },
      { copyCode: 'CA-2', dueDate: '2026-12-15' },
    ])
    expect(r!.available).toBe(1)
  })

  it('exemplar separado para a fila conta no total mas não como disponível', async () => {
    const book = await makeBook(db, { title: 'Iracema' })
    await makeCopy(db, { book, status: 'separado' })

    const [r] = await lookupCatalog(db, 'iracema')

    expect(r).toMatchObject({ total: 1, available: 0, held: 1 })
  })
})
