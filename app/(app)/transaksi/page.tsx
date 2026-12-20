import Link from 'next/link'
import { getSession } from '@/lib/auth'
import { rp, tgl, todayWIB, nextMonthStart } from '@/lib/format'
import { CancelButton, ReceiptLink } from '@/components/TxActions'

export default async function DaftarTransaksi({ searchParams }: { searchParams: Promise<{ unit?: string; bulan?: string }> }) {
  const sp = await searchParams
  const { supabase, isAdmin } = await getSession()
  const bulan = sp.bulan && /^\d{4}-\d{2}$/.test(sp.bulan) ? sp.bulan : todayWIB().slice(0, 7)
  const { data: units } = await supabase.from('units').select('id,name').order('name')

  let q = supabase
    .from('transactions')
    .select('id,unit_id,tx_date,tx_type,pocket,amount,note,status,receipt_path,created_at,updated_at,categories(name),units(name),cycles(name),profiles!created_by(full_name)')
    .gte('tx_date', `${bulan}-01`)
    .lt('tx_date', nextMonthStart(bulan))
    .order('tx_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(500)
  if (sp.unit) q = q.eq('unit_id', sp.unit)
  const { data: rows, error } = await q

  const aktif = (rows ?? []).filter((r: any) => r.status === 'aktif')
  const masuk = aktif.filter((r: any) => r.tx_type === 'pemasukan').reduce((s: number, r: any) => s + Number(r.amount), 0)
  const keluar = aktif.filter((r: any) => r.tx_type === 'pengeluaran').reduce((s: number, r: any) => s + Number(r.amount), 0)

  return (
    <>
      <div className="top">
        <div><h1>Transaksi</h1><div className="sub">Pemasukan dan pengeluaran per unit</div></div>
        <Link className="btn" href={'/transaksi/baru' + (sp.unit ? `?unit=${sp.unit}` : '')}>+ Tambah Transaksi</Link>
      </div>
      <form className="filters" method="get">
        <div><label htmlFor="unit">Unit</label>
          <select id="unit" name="unit" defaultValue={sp.unit ?? ''}>
            <option value="">{isAdmin ? 'Semua unit' : 'Semua unit saya'}</option>
            {(units ?? []).map((u: any) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select></div>
        <div><label htmlFor="bulan">Bulan</label><input id="bulan" type="month" name="bulan" defaultValue={bulan} /></div>
        <button className="btn sec">Tampilkan</button>
      </form>
      {error && <div className="err">Data tidak dapat dimuat: {error.message}</div>}
      <section className="cards" style={{ gridTemplateColumns: 'repeat(3,1fr)' }}>
        <div className="card"><div className="l">Pemasukan</div><div className="v pos">{rp(masuk)}</div></div>
        <div className="card"><div className="l">Pengeluaran</div><div className="v neg-t">{rp(keluar)}</div></div>
        <div className="card"><div className="l">Selisih</div><div className="v">{rp(masuk - keluar)}</div></div>
      </section>
      <div className="card scroll">
        {(rows ?? []).length === 0 ? <p className="muted">Belum ada transaksi pada bulan ini.</p> : (
          <table>
            <thead><tr><th>Tanggal</th><th>Unit</th><th>Kategori</th><th>Keterangan</th><th>Kantong</th><th className="r">Jumlah</th><th>Diinput oleh</th><th></th></tr></thead>
            <tbody>
              {(rows ?? []).map((r: any) => {
                const batal = r.status === 'dibatalkan'
                const diedit = !batal && new Date(r.updated_at).getTime() - new Date(r.created_at).getTime() > 2000
                return (
                  <tr key={r.id} style={batal ? { textDecoration: 'line-through', opacity: 0.6 } : undefined}>
                    <td>{tgl(r.tx_date)}</td>
                    <td><b>{r.units?.name}</b></td>
                    <td>{r.categories?.name}{r.cycles?.name && <div className="hint">{r.cycles.name}</div>}</td>
                    <td>{r.note} {batal && <span className="pill neg">Dibatalkan</span>} {diedit && <span className="pill low">Diedit</span>}</td>
                    <td>{r.pocket === 'tunai' ? 'Tunai' : 'Bank'}</td>
                    <td className={'r ' + (r.tx_type === 'pemasukan' ? 'pos' : 'neg-t')}>{r.tx_type === 'pemasukan' ? '+' : '−'}{rp(r.amount).replace('−', '')}</td>
                    <td>{r.profiles?.full_name ?? ''}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {!batal && (
                        <span style={{ display: 'inline-flex', gap: 6 }}>
                          {r.receipt_path && <ReceiptLink path={r.receipt_path} />}
                          <Link className="btn sec sm" href={`/transaksi/${r.id}/ubah`}>Ubah</Link>
                          <CancelButton id={r.id} />
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  )
}
