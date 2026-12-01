import { guardPage } from '@/components/guard'
import { loadPopular } from '@/modules/reports/popular'

export const dynamic = 'force-dynamic'

type Params = { de?: string; ate?: string }

const dateBr = (iso: string) => iso.split('-').reverse().join('/')

/** US14: títulos mais procurados no período e títulos com fila sem exemplar disponível. */
export default async function ProcuradosPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { denied } = await guardPage('coordenacao', 'bibliotecaria')
  if (denied) return denied
  const params = await searchParams
  const { period, error, titles, waiting } = await loadPopular(params)
  const submitted = params.de !== undefined || params.ate !== undefined

  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-semibold">Títulos mais procurados</h1>

      <form className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block font-medium">De</span>
          <input type="date" name="de" required defaultValue={params.de ?? ''} className="input" />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Até</span>
          <input type="date" name="ate" required defaultValue={params.ate ?? ''} className="input" />
        </label>
        <button className="btn-primary">Gerar relatório</button>
      </form>

      {!period &&
        (submitted ? (
          <p role="alert" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {error}
          </p>
        ) : (
          <p className="text-sm text-slate-600">Escolha o período para gerar o relatório.</p>
        ))}

      {period && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-slate-600">
              Período: {dateBr(period.from)} a {dateBr(period.to)}
            </p>
            <a
              className="btn-secondary"
              href={`/relatorios/procurados/csv?${new URLSearchParams({ de: period.from, ate: period.to })}`}
              download
            >
              Exportar CSV
            </a>
          </div>

          <div className="space-y-2">
            <h2 className="text-lg font-semibold">Mais emprestados no período</h2>
            {titles.length === 0 ? (
              <p className="card text-slate-700">Nenhum empréstimo no período.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-slate-600">
                    <th className="py-1">#</th>
                    <th>Título</th>
                    <th>Autor</th>
                    <th className="text-right">Empréstimos</th>
                  </tr>
                </thead>
                <tbody>
                  {titles.map((t, i) => (
                    <tr key={t.bookId} className="border-t">
                      <td className="py-1">{i + 1}</td>
                      <td>{t.title}</td>
                      <td>{t.author}</td>
                      <td className="text-right font-semibold">{t.loans}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="space-y-2">
            <h2 className="text-lg font-semibold">Com reserva pendente e sem exemplar disponível</h2>
            {waiting.length === 0 ? (
              <p className="card text-slate-700">Nenhum título com fila esperando exemplar.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-slate-600">
                    <th className="py-1">Título</th>
                    <th>Autor</th>
                    <th className="text-right">Reservas pendentes</th>
                  </tr>
                </thead>
                <tbody>
                  {waiting.map((w) => (
                    <tr key={w.bookId} className="border-t">
                      <td className="py-1">{w.title}</td>
                      <td>{w.author}</td>
                      <td className="text-right font-semibold">{w.waiting}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </section>
  )
}
