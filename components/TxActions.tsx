'use client'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export function CancelButton({ id }: { id: string }) {
  const router = useRouter()
  async function go() {
    if (!confirm('Batalkan transaksi ini? Transaksi tetap tampil di riwayat sebagai "Dibatalkan" dan tidak dihitung ke saldo.')) return
    const { error } = await createClient().from('transactions').update({ status: 'dibatalkan' }).eq('id', id)
    if (error) alert(error.message)
    else router.refresh()
  }
  return <button className="btn sec sm" onClick={go}>Batalkan</button>
}

export function ReceiptLink({ path }: { path: string }) {
  async function open() {
    const { data, error } = await createClient().storage.from('receipts').createSignedUrl(path, 120)
    if (error || !data) alert('Foto nota tidak dapat dibuka: ' + (error?.message ?? ''))
    else window.open(data.signedUrl, '_blank', 'noopener')
  }
  return <button className="btn sec sm" onClick={open}>Lihat nota</button>
}
