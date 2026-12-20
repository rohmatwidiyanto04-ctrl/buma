'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'

type Unit = { id: string; name: string }
type Cashier = { id: string; full_name: string; username: string | null; is_active: boolean; unit_ids: string[] }

async function call(payload: object): Promise<string | null> {
  const res = await fetch('/api/admin/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
  const j = await res.json().catch(() => ({}))
  return res.ok ? null : j.error || 'Terjadi kesalahan'
}

function UnitChecks({ units, value, onChange }: { units: Unit[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="checks">
      {units.map((u) => (
        <label key={u.id}>
          <input type="checkbox" checked={value.includes(u.id)} onChange={(e) => onChange(e.target.checked ? [...value, u.id] : value.filter((x) => x !== u.id))} />
          {u.name}
        </label>
      ))}
    </div>
  )
}

export function CreateCashier({ units }: { units: Unit[] }) {
  const router = useRouter()
  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [unitIds, setUnitIds] = useState<string[]>([])
  const [err, setErr] = useState('')
  const [ok, setOk] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setErr(''); setOk(''); setBusy(true)
    const e1 = await call({ action: 'create', full_name: fullName, username, password, unit_ids: unitIds })
    setBusy(false)
    if (e1) return setErr(e1)
    setOk(`Akun "${username}" dibuat. Sampaikan username dan kata sandi awal kepada kasir.`)
    setFullName(''); setUsername(''); setPassword(''); setUnitIds([])
    router.refresh()
  }
  return (
    <form className="form" onSubmit={submit}>
      <div><label htmlFor="fn">Nama kasir</label><input id="fn" value={fullName} onChange={(e) => setFullName(e.target.value)} required /></div>
      <div className="two">
        <div><label htmlFor="un">Username</label><input id="un" value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} autoCapitalize="none" required placeholder="shofia1" /></div>
        <div><label htmlFor="pw">Kata sandi awal</label><input id="pw" type="text" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required /></div>
      </div>
      <div><label>Unit yang dipegang</label>
        {units.length ? <UnitChecks units={units} value={unitIds} onChange={setUnitIds} /> : <p className="hint">Tambah unit usaha lebih dulu.</p>}</div>
      {err && <div className="err" role="alert">{err}</div>}
      {ok && <div className="alert info" role="status">{ok}</div>}
      <button className="btn" disabled={busy}>{busy ? 'Membuat…' : 'Buat Akun Kasir'}</button>
    </form>
  )
}

export function CashierRow({ c, units }: { c: Cashier; units: Unit[] }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [ids, setIds] = useState<string[]>(c.unit_ids)
  const [msg, setMsg] = useState('')

  async function run(payload: object, done?: string) {
    setMsg('')
    const e = await call({ ...payload, user_id: c.id })
    if (e) setMsg(e)
    else { if (done) setMsg(done); router.refresh() }
  }
  return (
    <tr>
      <td><b>{c.full_name}</b><div className="hint">{c.username}</div></td>
      <td>{c.is_active ? <span className="pill ok">Aktif</span> : <span className="pill gray">Nonaktif</span>}</td>
      <td style={{ minWidth: 240 }}>
        {open ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <UnitChecks units={units} value={ids} onChange={setIds} />
            <span style={{ display: 'inline-flex', gap: 6 }}>
              <button className="btn sm" onClick={async () => { await run({ action: 'set_units', unit_ids: ids }, 'Unit disimpan'); setOpen(false) }}>Simpan</button>
              <button className="btn sec sm" onClick={() => { setIds(c.unit_ids); setOpen(false) }}>Batal</button>
            </span>
          </div>
        ) : (
          <span>{c.unit_ids.length ? c.unit_ids.map((id) => units.find((u) => u.id === id)?.name).join(', ') : <span className="muted">Belum ada unit</span>}</span>
        )}
        {msg && <div className="hint" role="status">{msg}</div>}
      </td>
      <td style={{ whiteSpace: 'nowrap' }}>
        <span style={{ display: 'inline-flex', gap: 6 }}>
          <button className="btn sec sm" onClick={() => setOpen(true)}>Ubah unit</button>
          <button className="btn sec sm" onClick={() => { const p = prompt(`Kata sandi baru untuk ${c.username} (minimal 8 karakter):`); if (p) run({ action: 'reset_password', password: p }, 'Kata sandi diganti') }}>Reset sandi</button>
          <button className="btn sec sm" onClick={() => run({ action: 'set_active', is_active: !c.is_active })}>{c.is_active ? 'Nonaktifkan' : 'Aktifkan'}</button>
        </span>
      </td>
    </tr>
  )
}
