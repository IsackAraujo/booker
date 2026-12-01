'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { runAction, type ActionState } from '@/lib/action'
import { getDeps } from '@/lib/deps'
import { BusinessError } from '@/lib/errors'
import { requireRole } from '@/lib/session'
import { cancelHold, joinQueue } from './holds'

const joinInput = z.object({
  bookId: z.coerce.number().int().positive(),
  registration: z.string().trim().min(1),
})

/** US12: a bibliotecária coloca o aluno na fila de um título sem exemplar disponível. */
export async function joinQueueAction(
  _prev: ActionState<{ holdId: number; studentName: string; bookTitle: string }>,
  form: FormData,
): Promise<ActionState<{ holdId: number; studentName: string; bookTitle: string }>> {
  return runAction(async () => {
    const user = await requireRole('bibliotecaria')
    const parsed = joinInput.safeParse({ bookId: form.get('bookId'), registration: form.get('registration') })
    if (!parsed.success) throw new BusinessError('Informe o livro e a matrícula do aluno.', 'HOLD_INPUT')
    const { db, clock } = await getDeps()
    const r = await joinQueue(db, clock, user.id, parsed.data)
    revalidatePath('/reservas/fila')
    return r
  }, 'Aluno colocado na fila.')
}

export async function cancelHoldAction(_prev: ActionState<null>, form: FormData): Promise<ActionState<null>> {
  return runAction(async () => {
    const user = await requireRole('bibliotecaria')
    const { db, clock, sender } = await getDeps()
    await cancelHold(db, clock, sender, user.id, Number(form.get('holdId')))
    revalidatePath('/reservas/fila')
    return null
  }, 'Reserva cancelada.')
}
