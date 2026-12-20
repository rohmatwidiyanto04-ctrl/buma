import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import ImportTabs from '@/components/ImportTabs'
import ImportTransaksi from '@/components/ImportTransaksi'
import ImportPinjaman from '@/components/ImportPinjaman'
import ImportHistory from '@/components/ImportHistory'

export default async function ImporPage() {
  const { supabase, isAdmin } = await getSession()
  if (!isAdmin) redirect('/')
  const [u, c, cy, cl, bal, ln, bt] = await Promise.all([
    supabase.from('units').select('id,name,business_type,start_date,opening_cash,opening_bank').eq('is_active', true).order('name'),
    supabase.from('categories').select('id,business_type,tx_type,name,is_active'),
    supabase.from('cycles').select('id,unit_id,name'),
    supabase.from('month_closures').select('unit_id,month'),
    supabase.from('unit_balances').select('unit_id,cash,bank'),
    supabase.from('loan_balances').select('lender_unit_id,borrower_unit_id,principal_effective,is_opening'),
    supabase.from('import_batches').select('id,kind,filename,row_count,status,created_at').order('created_at', { ascending: false }).limit(20),
  ])
  const firstErr = [u, c, cy, cl, bal, ln, bt].find((x) => x.error)?.error
  return (
    <>
      <div><h1>Impor Data</h1><div className="sub">Masukkan catatan lama dari Excel atau CSV. Setiap impor bisa dibatalkan.</div></div>
      {firstErr && <div className="err">Data tidak dapat dimuat: {firstErr.message}. Pastikan migrasi 002_import.sql sudah dijalankan.</div>}
      <ImportTabs
        transaksi={<ImportTransaksi units={u.data ?? []} categories={c.data ?? []} cycles={cy.data ?? []} closures={cl.data ?? []} balances={bal.data ?? []} />}
        pinjaman={<ImportPinjaman units={(u.data ?? []).map((x: any) => ({ id: x.id, name: x.name }))} loans={ln.data ?? []} />}
      />
      <ImportHistory batches={bt.data ?? []} />
    </>
  )
}
