import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { CreateCashier, CashierRow } from '@/components/UserAdmin'

export default async function PenggunaPage() {
  const { supabase, isAdmin } = await getSession()
  if (!isAdmin) redirect('/')
  const [p, cu, u] = await Promise.all([
    supabase.from('profiles').select('id,full_name,username,is_active').eq('role', 'cashier').order('full_name'),
    supabase.from('cashier_units').select('user_id,unit_id'),
    supabase.from('units').select('id,name').eq('is_active', true).order('name'),
  ])
  const cashiers = (p.data ?? []).map((x: any) => ({ ...x, unit_ids: (cu.data ?? []).filter((r: any) => r.user_id === x.id).map((r: any) => r.unit_id) }))
  return (
    <>
      <div><h1>Pengguna</h1><div className="sub">Admin membuat akun kasir dan menentukan unit yang dipegang. Kasir tidak bisa mendaftar sendiri.</div></div>
      {(p.error || u.error) && <div className="err">{(p.error || u.error)!.message}</div>}
      <section className="grid2">
        <div className="card scroll"><h2>Akun kasir ({cashiers.length})</h2>
          {cashiers.length === 0 ? <p className="muted">Belum ada kasir. Buat akun pertama di samping.</p> : (
            <table><thead><tr><th>Kasir</th><th>Status</th><th>Unit</th><th></th></tr></thead>
              <tbody>{cashiers.map((c: any) => <CashierRow key={c.id} c={c} units={u.data ?? []} />)}</tbody></table>
          )}
        </div>
        <div className="card"><h2>Buat akun kasir</h2><CreateCashier units={u.data ?? []} /></div>
      </section>
    </>
  )
}
