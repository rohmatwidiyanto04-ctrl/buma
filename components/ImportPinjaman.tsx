'use client'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { rp, todayWIB } from '@/lib/format'
import { readTable, parseDate, parseAmount, clean, key, downloadTemplate, LOAN_COLUMNS, type Table } from '@/lib/import'

type Unit = { id: string; name: string }
type Loan = { lender_unit_id: string; borrower_unit_id: string; principal_effective: number; is_opening: boolean }

export default function ImportPinjaman({ units, loans }: { units: Unit[]; loans: Loan[] }) {
  const router = useRouter()
  const [file, setFile] = useState<File | null>(null)
  const [table, setTable] = useState<Table | null>(null)
  const [includeDup, setIncludeDup] = useState(false)
  const [skipErrors, setSkipErrors] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const today = todayWIB()

  async function pick(f: File | null) {
    setFile(f); setTable(null); setErr(''); setMsg(''); setSkipErrors(false); setIncludeDup(false)
    if (!f) return
    try {
      const t = await readTable(f, LOAN_COLUMNS)
      const need = ['pemberi', 'peminjam', 'sisa'].filter((k) => !t.headers.includes(k))
      if (need.length) return setErr(`Kolom wajib tidak ditemukan: ${need.join(', ')}. Gunakan templat dari tombol di atas.`)
      if (!t.rows.length) return setErr('File tidak berisi baris data.')
      setTable(t)
    } catch (e: any) { setErr('File tidak bisa dibaca: ' + (e?.message ?? '')) }
  }

  const rows = useMemo(() => {
    if (!table) return []
    const seen = new Map<string, number>()
    loans.filter((l) => l.is_opening).forEach((l) => { const k = `${l.lender_unit_id}|${l.borrower_unit_id}|${Number(l.principal_effective)}`; seen.set(k, (seen.get(k) ?? 0) + 1) })
    return table.rows.map(({ line, cells }) => {
      const errors: string[] = []
      const lender = units.find((u) => key(u.name) === key(clean(cells.pemberi)))
      const borrower = units.find((u) => key(u.name) === key(clean(cells.peminjam)))
      if (!lender) errors.push(`Unit pemberi "${clean(cells.pemberi)}" tidak ditemukan`)
      if (!borrower) errors.push(`Unit peminjam "${clean(cells.peminjam)}" tidak ditemukan`)
      if (lender && borrower && lender.id === borrower.id) errors.push('Pemberi dan peminjam sama')
      const amount = parseAmount(cells.sisa)
      if (amount === null || amount <= 0) errors.push('Sisa utang tidak terbaca atau nol')
      const dRaw = clean(cells.tanggal)
      const date = dRaw ? parseDate(cells.tanggal) : today
      if (!date) errors.push('Tanggal tidak terbaca')
      else if (date > today) errors.push('Tanggal di masa depan')
      let dupe = false
      if (!errors.length) {
        const k = `${lender!.id}|${borrower!.id}|${amount}`
        if ((seen.get(k) ?? 0) > 0) { seen.set(k, seen.get(k)! - 1); dupe = true }
      }
      return { line, lender, borrower, amount: amount ?? 0, date: date ?? '', note: clean(cells.keterangan), errors, dupe, raw: cells }
    })
  }, [table, units, loans, today])

  const bad = rows.filter((r) => r.errors.length)
  const dupes = rows.filter((r) => !r.errors.length && r.dupe)
  const toImport = rows.filter((r) => !r.errors.length && (includeDup || !r.dupe))
  const blocked = busy || !toImport.length || (bad.length > 0 && !skipErrors)

  async function go() {
    if (!file || !confirm(`Impor ${toImport.length} pinjaman lama? Ini hanya mencatat sisa utang dan tidak mengubah saldo kas unit.`)) return
    setBusy(true); setErr(''); setMsg('')
    const payload = toImport.map((r) => ({ lender_unit_id: r.lender!.id, borrower_unit_id: r.borrower!.id, principal: r.amount, loan_date: r.date, note: r.note }))
    const { data, error } = await createClient().rpc('import_opening_loans', { p_filename: file.name, p_rows: payload })
    setBusy(false)
    if (error) return setErr('Impor dibatalkan seluruhnya: ' + error.message)
    setMsg(`Berhasil mengimpor ${data?.inserted ?? toImport.length} pinjaman lama.`)
    setFile(null); setTable(null)
    router.refresh()
  }

  return (
    <div className="col">
      <div className="card form" style={{ maxWidth: 'none' }}>
        <div>Catat pinjaman antar unit yang <b>sudah berjalan</b> sebelum aplikasi dipakai. Yang dimasukkan adalah sisa utang saat ini. Pinjaman lama tidak mengubah saldo kas, karena saldo awal unit sudah mencerminkan kas nyata.</div>
        <div><button type="button" className="btn sec" onClick={() => downloadTemplate('pinjaman')}>Unduh templat Excel</button></div>
        <div style={{ maxWidth: 520 }}><label htmlFor="lf">File Excel (.xlsx) atau CSV</label>
          <input id="lf" type="file" accept=".xlsx,.csv,.txt" onChange={(e) => pick(e.target.files?.[0] ?? null)} /></div>
        {err && <div className="err" role="alert">{err}</div>}
        {msg && <div className="alert info" role="status">{msg}</div>}
      </div>
      {table && (
        <div className="card">
          <h2>Pratinjau</h2>
          <div className="scroll"><table>
            <thead><tr><th>Baris</th><th>Status</th><th>Pemberi</th><th>Peminjam</th><th className="r">Sisa utang</th><th>Tanggal</th><th>Keterangan</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.line}><td>{r.line}</td>
                <td>{r.errors.length ? <span className="pill neg">Perbaiki</span> : r.dupe ? <span className="pill low">Mungkin ganda</span> : <span className="pill ok">Siap</span>}
                  {r.errors.map((e, i) => <div key={i} className="hint" style={{ color: 'var(--red)' }}>{e}</div>)}</td>
                <td>{r.lender?.name ?? clean(r.raw.pemberi)}</td><td>{r.borrower?.name ?? clean(r.raw.peminjam)}</td>
                <td className="r">{r.amount ? rp(r.amount) : clean(r.raw.sisa)}</td><td>{r.date}</td><td>{r.note}</td></tr>
            ))}</tbody>
          </table></div>
          <div className="form" style={{ marginTop: 14, maxWidth: 'none' }}>
            {bad.length > 0 && <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--tx)' }}><input type="checkbox" style={{ width: 'auto', minHeight: 0 }} checked={skipErrors} onChange={(e) => setSkipErrors(e.target.checked)} />Lewati {bad.length} baris bermasalah dan impor sisanya</label>}
            {dupes.length > 0 && <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--tx)' }}><input type="checkbox" style={{ width: 'auto', minHeight: 0 }} checked={includeDup} onChange={(e) => setIncludeDup(e.target.checked)} />Tetap impor {dupes.length} baris yang tampak sudah ada</label>}
            <div><button className="btn" style={{ minHeight: 52, fontSize: 16 }} disabled={blocked} onClick={go}>{busy ? 'Memproses…' : `Impor ${toImport.length} pinjaman`}</button></div>
          </div>
        </div>
      )}
    </div>
  )
}
