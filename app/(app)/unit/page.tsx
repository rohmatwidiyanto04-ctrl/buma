import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { rp, tgl, BIZ_LABEL } from '@/lib/format'
import UnitForm from '@/components/UnitForm'

export default async function UnitPage() {
  const { supabase, isAdmin } = await getSession()
  if (!isAdmin) redirect('/')
  const { data: units, error } = await supabase.from('units').select('*').order('name')
  return (
    <>
      <div><h1>Unit Usaha</h1><div className="sub">Tambah unit baru; saldo awal dan tanggal mulai berbeda untuk tiap unit</div></div>
      {error && <div className="err">{error.message}</div>}
      <section className="grid2">
        <div className="card scroll"><h2>Daftar unit ({units?.length ?? 0})</h2>
          {(units ?? []).length === 0 ? <p className="muted">Belum ada unit. Isi formulir di samping untuk menambah unit pertama.</p> : (
            <table><thead><tr><th>Nama</th><th>Jenis</th><th>Mulai</th><th className="r">Saldo awal tunai</th><th className="r">Saldo awal bank</th><th className="r">Batas minimum</th></tr></thead>
              <tbody>{(units ?? []).map((u: any) => (
                <tr key={u.id}><td><b>{u.name}</b></td><td>{BIZ_LABEL[u.business_type]}</td><td>{tgl(u.start_date)}</td><td className="r">{rp(u.opening_cash)}</td><td className="r">{rp(u.opening_bank)}</td><td className="r">{rp(u.min_balance)}</td></tr>
              ))}</tbody></table>
          )}
        </div>
        <div className="card"><h2>Tambah unit usaha</h2><UnitForm /></div>
      </section>
    </>
  )
}
