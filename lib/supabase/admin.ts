import { createClient } from '@supabase/supabase-js'

// Hanya dipakai di server (API route). Melewati aturan akses, jadi JANGAN diimpor di komponen klien.
export function createAdminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}
