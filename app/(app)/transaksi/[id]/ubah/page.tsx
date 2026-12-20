import { notFound } from 'next/navigation'
import { getSession } from '@/lib/auth'
import TransaksiForm from '@/components/TransaksiForm'

export default async function UbahTransaksi({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { supabase } = await getSession()
  const [t, u, c, cy] = await Promise.all([
    supabase.from('transactions').select('*').eq('id', id).single(),
    supabase.from('units').select('id,name,business_type').order('name'),
    supabase.from('categories').select('id,business_type,tx_type,name,is_active').order('sort_order'),
    supabase.from('cycles').select('id,unit_id,name,status'),
  ])
  if (!t.data) notFound()
  return (
    <>
      <div><h1>Ubah Transaksi</h1><div className="sub">Setiap perubahan tercatat di riwayat: siapa, kapan, dan nilai sebelumnya</div></div>
      <TransaksiForm units={u.data ?? []} categories={c.data ?? []} cycles={cy.data ?? []} initial={t.data} />
    </>
  )
}
