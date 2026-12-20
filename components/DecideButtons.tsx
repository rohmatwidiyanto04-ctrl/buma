'use client'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export default function DecideButtons({ id, mode }: { id: string; mode: 'pending' | 'approved' }) {
  const router = useRouter()
  async function decide(status: string, ask?: string) {
    if (ask && !confirm(ask)) return
    const { error } = await createClient().rpc('decide_transfer', { p_id: id, p_status: status })
    if (error) alert(error.message)
    else router.refresh()
  }
  return mode === 'pending' ? (
    <span style={{ display: 'inline-flex', gap: 6 }}>
      <button className="btn sm" onClick={() => decide('disetujui')}>Setujui</button>
      <button className="btn sec sm" onClick={() => decide('ditolak', 'Tolak pengajuan ini?')}>Tolak</button>
    </span>
  ) : (
    <button className="btn sec sm" onClick={() => decide('dibatalkan', 'Batalkan transfer ini? Saldo kedua unit akan kembali seperti sebelum transfer.')}>Batalkan</button>
  )
}
