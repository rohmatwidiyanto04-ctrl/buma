import { getSession } from '@/lib/auth'
import Sidebar from '@/components/Sidebar'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { profile, isAdmin } = await getSession()
  return (
    <div className="app">
      <Sidebar isAdmin={isAdmin} name={profile.full_name} />
      <main className="main">{children}</main>
    </div>
  )
}
