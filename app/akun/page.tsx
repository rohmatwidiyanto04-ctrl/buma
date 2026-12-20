import LogoutButton from '@/components/LogoutButton'

export default function AkunTidakAktif() {
  return (
    <div className="login">
      <div className="card form" style={{ maxWidth: 400 }}>
        <h1>Akun tidak aktif</h1>
        <p className="muted">Akun Anda belum aktif atau sudah dinonaktifkan. Hubungi admin BUMA untuk mengaktifkannya.</p>
        <LogoutButton className="btn sec" />
      </div>
    </div>
  )
}
