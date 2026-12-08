import type { Metadata, Viewport } from 'next'
import Link from 'next/link'
import { navFor } from '@/components/nav'
import { NavLinks } from '@/components/nav-links'
import { currentUser } from '@/lib/session'
import { logoutAction } from '@/modules/users/actions'
import { ROLE_LABEL } from '@/modules/users/rules'
import './globals.css'

export const metadata: Metadata = {
  title: 'Booker — Biblioteca',
  description: 'Sistema de empréstimos da biblioteca escolar',
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1 }

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser()
  const nav = user ? navFor(user.role) : []
  return (
    <html lang="pt-BR">
      <body>
        <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
            <Link href="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight text-emerald-800">
              <span
                aria-hidden
                className="grid size-7 place-items-center rounded-md bg-emerald-700 text-sm font-bold text-white"
              >
                B
              </span>
              Booker
            </Link>
            <NavLinks items={nav.map(({ href, label }) => ({ href, label }))} />
            {user && (
              <form action={logoutAction} className="flex items-center gap-3 text-sm">
                <span className="text-slate-600" data-testid="user-name">
                  {user.name} <span className="text-slate-400">({ROLE_LABEL[user.role]})</span>
                </span>
                <button className="rounded-md px-2.5 py-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900">
                  Sair
                </button>
              </form>
            )}
          </div>
        </header>
        <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>
      </body>
    </html>
  )
}
