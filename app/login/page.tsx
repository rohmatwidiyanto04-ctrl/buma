'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export default function LoginPage() {
  const router = useRouter()
  const [id, setId] = useState('')
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    // Kasir login dengan username; di belakang layar diubah menjadi email internal
    const email = id.includes('@') ? id.trim() : `${id.trim().toLowerCase()}@buma.local`
    const { error } = await createClient().auth.signInWithPassword({ email, password: pw })
    if (error) {
      setErr('Username atau kata sandi salah. Hubungi admin jika lupa kata sandi.')
      setBusy(false)
      return
    }
    router.replace('/')
    router.refresh()
  }

  return (
    <div className="login">
      <form className="card form" style={{ maxWidth: 400 }} onSubmit={submit}>
        <img src="/logo.png" alt="BUMA – Badan Usaha Milik Al I’tisham" />
        <div>
          <label htmlFor="id">Username atau email</label>
          <input id="id" value={id} onChange={(e) => setId(e.target.value)} autoCapitalize="none" autoComplete="username" required />
        </div>
        <div>
          <label htmlFor="pw">Kata sandi</label>
          <input id="pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" required />
        </div>
        {err && <div className="err" role="alert">{err}</div>}
        <button className="btn" disabled={busy}>{busy ? 'Masuk…' : 'Masuk'}</button>
      </form>
    </div>
  )
}
