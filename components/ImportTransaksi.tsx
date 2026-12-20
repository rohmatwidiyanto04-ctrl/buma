'use client'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { rp, todayWIB, BIZ_LABEL } from '@/lib/format'
import { readTable, parseDate, parseAmount, parseJenis, parsePocket, clean, key, csvEscape, downloadText, downloadTemplate, TX_COLUMNS, type Table } from '@/lib/import'

type Unit = { id: string; name: string; business_type: string; start_date: string; opening_cash: number; opening_bank: number }
type Cat = { id: string; business_type: string; tx_type: string; name: string; is_active: boolean }
type Cycle = { id: string; unit_id: string; name: string }
type Closure = { unit_id: string; month: string }
type Bal = { unit_id: string; cash: number; bank: number }

type Row = {
  line: number; unit?: Unit; txType?: 'pemasukan' | 'pengeluaran'; pocket?: 'tunai' | 'bank'; date?: string; amount?: number
  categoryId?: string; note: string; cycleId?: string; unknownKey?: string; raw: Record<string, any>
  errors: string[]; warnings: string[]; beforeStart: boolean; dupe: boolean
}

const dupKey = (unit: string, d: string, t: string, p: string, a: number) => `${unit}|${d}|${t}|${p}|${a}`
const monthStart = (d: string) => d.slice(0, 7) + '-01'

