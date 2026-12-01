import { guardPage } from '@/components/guard'
import { getDb } from '@/db/client'
import { systemClock } from '@/lib/clock'
import { teacherOpenLoans } from '@/modules/loans/teacher'

export const dynamic = 'force-dynamic'

const dateBr = (iso: string) => iso.split('-').reverse().join('/')

/** US11: livros retirados em nome da professora que ainda não voltaram. */
export default async function MinhaTurmaPage() {
  const { user, denied } = await guardPage('professor')
  if (denied) return denied
  const list = await teacherOpenLoans(await getDb(), systemClock, user.id)
  const late = list.filter((l) => l.daysLate > 0).length

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Livros com a minha turma</h1>
      {list.length === 0 ? (
        <p className="card text-slate-700">Nenhum livro retirado em seu nome está pendente.</p>
      ) : (
        <>
          <p className="text-sm text-slate-600">
            {list.length} {list.length === 1 ? 'livro pendente' : 'livros pendentes'}
            {late > 0 && `, ${late} em atraso`}.
          </p>
          <ul className="space-y-2">
            {list.map((l) => (
              <li
                key={l.loanId}
                className={`card space-y-1 text-sm ${l.daysLate > 0 ? 'border-amber-400 bg-amber-50' : ''}`}
              >
                <p className="font-semibold">
                  {l.bookTitle} <span className="font-normal text-slate-500">({l.copyCode})</span>
                </p>
                <p>
                  Com {l.studentName} — turma {l.className}
                </p>
                <p>
                  Devolver até {dateBr(l.dueDate)}
                  {l.daysLate > 0 && (
                    <strong className="ml-2 text-amber-900">
                      Atrasado {l.daysLate} {l.daysLate === 1 ? 'dia' : 'dias'}
                    </strong>
                  )}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
