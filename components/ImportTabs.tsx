'use client'
import { useState } from 'react'

export default function ImportTabs({ transaksi, pinjaman }: { transaksi: React.ReactNode; pinjaman: React.ReactNode }) {
  const [tab, setTab] = useState<'t' | 'p'>('t')
  return (
    <>
      <div className="seg" style={{ maxWidth: 420 }} role="tablist">
        <button role="tab" aria-selected={tab === 't'} className={tab === 't' ? 'in' : ''} onClick={() => setTab('t')}>Transaksi lama</button>
        <button role="tab" aria-selected={tab === 'p'} className={tab === 'p' ? 'in' : ''} onClick={() => setTab('p')}>Pinjaman awal</button>
      </div>
      {tab === 't' ? transaksi : pinjaman}
    </>
  )
}
