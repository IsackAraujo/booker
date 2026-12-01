import { timingSafeEqual } from 'node:crypto'
import { getDeps } from '@/lib/deps'
import { expireHolds } from '@/modules/reservations/holds'

/**
 * US12-CA4: rotina diária que expira separações não retiradas e passa o exemplar ao próximo da fila.
 * Mesmo esquema de /api/cron/lembretes: `Authorization: Bearer $CRON_SECRET`, GET ou POST, idempotente.
 */
async function run(request: Request) {
  const secret = process.env.CRON_SECRET
  const auth = request.headers.get('authorization') ?? ''
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) return new Response('forbidden', { status: 403 })
  const { db, clock, sender } = await getDeps()
  return Response.json({ ok: true, ...(await expireHolds(db, clock, sender)) })
}

export const GET = run
export const POST = run

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}
