import { ForbiddenError, UnauthenticatedError } from '@/lib/errors'
import { loadPopular, popularCsv } from '@/modules/reports/popular'

export const dynamic = 'force-dynamic'

/** US14-CA4: exporta o relatório de títulos mais procurados em CSV. */
export async function GET(request: Request) {
  const url = new URL(request.url)
  const params = {
    de: url.searchParams.get('de') ?? undefined,
    ate: url.searchParams.get('ate') ?? undefined,
  }
  try {
    const data = await loadPopular(params)
    if (!data.period) return new Response(data.error, { status: 400 })
    const csv = popularCsv(data.period, data)
    return new Response(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="mais-procurados_${data.period.from}_${data.period.to}.csv"`,
      },
    })
  } catch (e) {
    if (e instanceof UnauthenticatedError) return new Response('Faça login.', { status: 401 })
    if (e instanceof ForbiddenError) return new Response('Sem permissão.', { status: 403 })
    throw e
  }
}
