import Link from 'next/link'
import { getSession } from '@/lib/auth'
import { rp, tgl, todayWIB } from '@/lib/format'

export default async function Beranda() {
  const { supabase, isAdmin } = await getSession()
  const [bal, aBal, aLoan, pending, loans, dir] = await Promise.all([
    supabase.from('unit_balances').select('*').eq('is_active', true).order('name'),
    supabase.from('v_alert_balance').select('*'),
    supabase.from('v_alert_loans').select('*'),
    supabase.from('transfers').select('id').eq('status', 'diajukan'),
    supabase.from('loan_balances').select('*').gt('outstanding', 0).order('last_activity'),
    supabase.from('unit_directory').select('id,name'),
  ])
  const err = bal.error || aBal.error || aLoan.error || loans.error
  const names: Record<string, string> = Object.fromEntries((dir.data ?? []).map((u: any) => [u.id, u.name]))
  const units: any[] = bal.data ?? []
  const sum = (k: string) => units.reduce((s, u) => s + Number(u[k]), 0)
  const status = (u: any) =>
    u.cash < 0 || u.bank < 0 || u.total < 0 ? ['neg', 'Minus'] : u.total < u.min_balance ? ['low', 'Saldo rendah'] : ['ok', 'Aman']
  const nAlert = (aBal.data?.length ?? 0) + (aLoan.data?.length ?? 0)

  return (
    <>
      <div className="top">
        <div>
          <h1>Beranda</h1>
          <div className="sub">Posisi dana {isAdmin ? 'semua unit usaha' : 'unit Anda'} · per {tgl(todayWIB())}</div>
        </div>
        <Link className="btn" href="/transaksi/baru">+ Tambah Transaksi</Link>
      </div>
      {err && <div className="err">Data tidak dapat dimuat: {err.message}</div>}
      <section className="cards">
        <div className="card hero"><div className="l">Total Dana Gabungan</div><div className="v">{rp(sum('total'))}</div><div className="l" style={{ marginTop: 6 }}>Tunai + bank, {units.length} unit</div></div>
        <div className="card"><div className="l">Total Tunai</div><div className="v">{rp(sum('cash'))}</div></div>
        <div className="card"><div className="l">Total Bank</div><div className="v">{rp(sum('bank'))}</div></div>
        <div className="card"><div className="l">Pengajuan Menunggu</div><div className="v" style={{ color: 'var(--or)' }}>{pending.data?.length ?? 0}</div></div>
        <div className="card"><div className="l">Peringatan</div><div className="v" style={{ color: nAlert ? 'var(--red)' : undefined }}>{nAlert}</div></div>
      </section>
      <section className="grid2">
        <div className="card">
          <h2>Saldo per Unit</h2>
          {units.length === 0 ? (
            <p className="muted">{isAdmin ? <>Belum ada unit usaha. <Link href="/unit">Tambah unit pertama</Link>.</> : 'Anda belum ditugaskan ke unit mana pun. Hubungi admin.'}</p>
          ) : (
            <div className="scroll"><table>
              <thead><tr><th>Unit</th><th className="r">Tunai</th><th className="r">Bank</th><th className="r">Total</th><th>Status</th></tr></thead>
              <tbody>
                {units.map((u) => {
                  const [cls, label] = status(u)
                  return (
                    <tr key={u.unit_id}>
                      <td><Link href={`/transaksi?unit=${u.unit_id}`}><b>{u.name}</b></Link></td>
                      <td className={'r' + (u.cash < 0 ? ' neg-t' : '')}>{rp(u.cash)}</td>
                      <td className={'r' + (u.bank < 0 ? ' neg-t' : '')}>{rp(u.bank)}</td>
                      <td className="r"><b>{rp(u.total)}</b></td>
                      <td><span className={'pill ' + cls}>{label}</span></td>
                    </tr>
                  )
                })}
              </tbody>
            </table></div>
          )}
        </div>
        <div className="col">
          <div className="card">
            <h2>Peringatan</h2>
            {nAlert === 0 && <div className="alert info">Tidak ada peringatan saat ini.</div>}
            {(aBal.data ?? []).map((a: any) => (
              <div key={a.unit_id} className={'alert ' + (a.level === 'minus' ? 'neg' : 'low')}>
                <b>{a.name}:</b> {a.level === 'minus' ? `saldo minus (tunai ${rp(a.cash)}, bank ${rp(a.bank)})` : `saldo ${rp(a.total)} di bawah batas ${rp(a.min_balance)}`}
              </div>
            ))}
            {(aLoan.data ?? []).map((a: any) => (
              <div key={a.loan_id} className="alert loan">
                <b>{names[a.lender_unit_id]} → {names[a.borrower_unit_id]}:</b> sisa {rp(a.outstanding)}, belum dicicil {a.hari_tanpa_cicilan} hari
              </div>
            ))}
          </div>
          <div className="card">
            <h2>Utang-Piutang Antar Unit</h2>
            {(loans.data ?? []).length === 0 ? <p className="muted">Tidak ada pinjaman berjalan.</p> : (
              <div className="scroll"><table>
                <thead><tr><th>Pemberi</th><th>Peminjam</th><th className="r">Sisa</th></tr></thead>
                <tbody>
                  {(loans.data ?? []).map((l: any) => (
                    <tr key={l.id}><td>{names[l.lender_unit_id]}</td><td>{names[l.borrower_unit_id]}</td><td className="r">{rp(l.outstanding)}</td></tr>
                  ))}
                </tbody>
              </table></div>
            )}
            <p style={{ margin: '10px 0 0' }}><Link href="/transfer">Kelola transfer dan pinjaman</Link></p>
          </div>
        </div>
      </section>
    </>
  )
}
