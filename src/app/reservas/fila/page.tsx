import { guardPage } from '@/components/guard'
import { getDb } from '@/db/client'
import { booksWithoutAvailable, listQueues } from '@/modules/reservations/holds'
import { CancelHold, JoinQueueForm } from './queue-forms'

export const dynamic = 'force-dynamic'

const dateBr = (iso: string) => iso.split('-').reverse().join('/')

/** US12: fila de reserva dos alunos, registrada no balcão pela bibliotecária. */
export default async function FilaPage() {
  const { denied } = await guardPage('bibliotecaria')
  if (denied) return denied
  const db = await getDb()
  const [queues, books] = await Promise.all([listQueues(db), booksWithoutAvailable(db)])
  const byBook = new Map<string, typeof queues>()
  for (const q of queues) byBook.set(q.bookTitle, [...(byBook.get(q.bookTitle) ?? []), q])

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">Fila de reserva</h1>
      <div className="space-y-2">
        <h2 className="text-lg font-semibold">Colocar aluno na fila</h2>
        <p className="text-sm text-slate-600">
          Só títulos sem exemplar disponível. Quando um exemplar for devolvido, ele fica separado para o
          primeiro da fila, que é avisado pelo Telegram.
        </p>
        <JoinQueueForm books={books} />
      </div>
      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Filas ativas</h2>
        {byBook.size === 0 ? (
          <p className="card text-slate-700">Nenhuma reserva na fila.</p>
        ) : (
          [...byBook.entries()].map(([title, list]) => (
            <div key={title} className="card space-y-2">
              <h3 className="font-semibold">{title}</h3>
              <ol className="space-y-1 text-sm">
                {list.map((q) => (
                  <li key={q.holdId} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {q.position}º {q.studentName} <span className="text-slate-500">({q.className})</span>
                      {q.status === 'avisado' && q.holdUntil && (
                        <strong className="ml-2 text-emerald-800">
                          Separado ({q.copyCode}) até {dateBr(q.holdUntil)}
                        </strong>
                      )}
                    </span>
                    <CancelHold holdId={q.holdId} label={`Cancelar reserva de ${q.studentName}`} />
                  </li>
                ))}
              </ol>
            </div>
          ))
        )}
      </div>
    </section>
  )
}
