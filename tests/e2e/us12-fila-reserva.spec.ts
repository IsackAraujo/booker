import { expect, test } from '@playwright/test'

// US12: usa "Livro Fila E2E" (um exemplar, emprestado ao Kaio) e a aluna "Lia E2E" (matrícula E2E-L).
test('US12 aluno entra na fila e, na devolução, o exemplar fica separado para ele', async ({ page }) => {
  await page.goto('/reservas/fila')
  await page.getByLabel('Livro (sem exemplar disponível)').selectOption({ label: 'Livro Fila E2E' })
  await page.getByLabel('Matrícula do aluno').fill('E2E-L')
  await page.getByRole('button', { name: 'Colocar na fila' }).click()
  await expect(page.getByRole('status')).toHaveText('Aluno colocado na fila.')
  await expect(page.getByText('1º Lia E2E')).toBeVisible()

  // CA2: não entra duas vezes.
  await page.getByRole('button', { name: 'Colocar na fila' }).click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText('já está na fila')

  // CA3: devolução separa para o primeiro da fila.
  await page.goto('/balcao/devolucao')
  await page.getByLabel('Código do exemplar').fill('E2E-FIL-1')
  await page.getByRole('button', { name: 'Buscar' }).click()
  await page.getByRole('button', { name: 'Confirmar devolução' }).click()
  await expect(page.getByRole('status')).toContainText('Separe o exemplar para Lia E2E (fila de reserva)')

  await page.goto('/reservas/fila')
  await expect(page.getByText(/Separado \(E2E-FIL-1\) até \d{2}\/\d{2}\/\d{4}/)).toBeVisible()
})
