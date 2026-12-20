# BUMA – Badan Usaha Milik Al I'tisham

Aplikasi web pencatatan keuangan masuk dan keluar untuk banyak unit usaha.
Teknologi: Next.js 15, Supabase (database, login, penyimpanan foto), Vercel (hosting).

## Yang sudah ada di kerangka ini
- Login admin (email) dan kasir (username + kata sandi)
- Beranda: total dana, saldo tunai/bank per unit, peringatan saldo dan pinjaman lama, utang-piutang
- Transaksi: daftar per bulan dan unit, tambah, ubah (tercatat riwayatnya), batalkan, foto nota
- Transfer & Pinjaman: pinjaman baru, cicilan, pengajuan kasir + persetujuan admin
- Unit Usaha (admin): tambah unit dengan saldo awal tunai/bank dan tanggal mulai
- Pengguna (admin): buat akun kasir, atur unit, reset kata sandi, nonaktifkan
- Impor Data (admin): transaksi lama dan pinjaman awal dari Excel/CSV, dengan pratinjau, pemetaan kategori, deteksi data ganda, pencocokan saldo awal, dan pembatalan impor

## Belum ada (tahap berikutnya)
Laporan periodik + PDF, perbandingan antar unit, menu tutup buku,
kelola kategori, kelola rekening bank + rekonsiliasi, siklus peternakan/pertanian,
pengaturan batas peringatan, tampilan riwayat perubahan. Tabel dan aturan database
untuk semuanya sudah ada di supabase/schema.sql.

## Langkah pemasangan
1. **Supabase**: buat proyek baru. Buka SQL Editor, jalankan `supabase/schema.sql`, lalu `supabase/002_import.sql` (masing-masing sekali, berurutan).
2. Supabase > Authentication > Sign In / Providers > Email: matikan pendaftaran mandiri
   ("Allow new users to sign up"). Akun kasir dibuat oleh admin dari aplikasi, bukan lewat pendaftaran.
3. Buat akun admin: Authentication > Users > Add user (email asli + kata sandi), lalu di SQL Editor:
   `update profiles set role='admin', full_name='Nama Manager' where id=(select id from auth.users where email='email-admin@contoh.com');`
4. Salin `.env.example` menjadi `.env.local`, isi dari Supabase > Project Settings > API
   (URL, anon/publishable key, dan service_role key).
5. Jalankan lokal: `npm install` lalu `npm run dev`, buka http://localhost:3000
6. Unggah folder ini ke GitHub (file `.env.local` tidak ikut karena ada di .gitignore).
7. Vercel > Add New Project > pilih repositori GitHub tadi > isi tiga Environment Variables yang sama > Deploy.
8. Setelah aplikasi terbuka: login sebagai admin > Unit Usaha (tambah unit) > Pengguna (buat akun kasir).

## Catatan keamanan
- `SUPABASE_SERVICE_ROLE_KEY` hanya untuk server (Vercel). Jangan diberi awalan NEXT_PUBLIC_ dan jangan dibagikan.
- Hak akses admin/kasir dijaga di database (Row Level Security), bukan hanya di tampilan.

## Urutan impor data lama (disarankan)
1. Tambah semua unit di menu Unit Usaha (saldo awal boleh 0 dulu).
2. Impor Data > Transaksi lama: pilih unit, unggah file Excel unit itu, periksa pratinjau, petakan kategori yang belum dikenal.
3. Pada kotak "Cocokkan saldo", isi uang tunai dan saldo bank hari ini, lalu Terapkan. Setelah itu klik Impor.
4. Ulangi untuk tiap unit, lalu impor Pinjaman awal.
5. Bandingkan saldo di Beranda dengan uang sebenarnya, baru tutup buku bulan-bulan lama.
