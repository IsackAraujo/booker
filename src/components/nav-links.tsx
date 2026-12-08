'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
type NavItem = { href: string; label: string }

export function NavLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname()
  return (
    <nav className="flex flex-1 flex-wrap gap-1 text-sm">
      {items.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`)
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={
              active
                ? 'rounded-md bg-emerald-50 px-2.5 py-1.5 font-medium text-emerald-800'
                : 'rounded-md px-2.5 py-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900'
            }
          >
            {item.label}
          </Link>
        )
      })}
    </nav>
  )
}
