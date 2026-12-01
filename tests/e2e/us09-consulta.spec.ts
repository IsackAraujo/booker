import { expect, test } from '@playwright/test'
import { useRole } from './support/role'

// US09: professora consulta o acervo pelo celular. Usa "Livro Reserva E2E" (3 exemplares, só reservas de turma).
test('US09 professora consulta o acervo pelo celular @mobile', async ({ page, context }) => {
  await useRole(context, 'professor')
  await page.goto('/consulta')

  await page.getByLabel('Título, autor ou categoria').fill('a')
  await page.getByRole('button', { name: 'Buscar' }).click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Digite pelo menos 2 letras')

  await page.getByLabel('Título, autor ou categoria').fill('livro reserva')
  await page.getByRole('button', { name: 'Buscar' }).click()
  const card = page.getByRole('listitem').filter({ hasText: 'Livro Reserva E2E' })
  await expect(card).toContainText('Autor E2E · Literatura · 8-10 anos')
  await expect(card).toContainText('de 3 exemplares')

  await page.getByLabel('Título, autor ou categoria').fill('nao existe este livro')
  await page.getByRole('button', { name: 'Buscar' }).click()
  await expect(page.getByRole('status')).toHaveText('Livro não localizado no acervo.')
})

test('US09 exemplar emprestado mostra a data prevista de devolução', async ({ page, context }) => {
  await useRole(context, 'coordenacao')
  await page.goto('/consulta?q=Livro+E2E')

  await expect(
    page.getByText(/^Exemplar E2E-COBRANCA: emprestado, devolução prevista em \d{2}\/\d{2}\/\d{4}$/),
  ).toBeVisible()
})
