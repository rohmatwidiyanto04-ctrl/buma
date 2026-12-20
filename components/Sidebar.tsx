'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import LogoutButton from './LogoutButton'

export default function Sidebar({ isAdmin, name }: { isAdmin: boolean; name: string }) {
  const path = usePathname()
  const items = [
    { href: '/', label: 'Beranda' },
    { href: '/transaksi', label: 'Transaksi' },
    { href: '/transfer', label: 'Transfer & Pinjaman' },
    ...(isAdmin ? [{ href: '/unit', label: 'Unit Usaha' }, { href: '/impor', label: 'Impor Data' }, { href: '/pengguna', label: 'Pengguna' }] : []),
  ]
  const on = (h: string) => (h === '/' ? path === '/' : path.startsWith(h))
  return (
    <aside className="side">
      <div className="logo"><img src="/logo.png" alt="BUMA" /></div>
      <nav>
        {items.map((i) => (
          <Link key={i.href} href={i.href} className={'nav' + (on(i.href) ? ' on' : '')} aria-current={on(i.href) ? 'page' : undefined}>
            {i.label}
          </Link>
        ))}
      </nav>
      <div className="who">
        <span>{name} · {isAdmin ? 'Admin' : 'Kasir'}</span>
        <LogoutButton />
      </div>
    </aside>
  )
}
