'use client'

import { useActionState } from 'react'
import { FormMessage } from '@/components/form-message'
import { keepValues } from '@/components/keep-values'
import { idle } from '@/lib/action'
import { cancelHoldAction, joinQueueAction } from '@/modules/reservations/holds-actions'

export function JoinQueueForm({ books }: { books: { id: number; title: string }[] }) {
  const [state, action, pending] = useActionState(joinQueueAction, idle)
  return (
    <form onSubmit={keepValues(action)} className="card max-w-lg space-y-3">
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Livro (sem exemplar disponível)</span>
        <select name="bookId" className="input" required defaultValue="">
          <option value="" disabled>
            Escolha…
          </option>
          {books.map((b) => (
            <option key={b.id} value={b.id}>
              {b.title}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Matrícula do aluno</span>
        <input name="registration" className="input" required autoComplete="off" />
      </label>
      <FormMessage state={state} />
      <button className="btn" disabled={pending}>
        Colocar na fila
      </button>
    </form>
  )
}

export function CancelHold({ holdId, label }: { holdId: number; label: string }) {
  const [state, action, pending] = useActionState(cancelHoldAction, idle)
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="holdId" value={holdId} />
      {state.status === 'error' && <span className="text-xs text-red-700">{state.message}</span>}
      <button className="btn-secondary py-1" disabled={pending} aria-label={label}>
        Cancelar
      </button>
    </form>
  )
}
