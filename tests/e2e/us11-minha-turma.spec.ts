import { expect, test } from '@playwright/test'
import { useRole } from './support/role'

// US11: usa a aluna "Iara E2E" (4B), com dois livros retirados em nome da Genilse.
test('US11 professora vê os livros da turma, com o atrasado destacado @mobile', async ({ page, context }) => {
  await useRole(context, 'professor')
  await page.goto('/minha-turma')

  const items = page.getByRole('listitem').filter({ hasText: 'Iara E2E' })
  await expect(items).toHaveCount(2)
  const atrasado = items.filter({ hasText: 'E2E-TUR-1' })
  await expect(atrasado).toContainText('Com Iara E2E — turma 4B')
  await expect(atrasado).toContainText('Atrasado 2 dias')
  await expect(items.filter({ hasText: 'E2E-TUR-2' })).not.toContainText('Atrasado')
})

test('US11 o balcão permite marcar o empréstimo em nome da professora', async ({ page }) => {
  await page.goto('/balcao/emprestimo')

  await page.getByLabel('Buscar aluno').fill('Diego')
  await page.getByRole('button', { name: 'Buscar aluno' }).click()
  await page.getByRole('button', { name: 'Escolher Diego E2E' }).click()
  await page.getByLabel('Buscar exemplar').fill('E2E-EMP-2')
  await page.getByRole('button', { name: 'Buscar exemplar' }).click()

  const select = page.getByLabel('Retirado em nome da professora (opcional)')
  await expect(select).toBeVisible()
  await expect(select.getByRole('option', { name: 'Genilse' })).toHaveCount(1)
})
