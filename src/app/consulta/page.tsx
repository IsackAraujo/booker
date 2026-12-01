import { guardPage } from '@/components/guard'
import { getDb } from '@/db/client'
import { BusinessError } from '@/lib/errors'
import { lookupCatalog, type LookupResult } from '@/modules/catalog/lookup'

export const dynamic = 'force-dynamic'

const dateBr = (iso: string) => iso.split('-').reverse().join('/')

/** US09: consulta do acervo, pensada para o celular da professora. */
export default async function ConsultaPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { denied } = await guardPage('professor', 'bibliotecaria', 'coordenacao')
  if (denied) return denied
  const { q } = await searchParams
  let results: LookupResult[] | null = null
  let error: string | null = null
  if (q !== undefined) {
    try {
      results = await lookupCatalog(await getDb(), q)
    } catch (err) {
      if (!(err instanceof BusinessError)) throw err
      error = err.message
    }
  }

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Consultar acervo</h1>
      <form className="flex gap-2" role="search">
        <input
          name="q"
          defaultValue={q ?? ''}
          placeholder="Título, autor ou categoria"
          aria-label="Título, autor ou categoria"
          className="input"
          inputMode="search"
        />
        <button className="btn">Buscar</button>
      </form>
      {error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      )}
      {results && results.length === 0 && (
        <p role="status" className="card text-slate-700">
          Livro não localizado no acervo.
        </p>
      )}
      {results && results.length > 0 && (
        <ul className="space-y-3">
          {results.map((r) => (
            <li key={r.bookId} className="card space-y-2">
              <div>
                <p className="font-semibold">{r.title}</p>
                <p className="text-sm text-slate-600">
                  {r.author} · {r.category} · {r.ageRange} anos
                </p>
              </div>
              <p className="text-sm">
                <span
                  className={
                    r.available > 0 ? 'font-semibold text-emerald-800' : 'font-semibold text-amber-800'
                  }
                >
                  {r.available} {r.available === 1 ? 'disponível' : 'disponíveis'}
                </span>{' '}
                de {r.total} {r.total === 1 ? 'exemplar' : 'exemplares'}
                {r.held > 0 && ` · ${r.held} separado(s) para reserva`}
              </p>
              {r.onLoan.length > 0 && (
                <ul className="text-sm text-slate-600">
                  {r.onLoan.map((l) => (
                    <li key={l.copyCode}>
                      Exemplar {l.copyCode}: emprestado, devolução prevista em {dateBr(l.dueDate)}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
