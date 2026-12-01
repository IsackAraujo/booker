import { createTestDb, type TestDb } from '@tests/support/db'
import { setTestDeps } from '@tests/support/deps'
import { asSession, makeBook, makeCopy, makeLoan, makeStudent, makeUser } from '@tests/factories'
import { fakeUser, loginAs, rolesExcept } from '@tests/support/session'
import { idle } from '@/lib/action'
import { fixedClock } from '@/lib/clock'
import { GET } from '@/app/api/cron/reservas/route'
import { cancelHoldAction, joinQueueAction } from './holds-actions'

let db: TestDb
beforeEach(async () => {
  db = await createTestDb()
  setTestDeps({ db, clock: fixedClock('2026-12-01') })
})

function form(fields: Record<string, string>) {
  const f = new FormData()
  for (const [k, v] of Object.entries(fields)) f.set(k, v)
  return f
}

describe('US12 Fila de reserva — Server Actions e rotina', () => {
  it.each(rolesExcept('bibliotecaria'))('[US03-CA2] perfil %s não mexe na fila', async (role) => {
    loginAs(fakeUser(role))

    expect(await joinQueueAction(idle, form({ bookId: '1', registration: 'A1' }))).toMatchObject({
      status: 'error',
    })
    expect(await cancelHoldAction(idle, form({ holdId: '1' }))).toMatchObject({ status: 'error' })
  })

  it('bibliotecária coloca na fila e cancela', async () => {
    loginAs(asSession(await makeUser(db)))
    const book = await makeBook(db, { title: 'Iracema' })
    await makeLoan(db, { copy: await makeCopy(db, { book }) })
    await makeStudent(db, { registration: 'A1', name: 'Ana' })

    const joined = await joinQueueAction(idle, form({ bookId: String(book.id), registration: 'A1' }))
    expect(joined).toMatchObject({ status: 'ok', message: 'Aluno colocado na fila.' })

    const holdId = (joined as { data: { holdId: number } }).data.holdId
    expect(await cancelHoldAction(idle, form({ holdId: String(holdId) }))).toMatchObject({ status: 'ok' })
  })

  it('formulário incompleto', async () => {
    loginAs(asSession(await makeUser(db)))

    expect(await joinQueueAction(idle, form({ bookId: '', registration: '' }))).toEqual({
      status: 'error',
      message: 'Informe o livro e a matrícula do aluno.',
    })
  })

  it('rotina /api/cron/reservas exige o segredo', async () => {
    process.env.CRON_SECRET = 'cron-teste'
    try {
      const denied = await GET(new Request('http://x/api/cron/reservas'))
      const ok = await GET(
        new Request('http://x/api/cron/reservas', { headers: { authorization: 'Bearer cron-teste' } }),
      )

      expect(denied.status).toBe(403)
      expect(await ok.json()).toEqual({ ok: true, expired: 0, passedOn: 0, notified: 0 })
    } finally {
      delete process.env.CRON_SECRET
    }
  })
})