export default function ImportTransaksi(props: { units: Unit[]; categories: Cat[]; cycles: Cycle[]; closures: Closure[]; balances: Bal[] }) {
  const { units, categories, cycles, closures, balances } = props
  const router = useRouter()
  const [unitId, setUnitId] = useState('')
  const [defPocket, setDefPocket] = useState<'tunai' | 'bank'>('tunai')
  const [file, setFile] = useState<File | null>(null)
  const [table, setTable] = useState<Table | null>(null)
  const [existing, setExisting] = useState<Map<string, number>>(new Map())
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [includeDup, setIncludeDup] = useState(false)
  const [skipErrors, setSkipErrors] = useState(false)
  const [curCash, setCurCash] = useState('')
  const [curBank, setCurBank] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')

  const today = todayWIB()
  const closedSet = useMemo(() => new Set(closures.map((c) => `${c.unit_id}|${c.month}`)), [closures])
  const lainnya = (bt: string, tt: string) => categories.find((c) => c.business_type === bt && c.tx_type === tt && c.name === 'Lainnya')

  async function pickFile(f: File | null) {
    setFile(f); setTable(null); setErr(''); setMsg(''); setMapping({}); setIncludeDup(false); setSkipErrors(false)
    if (!f) return
    try {
      const t = await readTable(f, TX_COLUMNS)
      const need = ['tanggal', 'jenis', 'kategori', 'jumlah'].filter((k) => !t.headers.includes(k))
      if (need.length) return setErr(`Kolom wajib tidak ditemukan: ${need.join(', ')}. Gunakan templat dari tombol di atas.`)
      if (t.rows.length === 0) return setErr('File tidak berisi baris data.')
      if (t.rows.length > 20000) return setErr('Maksimal 20.000 baris per impor. Pecah file menjadi beberapa bagian.')
      setTable(t)
      await loadExisting(t)
    } catch (e: any) {
      setErr('File tidak bisa dibaca: ' + (e?.message ?? 'format tidak dikenal') + '. Gunakan .xlsx atau .csv.')
    }
  }

  // Ambil transaksi yang sudah ada agar impor ganda ketahuan
  async function loadExisting(t: Table) {
    const dates = t.rows.map((r) => parseDate(r.cells.tanggal)).filter(Boolean) as string[]
    if (!dates.length) return
    const min = dates.reduce((a, b) => (a < b ? a : b)), max = dates.reduce((a, b) => (a > b ? a : b))
    const supabase = createClient()
    const map = new Map<string, number>()
    for (let from = 0; ; from += 1000) {
      let q = supabase.from('transactions').select('unit_id,tx_date,tx_type,pocket,amount').eq('status', 'aktif').gte('tx_date', min).lte('tx_date', max).order('id').range(from, from + 999)
      if (unitId) q = q.eq('unit_id', unitId)
      const { data, error } = await q
      if (error) { setErr('Gagal memeriksa data yang sudah ada: ' + error.message); break }
      ;(data ?? []).forEach((x: any) => { const k = dupKey(x.unit_id, x.tx_date, x.tx_type, x.pocket, Number(x.amount)); map.set(k, (map.get(k) ?? 0) + 1) })
      if ((data ?? []).length < 1000) break
    }
    setExisting(map)
  }

  const rows: Row[] = useMemo(() => {
    if (!table) return []
    const selected = units.find((u) => u.id === unitId)
    const left = new Map(existing)
    return table.rows.map(({ line, cells }) => {
      const r: Row = { line, note: clean(cells.keterangan), raw: cells, errors: [], warnings: [], beforeStart: false, dupe: false }
      const uName = clean(cells.unit)
      const unit = uName ? units.find((u) => key(u.name) === key(uName)) : selected
      if (!unit) r.errors.push(uName ? `Unit "${uName}" tidak ditemukan` : 'Unit belum dipilih')
      r.unit = unit
      r.txType = parseJenis(cells.jenis) ?? undefined
      if (!r.txType) r.errors.push(`Jenis "${clean(cells.jenis)}" tidak dikenal (isi pemasukan atau pengeluaran)`)
      const pk = parsePocket(cells.kantong)
      if (pk === null) r.errors.push(`Kantong "${clean(cells.kantong)}" tidak dikenal (tunai atau bank)`)
      else r.pocket = pk === 'blank' ? defPocket : pk
      r.date = parseDate(cells.tanggal) ?? undefined
      if (!r.date) r.errors.push('Tanggal tidak terbaca')
      const amt = parseAmount(cells.jumlah)
      if (amt === null) r.errors.push('Jumlah tidak terbaca')
      else if (amt <= 0) r.errors.push('Jumlah harus lebih dari nol (gunakan kolom jenis untuk pengeluaran)')
      else r.amount = amt
      if (r.date) {
        if (r.date > today) r.errors.push('Tanggal di masa depan')
        if (unit && r.date < unit.start_date) { r.errors.push(`Sebelum tanggal mulai unit (${unit.start_date})`); r.beforeStart = true }
        if (unit && closedSet.has(`${unit.id}|${monthStart(r.date)}`)) r.errors.push('Bulan sudah ditutup')
      }
      const cName = clean(cells.kategori)
      if (!cName) r.errors.push('Kategori kosong')
      else if (unit && r.txType) {
        const found = categories.find((c) => c.is_active && c.business_type === unit.business_type && c.tx_type === r.txType && key(c.name) === key(cName))
        if (found) r.categoryId = found.id
        else {
          const k = `${unit.business_type}|${r.txType}|${key(cName)}`
          r.unknownKey = k
          const target = mapping[k] ?? lainnya(unit.business_type, r.txType)?.id
          if (!target) r.errors.push(`Kategori "${cName}" tidak dikenal`)
          else {
            r.categoryId = target
            if (categories.find((c) => c.id === target)?.name === 'Lainnya') r.note = r.note ? `${cName}: ${r.note}` : cName
          }
        }
      }
      if (r.categoryId && !r.note && categories.find((c) => c.id === r.categoryId)?.name === 'Lainnya') r.errors.push('Kategori "Lainnya" wajib diisi keterangan')
      const sName = clean(cells.siklus)
      if (sName && unit) {
        const cy = cycles.find((c) => c.unit_id === unit.id && key(c.name) === key(sName))
        if (cy) r.cycleId = cy.id
        else r.warnings.push(`Siklus "${sName}" belum ada; baris diimpor tanpa siklus`)
      }
      if (!r.errors.length && unit && r.date && r.txType && r.pocket && r.amount) {
        const k = dupKey(unit.id, r.date, r.txType, r.pocket, r.amount)
        if ((left.get(k) ?? 0) > 0) { left.set(k, left.get(k)! - 1); r.dupe = true }
      }
      return r
    })
  }, [table, units, categories, cycles, unitId, defPocket, mapping, existing, closedSet, today])

  const bad = rows.filter((r) => r.errors.length)
  const dupes = rows.filter((r) => !r.errors.length && r.dupe)
  const toImport = rows.filter((r) => !r.errors.length && (includeDup || !r.dupe))

  // Kategori yang belum dikenal, untuk dipetakan manual
  const unknown = useMemo(() => {
    const m = new Map<string, { bt: string; tt: string; name: string; n: number }>()
    rows.forEach((r) => {
      if (!r.unknownKey || !r.unit || !r.txType) return
      const cur = m.get(r.unknownKey) ?? { bt: r.unit.business_type, tt: r.txType, name: clean(r.raw.kategori), n: 0 }
      cur.n++; m.set(r.unknownKey, cur)
    })
    return Array.from(m.entries())
  }, [rows])

  // Penyesuaian saldo awal untuk satu unit
  const unitsInFile = Array.from(new Set(rows.map((r) => r.unit?.id).filter(Boolean))) as string[]
  const adj = useMemo(() => {
    if (unitsInFile.length !== 1) return null
    const u = units.find((x) => x.id === unitsInFile[0])!
    const b = balances.find((x) => x.unit_id === u.id)
    const usable = rows.filter((r) => r.unit?.id === u.id && r.date && r.txType && r.pocket && r.amount && r.errors.every((e) => e.startsWith('Sebelum tanggal mulai')) && (includeDup || !r.dupe))
    const dates = rows.filter((r) => r.unit?.id === u.id && r.date).map((r) => r.date!)
    const minDate = dates.length ? dates.reduce((a, c) => (a < c ? a : c)) : u.start_date
    const newStart = monthStart(minDate) < u.start_date ? monthStart(minDate) : u.start_date
    const net = (p: string) => usable.filter((r) => r.pocket === p).reduce((s, r) => s + (r.txType === 'pemasukan' ? r.amount! : -r.amount!), 0)
    const existDelta = (p: 'cash' | 'bank') => Number(b?.[p] ?? 0) - Number(p === 'cash' ? u.opening_cash : u.opening_bank)
    const hasCash = curCash !== '', hasBank = curBank !== ''
    return {
      u, newStart, netCash: net('tunai'), netBank: net('bank'),
      openCash: hasCash ? Number(curCash) - existDelta('cash') - net('tunai') : null,
      openBank: hasBank ? Number(curBank) - existDelta('bank') - net('bank') : null,
    }
  }, [unitsInFile.join(','), rows, units, balances, includeDup, curCash, curBank])

  async function applyAdjust() {
    if (!adj || adj.openCash === null || adj.openBank === null) return
    if (!confirm(`Ubah unit ${adj.u.name}: tanggal mulai ${adj.newStart}, saldo awal tunai ${rp(adj.openCash)}, saldo awal bank ${rp(adj.openBank)}?`)) return
    setBusy(true); setErr('')
    const { error } = await createClient().from('units').update({ start_date: adj.newStart, opening_cash: adj.openCash, opening_bank: adj.openBank }).eq('id', adj.u.id)
    setBusy(false)
    if (error) return setErr(error.message)
    setMsg('Unit diperbarui. Periksa kembali pratinjau di bawah, lalu impor.')
    router.refresh()
  }

  async function doImport() {
    if (!file) return
    if (!confirm(`Impor ${toImport.length} transaksi dari "${file.name}"? Impor ini bisa dibatalkan dari Riwayat Impor.`)) return
    setBusy(true); setErr(''); setMsg('')
    const payload = toImport.map((r) => ({ unit_id: r.unit!.id, tx_date: r.date, tx_type: r.txType, pocket: r.pocket, category_id: r.categoryId, amount: r.amount, note: r.note, cycle_id: r.cycleId ?? '' }))
    const { data, error } = await createClient().rpc('import_transactions', { p_filename: file.name, p_rows: payload })
    setBusy(false)
    if (error) return setErr('Impor dibatalkan seluruhnya, tidak ada data yang tersimpan: ' + error.message)
    setMsg(`Berhasil mengimpor ${data?.inserted ?? toImport.length} transaksi.`)
    setFile(null); setTable(null); setMapping({})
    router.refresh()
  }

  function downloadBad() {
    const head = ['baris', 'masalah', 'tanggal', 'jenis', 'kategori', 'jumlah', 'kantong', 'keterangan', 'siklus', 'unit']
    const lines = bad.map((r) => [r.line, r.errors.join('; '), ...['tanggal', 'jenis', 'kategori', 'jumlah', 'kantong', 'keterangan', 'siklus', 'unit'].map((k) => clean(r.raw[k]))].map(csvEscape).join(','))
    downloadText('baris-bermasalah.csv', [head.join(','), ...lines].join('\n'))
  }

  const blocked = busy || toImport.length === 0 || (bad.length > 0 && !skipErrors)

  return (
    <div className="col">
      <div className="card form" style={{ maxWidth: 'none' }}>
        <div><b>Langkah 1.</b> Unduh templat, isi dari catatan Excel Anda, lalu unggah. Satu file boleh untuk satu unit.</div>
        <div><button type="button" className="btn sec" onClick={() => downloadTemplate('transaksi')}>Unduh templat Excel</button></div>
        <div className="two" style={{ maxWidth: 520 }}>
          <div><label htmlFor="iu">Unit untuk seluruh baris</label>
            <select id="iu" value={unitId} onChange={(e) => { setUnitId(e.target.value); if (file) pickFile(file) }}>
              <option value="">Ikuti kolom &quot;unit&quot; di file</option>
              {units.map((u) => <option key={u.id} value={u.id}>{u.name} ({BIZ_LABEL[u.business_type]})</option>)}
            </select></div>
          <div><label htmlFor="ip">Kantong jika kolom kosong</label>
            <select id="ip" value={defPocket} onChange={(e) => setDefPocket(e.target.value as any)}><option value="tunai">Tunai</option><option value="bank">Bank</option></select></div>
        </div>
        <div style={{ maxWidth: 520 }}><label htmlFor="if">File Excel (.xlsx) atau CSV</label>
          <input id="if" type="file" accept=".xlsx,.csv,.txt" onChange={(e) => pickFile(e.target.files?.[0] ?? null)} /></div>
        {err && <div className="err" role="alert">{err}</div>}
        {msg && <div className="alert info" role="status">{msg}</div>}
      </div>

      {table && (
        <>
          <div className="cards" style={{ gridTemplateColumns: 'repeat(4,1fr)' }}>
            <div className="card"><div className="l">Baris terbaca</div><div className="v">{rows.length}</div></div>
            <div className="card"><div className="l">Siap diimpor</div><div className="v pos">{toImport.length}</div></div>
            <div className="card"><div className="l">Bermasalah</div><div className="v" style={{ color: bad.length ? 'var(--red)' : undefined }}>{bad.length}</div></div>
            <div className="card"><div className="l">Mungkin sudah ada</div><div className="v" style={{ color: dupes.length ? 'var(--or)' : undefined }}>{dupes.length}</div></div>
          </div>

          {unknown.length > 0 && (
            <div className="card">
              <h2>Kategori yang belum dikenal</h2>
              <p className="hint" style={{ marginTop: 0 }}>Pilih pos tujuan. Bawaannya &quot;Lainnya&quot; dan nama aslinya dicatat di keterangan supaya tidak hilang.</p>
              <div className="scroll"><table><thead><tr><th>Nama di file</th><th>Jenis usaha</th><th>Jenis</th><th className="r">Baris</th><th>Masukkan ke</th></tr></thead>
                <tbody>{unknown.map(([k, v]) => (
                  <tr key={k}><td><b>{v.name}</b></td><td>{BIZ_LABEL[v.bt]}</td><td>{v.tt}</td><td className="r">{v.n}</td>
                    <td><select aria-label={`Pos untuk ${v.name}`} value={mapping[k] ?? lainnya(v.bt, v.tt)?.id ?? ''} onChange={(e) => setMapping({ ...mapping, [k]: e.target.value })}>
                      {categories.filter((c) => c.is_active && c.business_type === v.bt && c.tx_type === v.tt).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select></td></tr>
                ))}</tbody></table></div>
            </div>
          )}

          {adj && (
            <div className="card form" style={{ maxWidth: 'none' }}>
              <h2 style={{ margin: 0 }}>Cocokkan saldo unit {adj.u.name}</h2>
              <p className="hint" style={{ margin: 0 }}>
                Supaya saldo di aplikasi sama dengan uang sebenarnya, saldo awal dihitung mundur dari kas hari ini. Isi uang yang ada sekarang, lalu terapkan <b>sebelum</b> mengimpor.
                {adj.newStart < adj.u.start_date && <> Data tertua lebih awal dari tanggal mulai unit ({adj.u.start_date}); tanggal mulai akan dimajukan ke <b>{adj.newStart}</b>.</>}
              </p>
              <div className="two" style={{ maxWidth: 520 }}>
                <div><label htmlFor="cc">Uang tunai sekarang (Rp)</label><input id="cc" inputMode="numeric" value={curCash ? Number(curCash).toLocaleString('id-ID') : ''} onChange={(e) => setCurCash(e.target.value.replace(/\D/g, '').slice(0, 13))} placeholder="0" /></div>
                <div><label htmlFor="cb">Saldo bank sekarang (Rp)</label><input id="cb" inputMode="numeric" value={curBank ? Number(curBank).toLocaleString('id-ID') : ''} onChange={(e) => setCurBank(e.target.value.replace(/\D/g, '').slice(0, 13))} placeholder="0" /></div>
              </div>
              {adj.openCash !== null && adj.openBank !== null && (
                <div className="alert info">Saldo awal yang disarankan: tunai <b>{rp(adj.openCash)}</b>, bank <b>{rp(adj.openBank)}</b>, mulai {adj.newStart}. Perhitungan ini memperhitungkan {toImport.length} baris yang akan diimpor; jika ada baris yang dilewati, saldo bisa berbeda.</div>
              )}
              <div><button type="button" className="btn sec" disabled={busy || adj.openCash === null || adj.openBank === null} onClick={applyAdjust}>Terapkan ke unit</button></div>
              <p className="hint" style={{ margin: 0 }}>Mengubah saldo awal setelah ada bulan yang ditutup akan mengubah angka laporan bulan-bulan itu. Lakukan sebelum menutup buku.</p>
            </div>
          )}

          <div className="card">
            <h2>Pratinjau (200 baris pertama)</h2>
            <div className="scroll"><table>
              <thead><tr><th>Baris</th><th>Status</th><th>Unit</th><th>Tanggal</th><th>Jenis</th><th>Kategori</th><th className="r">Jumlah</th><th>Kantong</th><th>Keterangan</th></tr></thead>
              <tbody>{rows.slice(0, 200).map((r) => (
                <tr key={r.line}>
                  <td>{r.line}</td>
                  <td>{r.errors.length ? <span className="pill neg">Perbaiki</span> : r.dupe ? <span className="pill low">Mungkin ganda</span> : <span className="pill ok">Siap</span>}
                    {[...r.errors, ...r.warnings].map((e, i) => <div key={i} className="hint" style={{ color: r.errors.includes(e) ? 'var(--red)' : undefined }}>{e}</div>)}</td>
                  <td>{r.unit?.name ?? clean(r.raw.unit)}</td><td>{r.date ?? clean(r.raw.tanggal)}</td><td>{r.txType ?? clean(r.raw.jenis)}</td>
                  <td>{clean(r.raw.kategori)}</td><td className="r">{r.amount ? rp(r.amount) : clean(r.raw.jumlah)}</td><td>{r.pocket ?? clean(r.raw.kantong)}</td><td>{r.note}</td>
                </tr>
              ))}</tbody>
            </table></div>
          </div>

          <div className="card form" style={{ maxWidth: 'none' }}>
            <h2 style={{ margin: 0 }}>Langkah akhir</h2>
            {bad.length > 0 && (
              <>
                <div className="alert neg">{bad.length} baris bermasalah. Perbaiki di file lalu unggah ulang, atau lewati baris tersebut.</div>
                <div><button type="button" className="btn sec sm" onClick={downloadBad}>Unduh daftar baris bermasalah (CSV)</button></div>
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--tx)' }}><input type="checkbox" style={{ width: 'auto', minHeight: 0 }} checked={skipErrors} onChange={(e) => setSkipErrors(e.target.checked)} />Lewati {bad.length} baris bermasalah dan impor sisanya</label>
              </>
            )}
            {dupes.length > 0 && (
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--tx)' }}><input type="checkbox" style={{ width: 'auto', minHeight: 0 }} checked={includeDup} onChange={(e) => setIncludeDup(e.target.checked)} />Tetap impor {dupes.length} baris yang tampak sudah ada (unit, tanggal, jenis, kantong, dan jumlah sama)</label>
            )}
            <div><button className="btn" style={{ minHeight: 52, fontSize: 16 }} disabled={blocked} onClick={doImport}>{busy ? 'Memproses…' : `Impor ${toImport.length} transaksi`}</button></div>
            <p className="hint" style={{ margin: 0 }}>Semua baris masuk sekaligus. Jika satu saja ditolak database, tidak ada yang tersimpan.</p>
          </div>
        </>
      )}
    </div>
  )
}
