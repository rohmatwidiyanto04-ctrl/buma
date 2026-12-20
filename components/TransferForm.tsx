'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { todayWIB } from '@/lib/format'

type Unit = { id: string; name: string }
type Loan = { id: string; lender_unit_id: string; borrower_unit_id: string; outstanding: number }

export default function TransferForm({ units, loans, isAdmin }: { units: Unit[]; loans: Loan[]; isAdmin: boolean }) {
  const router = useRouter()
  const name = (id: string) => units.find((u) => u.id === id)?.name ?? '?'
  const [kind, setKind] = useState<'pinjaman' | 'cicilan'>('pinjaman')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [fromP, setFromP] = useState('bank')
  const [toP, setToP] = useState('tunai')
  const [loanId, setLoanId] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayWIB())
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')
  const [ok, setOk] = useState('')
  const [busy, setBusy] = useState(false)

  function pickLoan(id: string) {
    setLoanId(id)
    const l = loans.find((x) => x.id === id)
    if (l) { setFrom(l.borrower_unit_id); setTo(l.lender_unit_id) } // cicilan: dari peminjam ke pemberi
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setErr(''); setOk('')
    if (!from || !to) return setErr('Pilih unit asal dan unit tujuan.')
    if (kind === 'cicilan' && !loanId) return setErr('Pilih pinjaman yang dicicil.')
    if (!Number(amount)) return setErr('Isi jumlah lebih dari nol.')
    setBusy(true)
    const { error } = await createClient().rpc('create_transfer', {
      p_kind: kind, p_loan_id: kind === 'cicilan' ? loanId : null,
      p_from_unit: from, p_from_pocket: fromP, p_to_unit: to, p_to_pocket: toP,
      p_amount: Number(amount), p_date: date, p_note: note.trim() || null,
    })
    setBusy(false)
    if (error) return setErr(error.message)
    setOk(isAdmin ? 'Tersimpan dan langsung berlaku.' : 'Pengajuan terkirim. Saldo berubah setelah disetujui admin.')
    setAmount(''); setNote('')
    router.refresh()
  }

  const unitSelect = (id: string, v: string, set: (s: string) => void, label: string, disabled = false) => (
    <div><label htmlFor={id}>{label}</label>
      <select id={id} value={v} disabled={disabled} onChange={(e) => set(e.target.value)}>
        <option value="">Pilih unit…</option>
        {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
      </select></div>
  )
  const pocketSelect = (id: string, v: string, set: (s: string) => void, label: string) => (
    <div><label htmlFor={id}>{label}</label>
      <select id={id} value={v} onChange={(e) => set(e.target.value)}><option value="tunai">Tunai</option><option value="bank">Bank</option></select></div>
  )

  return (
    <form className="form" onSubmit={submit}>
      <div className="seg" role="group" aria-label="Jenis transfer">
        <button type="button" className={kind === 'pinjaman' ? 'in' : ''} aria-pressed={kind === 'pinjaman'} onClick={() => { setKind('pinjaman'); setLoanId('') }}>Pinjaman Baru</button>
        <button type="button" className={kind === 'cicilan' ? 'in' : ''} aria-pressed={kind === 'cicilan'} onClick={() => setKind('cicilan')}>Bayar Cicilan</button>
      </div>
      {kind === 'cicilan' && (
        <div><label htmlFor="loan">Pinjaman yang dicicil</label>
          <select id="loan" value={loanId} onChange={(e) => pickLoan(e.target.value)}>
            <option value="">Pilih pinjaman…</option>
            {loans.map((l) => <option key={l.id} value={l.id}>{name(l.borrower_unit_id)} berutang ke {name(l.lender_unit_id)} (sisa Rp {Number(l.outstanding).toLocaleString('id-ID')})</option>)}
          </select></div>
      )}
      <div className="card" style={{ padding: 14 }}>
        <div className="hint" style={{ marginTop: 0, marginBottom: 6, fontWeight: 700 }}>{kind === 'pinjaman' ? 'PEMBERI PINJAMAN' : 'PEMBAYAR CICILAN (PEMINJAM)'}</div>
        <div className="two">{unitSelect('from', from, setFrom, 'Dari unit', kind === 'cicilan')}{pocketSelect('fromp', fromP, setFromP, 'Dari kantong')}</div>
      </div>
      <div className="card" style={{ padding: 14 }}>
        <div className="hint" style={{ marginTop: 0, marginBottom: 6, fontWeight: 700 }}>{kind === 'pinjaman' ? 'PENERIMA PINJAMAN' : 'PENERIMA CICILAN (PEMBERI)'}</div>
        <div className="two">{unitSelect('to', to, setTo, 'Ke unit', kind === 'cicilan')}{pocketSelect('top', toP, setToP, 'Ke kantong')}</div>
      </div>
      <div className="two">
        <div><label htmlFor="amt">Jumlah (Rp)</label>
          <input id="amt" inputMode="numeric" value={amount ? Number(amount).toLocaleString('id-ID') : ''} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 13))} placeholder="0" /></div>
        <div><label htmlFor="date">Tanggal</label><input id="date" type="date" value={date} max={todayWIB()} onChange={(e) => setDate(e.target.value)} required /></div>
      </div>
      <div><label htmlFor="note">Keterangan</label><textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} /></div>
      <div className="alert loan">{isAdmin ? 'Dicatat oleh admin: langsung berlaku.' : 'Diajukan kasir: saldo kedua unit baru berubah setelah admin menyetujui.'}</div>
      {err && <div className="err" role="alert">{err}</div>}
      {ok && <div className="alert info" role="status">{ok}</div>}
      <button className="btn" style={{ minHeight: 52, fontSize: 16 }} disabled={busy}>{busy ? 'Menyimpan…' : kind === 'pinjaman' ? 'Simpan Pinjaman' : 'Simpan Cicilan'}</button>
    </form>
  )
}
