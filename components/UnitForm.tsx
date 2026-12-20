'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { BIZ_LABEL, todayWIB } from '@/lib/format'

const num = (s: string) => Number(s.replace(/\D/g, '') || 0)
const fmt = (s: string) => (s ? Number(s).toLocaleString('id-ID') : '')

export default function UnitForm() {
  const router = useRouter()
  const [name, setName] = useState('')
  const [type, setType] = useState('air_isi_ulang')
  const [start, setStart] = useState(todayWIB())
  const [cash, setCash] = useState('')
  const [bank, setBank] = useState('')
  const [min, setMin] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setErr(''); setBusy(true)
    const { error } = await createClient().from('units').insert({
      name: name.trim(), business_type: type, start_date: start,
      opening_cash: num(cash), opening_bank: num(bank), min_balance: num(min),
    })
    setBusy(false)
    if (error) return setErr(error.code === '23505' ? 'Nama unit sudah dipakai.' : error.message)
    setName(''); setCash(''); setBank(''); setMin('')
    router.refresh()
  }
  const money = (id: string, label: string, v: string, set: (s: string) => void) => (
    <div><label htmlFor={id}>{label}</label>
      <input id={id} inputMode="numeric" value={fmt(v)} onChange={(e) => set(e.target.value.replace(/\D/g, '').slice(0, 13))} placeholder="0" /></div>
  )
  return (
    <form className="form" onSubmit={submit}>
      <div><label htmlFor="name">Nama unit</label><input id="name" value={name} onChange={(e) => setName(e.target.value)} required placeholder="Contoh: Shofia 1" /></div>
      <div className="two">
        <div><label htmlFor="type">Jenis usaha</label>
          <select id="type" value={type} onChange={(e) => setType(e.target.value)}>
            {Object.entries(BIZ_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></div>
        <div><label htmlFor="start">Tanggal mulai riwayat</label><input id="start" type="date" value={start} onChange={(e) => setStart(e.target.value)} required /></div>
      </div>
      <div className="two">{money('cash', 'Saldo awal tunai (Rp)', cash, setCash)}{money('bank', 'Saldo awal bank (Rp)', bank, setBank)}</div>
      {money('min', 'Batas saldo minimum untuk peringatan (Rp)', min, setMin)}
      <div className="hint">Saldo awal adalah uang di unit pada tanggal mulai riwayat, sebelum transaksi pertama yang dicatat.</div>
      {err && <div className="err" role="alert">{err}</div>}
      <button className="btn" disabled={busy}>{busy ? 'Menyimpan…' : 'Tambah Unit Usaha'}</button>
    </form>
  )
}
