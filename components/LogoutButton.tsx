'use client'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export default function LogoutButton({ className = '' }: { className?: string }) {
  const router = useRouter()
  async function logout() {
    await createClient().auth.signOut()
    router.replace('/login')
    router.refresh()
  }
  return <button className={className} onClick={logout}>Keluar</button>
}
