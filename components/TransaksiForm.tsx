'use client'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { compressImage } from '@/lib/image'
import { todayWIB, CYCLE_TYPES, BIZ_LABEL } from '@/lib/format'

type Unit = { id: string; name: string; business_type: string }
type Cat = { id: string; business_type: string; tx_type: string; name: string; is_active: boolean }
type Cycle = { id: string; unit_id: string; name: string; status: string }
type Initial = {
  id: string; unit_id: string; tx_date: string; tx_type: string; pocket: string; category_id: string
  amount: number; note: string | null; cycle_id: string | null; receipt_path: string | null
}

const fmt = (s: string) => (s ? Number(s).toLocaleString('id-ID') : '')

export default function TransaksiForm(props: {
  units: Unit[]; categories: Cat[]; cycles: Cycle[]; defaultUnit?: string; initial?: Initial
}) {
  const { units, categories, cycles, defaultUnit, initial } = props
  const router = useRouter()
  const editing = !!initial
  const [unitId, setUnitId] = useState(initial?.unit_id ?? defaultUnit ?? (units.length === 1 ? units[0].id : ''))
  const [txType, setTxType] = useState(initial?.tx_type ?? 'pengeluaran')
  const [pocket, setPocket] = useState(initial?.pocket ?? 'tunai')
  const [date, setDate] = useState(initial?.tx_date ?? todayWIB())
  const [catId, setCatId] = useState(initial?.category_id ?? '')
  const [cycleId, setCycleId] = useState(initial?.cycle_id ?? '')
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '')
  const [note, setNote] = useState(initial?.note ?? '')
  const [file, setFile] = useState<File | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const unit = units.find((u) => u.id === unitId)
  const cats = useMemo(
    () => categories.filter((c) => unit && c.business_type === unit.business_type && c.tx_type === txType && (c.is_active || c.id === initial?.category_id)),
    [categories, unit, txType, initial]
  )
  const unitCycles = cycles.filter((c) => c.unit_id === unitId && (c.status === 'berjalan' || c.id === initial?.cycle_id))
  const hasCycle = !!unit && CYCLE_TYPES.includes(unit.business_type)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setErr('')
    if (!unitId) return setErr('Pilih unit terlebih dahulu.')
    if (!catId) return setErr('Pilih kategori.')
    if (!Number(amount)) return setErr('Isi jumlah lebih dari nol.')
    const catName = cats.find((c) => c.id === catId)?.name
    if (catName === 'Lainnya' && !note.trim()) return setErr('Kategori "Lainnya" wajib diisi keterangan.')
    setBusy(true)
    const supabase = createClient()
    let receipt_path = initial?.receipt_path ?? null
    if (file) {
      try {
        const blob = await compressImage(file)
        const path = `${unitId}/${crypto.randomUUID()}.jpg`
        const up = await supabase.storage.from('receipts').upload(path, blob, { contentType: 'image/jpeg' })
        if (up.error) throw up.error
        receipt_path = path
      } catch (ex: any) {
        setBusy(false)
        return setErr('Foto nota gagal diunggah: ' + (ex?.message ?? ''))
      }
    }
    const body = {
      tx_date: date, tx_type: txType, pocket, category_id: catId, amount: Number(amount),
      note: note.trim() || null, cycle_id: hasCycle && cycleId ? cycleId : null, receipt_path,
    }
    const { error } = editing
      ? await supabase.from('transactions').update(body).eq('id', initial!.id)
      : await supabase.from('transactions').insert({ ...body, unit_id: unitId })
    if (error) {
      setBusy(false)
      return setErr(error.message)
    }
    router.push(`/transaksi?unit=${unitId}&bulan=${date.slice(0, 7)}`)
    router.refresh()
  }

  return (
    <form className="form" onSubmit={submit}>
      <div>
        <label htmlFor="unit">Unit</label>
        <select id="unit" value={unitId} disabled={editing} onChange={(e) => { setUnitId(e.target.value); setCatId(''); setCycleId('') }}>
          <option value="">Pilih unit…</option>
          {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        {unit && <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--g)', marginTop: 8 }}>{unit.name} <span className="hint">{BIZ_LABEL[unit.business_type]}</span></div>}
      </div>
      <div className="seg" role="group" aria-label="Jenis transaksi">
        <button type="button" className={txType === 'pemasukan' ? 'in' : ''} onClick={() => { setTxType('pemasukan'); setCatId('') }} aria-pressed={txType === 'pemasukan'}>Pemasukan</button>
        <button type="button" className={txType === 'pengeluaran' ? 'out' : ''} onClick={() => { setTxType('pengeluaran'); setCatId('') }} aria-pressed={txType === 'pengeluaran'}>Pengeluaran</button>
      </div>
      <div>
        <label htmlFor="amt">Jumlah (Rp)</label>
        <input id="amt" className="amt" inputMode="numeric" value={fmt(amount)} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 13))} placeholder="0" />
      </div>
      <div className="two">
        <div><label htmlFor="pocket">Kantong</label>
          <select id="pocket" value={pocket} onChange={(e) => setPocket(e.target.value)}><option value="tunai">Tunai</option><option value="bank">Bank</option></select></div>
        <div><label htmlFor="date">Tanggal</label>
          <input id="date" type="date" value={date} max={todayWIB()} onChange={(e) => setDate(e.target.value)} required /></div>
      </div>
      <div>
        <label htmlFor="cat">Kategori</label>
        <select id="cat" value={catId} onChange={(e) => setCatId(e.target.value)}>
          <option value="">{unit ? 'Pilih kategori…' : 'Pilih unit dulu'}</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <div className="hint">Tidak ada di daftar? Pilih &quot;Lainnya&quot; dan isi keterangan.</div>
      </div>
      {hasCycle && (
        <div>
          <label htmlFor="cycle">Siklus (opsional)</label>
          <select id="cycle" value={cycleId} onChange={(e) => setCycleId(e.target.value)}>
            <option value="">Tanpa siklus</option>
            {unitCycles.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      )}
      <div>
        <label htmlFor="note">Keterangan</label>
        <textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div>
        <label htmlFor="foto">Foto nota (opsional){initial?.receipt_path ? ' · sudah ada foto, pilih lagi untuk mengganti' : ''}</label>
        <input id="foto" type="file" accept="image/*" capture="environment" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </div>
      {err && <div className="err" role="alert">{err}</div>}
      <button className="btn" style={{ minHeight: 52, fontSize: 16 }} disabled={busy}>{busy ? 'Menyimpan…' : editing ? 'Simpan perubahan' : txType === 'pemasukan' ? 'Simpan Pemasukan' : 'Simpan Pengeluaran'}</button>
    </form>
  )
}
