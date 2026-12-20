import { getSession } from '@/lib/auth'
import TransaksiForm from '@/components/TransaksiForm'

export default async function TransaksiBaru({ searchParams }: { searchParams: Promise<{ unit?: string }> }) {
  const sp = await searchParams
  const { supabase } = await getSession()
  const [u, c, cy] = await Promise.all([
    supabase.from('units').select('id,name,business_type').eq('is_active', true).order('name'),
    supabase.from('categories').select('id,business_type,tx_type,name,is_active').order('sort_order'),
    supabase.from('cycles').select('id,unit_id,name,status'),
  ])
  return (
    <>
      <div><h1>Tambah Transaksi</h1><div className="sub">Catat uang masuk atau keluar untuk satu unit</div></div>
      <TransaksiForm units={u.data ?? []} categories={c.data ?? []} cycles={cy.data ?? []} defaultUnit={sp.unit} />
    </>
  )
}
