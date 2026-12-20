import { getSession } from '@/lib/auth'
import { rp, tgl } from '@/lib/format'
import TransferForm from '@/components/TransferForm'
import DecideButtons from '@/components/DecideButtons'

const STATUS: Record<string, string> = { diajukan: 'low', disetujui: 'ok', ditolak: 'neg', dibatalkan: 'gray' }

export default async function TransferPage() {
  const { supabase, isAdmin } = await getSession()
  const [dir, loans, tr] = await Promise.all([
    supabase.from('unit_directory').select('id,name').order('name'),
    supabase.from('loan_balances').select('*').order('last_activity'),
    supabase.from('transfers').select('*').order('created_at', { ascending: false }).limit(40),
  ])
  const units: any[] = dir.data ?? []
  const names: Record<string, string> = Object.fromEntries(units.map((u) => [u.id, u.name]))
  const open = (loans.data ?? []).filter((l: any) => Number(l.outstanding) > 0)
  const pending = (tr.data ?? []).filter((t: any) => t.status === 'diajukan')
  const desc = (t: any) => `${t.kind === 'pinjaman' ? 'Pinjaman' : 'Cicilan'}: ${names[t.from_unit_id]} → ${names[t.to_unit_id]}`

  return (
    <>
      <div><h1>Transfer &amp; Pinjaman</h1><div className="sub">Perpindahan dana antar unit dicatat sebagai pinjaman dan tidak dihitung sebagai pemasukan atau pengeluaran</div></div>
      {(dir.error || loans.error || tr.error) && <div className="err">Data tidak dapat dimuat: {(dir.error || loans.error || tr.error)!.message}</div>}
      <section className="grid2">
        <div className="col">
          {pending.length > 0 && (
            <div className="card">
              <h2>Menunggu persetujuan ({pending.length})</h2>
              <div className="scroll"><table><tbody>
                {pending.map((t: any) => (
                  <tr key={t.id}><td>{tgl(t.effective_date)}</td><td>{desc(t)}<div className="hint">{t.note}</div></td><td className="r">{rp(t.amount)}</td>
                    <td>{isAdmin ? <DecideButtons id={t.id} mode="pending" /> : <span className="pill low">Menunggu admin</span>}</td></tr>
                ))}
              </tbody></table></div>
            </div>
          )}
          <div className="card">
            <h2>Pinjaman berjalan</h2>
            {open.length === 0 ? <p className="muted">Tidak ada pinjaman berjalan.</p> : (
              <div className="scroll"><table>
                <thead><tr><th>Pemberi</th><th>Peminjam</th><th className="r">Pokok</th><th className="r">Terbayar</th><th className="r">Sisa</th><th>Terakhir</th></tr></thead>
                <tbody>{open.map((l: any) => (
                  <tr key={l.id}><td>{names[l.lender_unit_id]}</td><td>{names[l.borrower_unit_id]}</td><td className="r">{rp(l.principal_effective)}</td><td className="r">{rp(l.paid)}</td><td className="r"><b>{rp(l.outstanding)}</b></td><td>{tgl(l.last_activity)}</td></tr>
                ))}</tbody>
              </table></div>
            )}
          </div>
          <div className="card">
            <h2>Riwayat transfer</h2>
            {(tr.data ?? []).length === 0 ? <p className="muted">Belum ada transfer.</p> : (
              <div className="scroll"><table>
                <thead><tr><th>Tanggal</th><th>Transfer</th><th className="r">Jumlah</th><th>Status</th><th></th></tr></thead>
                <tbody>{(tr.data ?? []).map((t: any) => (
                  <tr key={t.id}><td>{tgl(t.effective_date)}</td><td>{desc(t)}<div className="hint">{t.from_pocket} → {t.to_pocket}{t.note ? ' · ' + t.note : ''}</div></td><td className="r">{rp(t.amount)}</td>
                    <td><span className={'pill ' + STATUS[t.status]}>{t.status}</span></td>
                    <td>{isAdmin && t.status === 'disetujui' && <DecideButtons id={t.id} mode="approved" />}</td></tr>
                ))}</tbody>
              </table></div>
            )}
          </div>
        </div>
        <div className="col">
          <div className="card"><h2>Catat transfer baru</h2>
            <TransferForm units={units} loans={open} isAdmin={isAdmin} /></div>
        </div>
      </section>
    </>
  )
}
