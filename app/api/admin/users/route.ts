import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status })

export async function POST(req: Request) {
  // 1. Pastikan pemanggil adalah admin yang sedang login
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return fail('Harus login', 401)
  const { data: me } = await supabase.from('profiles').select('role,is_active').eq('id', user.id).single()
  if (!me || me.role !== 'admin' || !me.is_active) return fail('Hanya admin', 403)

  const body = await req.json().catch(() => null)
  if (!body) return fail('Permintaan tidak valid')
  const admin = createAdminClient()

  switch (body.action) {
    case 'create': {
      const username = String(body.username ?? '').trim().toLowerCase()
      const fullName = String(body.full_name ?? '').trim()
      const password = String(body.password ?? '')
      const unitIds: string[] = Array.isArray(body.unit_ids) ? body.unit_ids : []
      if (!/^[a-z0-9._-]{3,30}$/.test(username)) return fail('Username 3-30 karakter: huruf kecil, angka, titik, strip, atau garis bawah')
      if (!fullName) return fail('Nama wajib diisi')
      if (password.length < 8) return fail('Kata sandi minimal 8 karakter')
      const { data, error } = await admin.auth.admin.createUser({
        email: `${username}@buma.local`, password, email_confirm: true, user_metadata: { full_name: fullName },
      })
      if (error) return fail(/already|registered|exists/i.test(error.message) ? 'Username sudah dipakai' : error.message)
      if (unitIds.length) {
        const { error: e2 } = await admin.from('cashier_units').insert(unitIds.map((unit_id) => ({ user_id: data.user.id, unit_id })))
        if (e2) return fail('Akun dibuat, tetapi penugasan unit gagal: ' + e2.message, 500)
      }
      return NextResponse.json({ ok: true })
    }
    case 'reset_password': {
      const password = String(body.password ?? '')
      if (password.length < 8) return fail('Kata sandi minimal 8 karakter')
      const { error } = await admin.auth.admin.updateUserById(body.user_id, { password })
      return error ? fail(error.message) : NextResponse.json({ ok: true })
    }
    case 'set_active': {
      if (body.user_id === user.id) return fail('Akun admin sendiri tidak bisa dinonaktifkan')
      const active = !!body.is_active
      const { error } = await admin.from('profiles').update({ is_active: active }).eq('id', body.user_id)
      if (error) return fail(error.message)
      await admin.auth.admin.updateUserById(body.user_id, { ban_duration: active ? 'none' : '876000h' })
      return NextResponse.json({ ok: true })
    }
    case 'set_units': {
      const unitIds: string[] = Array.isArray(body.unit_ids) ? body.unit_ids : []
      const del = await admin.from('cashier_units').delete().eq('user_id', body.user_id)
      if (del.error) return fail(del.error.message)
      if (unitIds.length) {
        const ins = await admin.from('cashier_units').insert(unitIds.map((unit_id) => ({ user_id: body.user_id, unit_id })))
        if (ins.error) return fail(ins.error.message)
      }
      return NextResponse.json({ ok: true })
    }
    default:
      return fail('Aksi tidak dikenal')
  }
}
