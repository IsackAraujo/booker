import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { addDays, format } from 'date-fns'
import { useRole } from './support/role'

const day = (n: number) => format(addDays(new Date(), n), 'yyyy-MM-dd')

test('US14 coordenação gera o relatório do período e exporta em CSV', async ({ page, context }) => {
  await useRole(context, 'coordenacao')
  await page.goto('/relatorios/procurados')

  // CA1: sem período, não gera.
  await expect(page.getByText('Escolha o período para gerar o relatório.')).toBeVisible()
  await page.goto('/relatorios/procurados?de=&ate=')
  await expect(page.getByText('Informe a data inicial e a data final do período.')).toBeVisible()

  await page.getByLabel('De', { exact: true }).fill(day(-30))
  await page.getByLabel('Até', { exact: true }).fill(day(0))
  await page.getByRole('button', { name: 'Gerar relatório' }).click()

  // CA2: o seed tem empréstimos do "Livro E2E" no período.
  await expect(page.getByRole('row', { name: /Livro E2E/ })).toBeVisible()
  // CA3: título com fila e sem exemplar disponível.
  await expect(page.getByRole('row', { name: /Livro Procurado E2E/ })).toBeVisible()

  // CA4: exportar.
  const download = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Exportar CSV' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^mais-procurados_.*\.csv$/)
  const csv = await readFile((await file.path())!, 'utf8')
  expect(csv).toContain('Livro Procurado E2E;Autora E2E;1')
})

test('US14 professor não acessa o relatório', async ({ page, context }) => {
  await useRole(context, 'professor')
  await page.goto('/relatorios/procurados')

  await expect(page.getByText('Seu perfil não tem acesso a esta função.')).toBeVisible()
})
