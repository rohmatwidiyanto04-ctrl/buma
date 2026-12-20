'use client'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

type Batch = { id: string; kind: string; filename: string | null; row_count: number; status: string; created_at: string }

export default function ImportHistory({ batches }: { batches: Batch[] }) {
  const router = useRouter()
  async function cancel(b: Batch) {
    const what = b.kind === 'transaksi' ? 'Transaksi dari impor ini ditandai "Dibatalkan" dan tidak dihitung ke saldo.' : 'Pinjaman lama dari impor ini dihapus.'
    if (!confirm(`Batalkan impor "${b.filename}" (${b.row_count} baris)? ${what}`)) return
    const { error } = await createClient().rpc('cancel_import_batch', { p_batch: b.id })
    if (error) alert(error.message)
    else router.refresh()
  }
  return (
    <div className="card scroll">
      <h2>Riwayat impor</h2>
      {batches.length === 0 ? <p className="muted">Belum ada impor.</p> : (
        <table><thead><tr><th>Waktu</th><th>Jenis</th><th>File</th><th className="r">Baris</th><th>Status</th><th></th></tr></thead>
          <tbody>{batches.map((b) => (
            <tr key={b.id}><td>{new Date(b.created_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}</td><td>{b.kind === 'transaksi' ? 'Transaksi' : 'Pinjaman awal'}</td><td>{b.filename}</td><td className="r">{b.row_count}</td>
              <td><span className={'pill ' + (b.status === 'aktif' ? 'ok' : 'gray')}>{b.status === 'aktif' ? 'Aktif' : 'Dibatalkan'}</span></td>
              <td>{b.status === 'aktif' && <button className="btn sec sm" onClick={() => cancel(b)}>Batalkan impor</button>}</td></tr>
          ))}</tbody></table>
      )}
    </div>
  )
}
