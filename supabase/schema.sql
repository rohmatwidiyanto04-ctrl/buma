-- =====================================================================
-- BUMA (Badan Usaha Milik Al I'tisham) - Skema database Supabase
-- Jalankan SEKALI pada proyek Supabase yang baru (SQL Editor > New query).
-- Isi: tipe data, tabel, aturan validasi (trigger), view laporan,
--      fungsi (RPC), aturan akses (RLS), penyimpanan foto nota, kategori awal.
-- Semua nominal dalam rupiah bulat (bigint). Zona waktu aturan tanggal: WIB.
-- =====================================================================

-- ---------- 1. Tipe data ----------
create type user_role       as enum ('admin', 'cashier');
create type business_type   as enum ('air_isi_ulang','gas_lpg','laundry','peternakan','pertanian','lainnya');
create type cash_pocket     as enum ('tunai', 'bank');
create type tx_type         as enum ('pemasukan', 'pengeluaran');
create type tx_status       as enum ('aktif', 'dibatalkan');
create type transfer_kind   as enum ('pinjaman', 'cicilan');
create type transfer_status as enum ('diajukan', 'disetujui', 'ditolak', 'dibatalkan');
create type cycle_status    as enum ('berjalan', 'selesai');

-- Tanggal hari ini menurut WIB (server Supabase memakai UTC)
create function today_wib() returns date language sql stable as
$$ select (now() at time zone 'Asia/Jakarta')::date $$;

-- ---------- 2. Tabel ----------
create table profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  full_name  text not null,
  username   text unique check (username is null or username = lower(username)),
  role       user_role not null default 'cashier',
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

create table bank_accounts (
  id        uuid primary key default gen_random_uuid(),
  name      text not null unique,
  note      text,
  is_active boolean not null default true
);

create table units (
  id              uuid primary key default gen_random_uuid(),
  name            text not null unique,
  business_type   business_type not null,
  start_date      date not null,                 -- tanggal mulai riwayat unit
  opening_cash    bigint not null default 0,     -- saldo awal tunai per start_date
  opening_bank    bigint not null default 0,     -- saldo awal bank per start_date
  min_balance     bigint not null default 0,     -- batas saldo minimum (peringatan)
  bank_account_id uuid references bank_accounts(id),
  is_active       boolean not null default true,
  created_at      timestamptz not null default now()
);

create table cashier_units (                      -- penugasan kasir ke unit
  user_id uuid not null references profiles(id) on delete cascade,
  unit_id uuid not null references units(id),
  primary key (user_id, unit_id)
);

create table categories (
  id            uuid primary key default gen_random_uuid(),
  business_type business_type not null,
  tx_type       tx_type not null,
  name          text not null,
  sort_order    int not null default 0,
  is_active     boolean not null default true,  -- nonaktif = disembunyikan, riwayat tetap utuh
  unique (business_type, tx_type, name)
);

create table cycles (                             -- siklus peternakan / pertanian
  id         uuid primary key default gen_random_uuid(),
  unit_id    uuid not null references units(id),
  name       text not null,
  start_date date not null,
  status     cycle_status not null default 'berjalan',
  created_at timestamptz not null default now()
);

create table transactions (
  id           uuid primary key default gen_random_uuid(),
  unit_id      uuid not null references units(id),
  tx_date      date not null,
  tx_type      tx_type not null,
  pocket       cash_pocket not null,
  category_id  uuid not null references categories(id),
  amount       bigint not null check (amount > 0),
  note         text,
  cycle_id     uuid references cycles(id),
  receipt_path text,                              -- path foto nota di Storage
  status       tx_status not null default 'aktif',
  source       text not null default 'app' check (source in ('app','import')),
  created_by   uuid references profiles(id) default auth.uid(),
  created_at   timestamptz not null default now(),  -- waktu input (otomatis)
  updated_at   timestamptz not null default now(),
  updated_by   uuid references profiles(id)
);
create index on transactions (unit_id, tx_date);
create index on transactions (cycle_id);

create table transaction_history (                -- jejak setiap perubahan
  id             bigint generated always as identity primary key,
  transaction_id uuid not null references transactions(id),
  changed_by     uuid,
  changed_at     timestamptz not null default now(),
  action         text not null,                   -- dibuat / diubah / dibatalkan
  old_data       jsonb,
  new_data       jsonb
);
create index on transaction_history (transaction_id);

create table pocket_moves (                       -- pindah tunai <-> bank dalam 1 unit
  id         uuid primary key default gen_random_uuid(),
  unit_id    uuid not null references units(id),
  move_date  date not null,
  from_pocket cash_pocket not null,
  to_pocket   cash_pocket not null,
  amount     bigint not null check (amount > 0),
  note       text,
  status     tx_status not null default 'aktif',
  created_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  check (from_pocket <> to_pocket)
);

create table loans (                              -- pinjaman antar unit
  id               uuid primary key default gen_random_uuid(),
  lender_unit_id   uuid not null references units(id),
  borrower_unit_id uuid not null references units(id),
  principal        bigint not null check (principal > 0),
  loan_date        date not null,
  note             text,
  is_opening       boolean not null default false, -- true = pinjaman lama (data awal), tidak menggerakkan kas
  created_by       uuid references profiles(id) default auth.uid(),
  created_at       timestamptz not null default now(),
  check (lender_unit_id <> borrower_unit_id)
);

create table transfers (                          -- pergerakan uang antar unit (pinjaman & cicilan)
  id             uuid primary key default gen_random_uuid(),
  loan_id        uuid not null references loans(id),
  kind           transfer_kind not null,
  from_unit_id   uuid not null references units(id),
  from_pocket    cash_pocket not null,
  to_unit_id     uuid not null references units(id),
  to_pocket      cash_pocket not null,
  amount         bigint not null check (amount > 0),
  effective_date date not null,
  note           text,
  status         transfer_status not null default 'diajukan',
  requested_by   uuid references profiles(id) default auth.uid(),
  approved_by    uuid references profiles(id),
  decided_at     timestamptz,
  created_at     timestamptz not null default now(),
  check (from_unit_id <> to_unit_id)
);
create index on transfers (loan_id);

create table month_closures (                     -- tutup buku per unit per bulan
  unit_id   uuid not null references units(id),
  month     date not null check (extract(day from month) = 1),
  closed_by uuid references profiles(id),
  closed_at timestamptz not null default now(),
  primary key (unit_id, month)
);

create table month_closure_log (
  id      bigint generated always as identity primary key,
  unit_id uuid not null,
  month   date not null,
  action  text not null,                          -- ditutup / dibuka
  by_user uuid,
  at      timestamptz not null default now()
);

create table app_settings (
  id              boolean primary key default true check (id),
  loan_stale_days int not null default 30         -- pinjaman tanpa cicilan sekian hari -> peringatan
);
insert into app_settings default values;

-- ---------- 3. Fungsi bantu akses ----------
create function is_admin() returns boolean language sql stable security definer
set search_path = public as
$$ select exists (select 1 from profiles where id = auth.uid() and role = 'admin' and is_active) $$;

create function has_unit_access(p_unit uuid) returns boolean language sql stable security definer
set search_path = public as
$$ select is_admin() or exists (
     select 1 from cashier_units cu join profiles p on p.id = cu.user_id
     where cu.user_id = auth.uid() and cu.unit_id = p_unit and p.is_active) $$;

-- Profil otomatis dibuat saat akun dibuat. Peran admin HANYA dari app_metadata
-- (hanya bisa diisi lewat service role), bukan dari data yang diisi pengguna.
create function handle_new_user() returns trigger language plpgsql security definer
set search_path = public as $$
begin
  insert into profiles (id, full_name, username, role)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
          case when new.email like '%@buma.local' then split_part(new.email, '@', 1) end,
          case when new.raw_app_meta_data->>'role' = 'admin' then 'admin'::user_role else 'cashier'::user_role end);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- ---------- 4. Aturan validasi (trigger) ----------
-- Bulan yang sudah ditutup terkunci untuk semua orang sampai dibuka admin
create function assert_open(p_unit uuid, p_date date) returns void language plpgsql
security definer set search_path = public as $$
begin
  if exists (select 1 from month_closures
             where unit_id = p_unit and month = date_trunc('month', p_date::timestamp)::date) then
    raise exception 'Bulan % untuk unit ini sudah ditutup', to_char(p_date, 'YYYY-MM');
  end if;
end $$;

create function assert_date_ok(p_unit uuid, p_date date) returns void language plpgsql
security definer set search_path = public as $$
declare v_start date;
begin
  if p_date > today_wib() then raise exception 'Tanggal tidak boleh di masa depan'; end if;
  select start_date into v_start from units where id = p_unit;
  if p_date < v_start then raise exception 'Tanggal sebelum tanggal mulai unit (%)', v_start; end if;
end $$;

-- Transaksi
create function trg_tx_validate() returns trigger language plpgsql security definer
set search_path = public as $$
declare v_unit units; v_cat categories; v_cyc cycles;
begin
  select * into v_unit from units where id = new.unit_id;
  if tg_op = 'INSERT' and not v_unit.is_active then raise exception 'Unit tidak aktif'; end if;

  if tg_op = 'UPDATE' and auth.uid() is not null and not is_admin() then
    if new.unit_id <> old.unit_id or new.created_by is distinct from old.created_by
       or new.created_at <> old.created_at or new.source <> old.source then
      raise exception 'Unit, penginput, dan waktu input tidak boleh diubah';
    end if;
  end if;

  perform assert_date_ok(new.unit_id, new.tx_date);
  perform assert_open(new.unit_id, new.tx_date);
  if tg_op = 'UPDATE' then perform assert_open(old.unit_id, old.tx_date); end if;

  select * into v_cat from categories where id = new.category_id;
  if v_cat.business_type <> v_unit.business_type or v_cat.tx_type <> new.tx_type then
    raise exception 'Kategori tidak sesuai dengan jenis usaha atau jenis transaksi';
  end if;
  if not v_cat.is_active and (tg_op = 'INSERT' or new.category_id <> old.category_id) then
    raise exception 'Kategori sudah tidak aktif';
  end if;
  if v_cat.name = 'Lainnya' and coalesce(trim(new.note), '') = '' then
    raise exception 'Kategori "Lainnya" wajib diisi keterangan';
  end if;

  if new.cycle_id is not null then
    select * into v_cyc from cycles where id = new.cycle_id;
    if v_cyc.unit_id <> new.unit_id then raise exception 'Siklus bukan milik unit ini'; end if;
  end if;

  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
create trigger tx_validate before insert or update on transactions
  for each row execute function trg_tx_validate();

create function trg_tx_history() returns trigger language plpgsql security definer
set search_path = public as $$
begin
  insert into transaction_history (transaction_id, changed_by, action, old_data, new_data)
  values (new.id, auth.uid(),
          case when tg_op = 'INSERT' then 'dibuat'
               when new.status = 'dibatalkan' and old.status = 'aktif' then 'dibatalkan'
               else 'diubah' end,
          case when tg_op = 'UPDATE' then to_jsonb(old) end,
          to_jsonb(new));
  return null;
end $$;
create trigger tx_history after insert or update on transactions
  for each row execute function trg_tx_history();

-- Pindah dana tunai <-> bank
create function trg_move_validate() returns trigger language plpgsql security definer
set search_path = public as $$
begin
  if tg_op = 'UPDATE' and auth.uid() is not null and not is_admin() and new.unit_id <> old.unit_id then
    raise exception 'Unit tidak boleh diubah';
  end if;
  perform assert_date_ok(new.unit_id, new.move_date);
  perform assert_open(new.unit_id, new.move_date);
  if tg_op = 'UPDATE' then perform assert_open(old.unit_id, old.move_date); end if;
  return new;
end $$;
create trigger move_validate before insert or update on pocket_moves
  for each row execute function trg_move_validate();

-- Transfer antar unit
create function trg_transfer_validate() returns trigger language plpgsql security definer
set search_path = public as $$
declare v_out bigint;
begin
  perform assert_date_ok(new.from_unit_id, new.effective_date);
  perform assert_date_ok(new.to_unit_id, new.effective_date);
  perform assert_open(new.from_unit_id, new.effective_date);
  perform assert_open(new.to_unit_id, new.effective_date);

  if tg_op = 'UPDATE' then
    perform assert_open(old.from_unit_id, old.effective_date);
    perform assert_open(old.to_unit_id, old.effective_date);
    if new.status = old.status then
      if row(new.amount, new.from_unit_id, new.to_unit_id, new.from_pocket, new.to_pocket, new.effective_date)
         is distinct from
         row(old.amount, old.from_unit_id, old.to_unit_id, old.from_pocket, old.to_pocket, old.effective_date) then
        raise exception 'Transfer tidak dapat diubah; batalkan dan buat baru';
      end if;
    elsif not ((old.status = 'diajukan' and new.status in ('disetujui','ditolak'))
            or (old.status = 'disetujui' and new.status = 'dibatalkan')) then
      raise exception 'Perubahan status transfer tidak diizinkan (% -> %)', old.status, new.status;
    end if;
  end if;

  if new.status = 'disetujui' and (tg_op = 'INSERT' or old.status <> 'disetujui') and new.kind = 'cicilan' then
    select outstanding into v_out from loan_balances where id = new.loan_id;
    if new.amount > v_out then raise exception 'Cicilan melebihi sisa utang (Rp %)', v_out; end if;
  end if;

  if tg_op = 'UPDATE' and new.status = 'dibatalkan' and new.kind = 'pinjaman' then
    if exists (select 1 from transfers where loan_id = new.loan_id and kind = 'cicilan' and status = 'disetujui') then
      raise exception 'Batalkan cicilan terkait terlebih dahulu';
    end if;
  end if;
  return new;
end $$;
create trigger transfer_validate before insert or update on transfers
  for each row execute function trg_transfer_validate();

-- Transaksi tidak pernah dihapus, hanya dibatalkan
create function trg_no_delete() returns trigger language plpgsql as
$$ begin raise exception 'Data tidak boleh dihapus; gunakan pembatalan'; end $$;
create trigger tx_no_delete   before delete on transactions        for each row execute function trg_no_delete();
create trigger hist_no_delete before delete on transaction_history for each row execute function trg_no_delete();
create trigger move_no_delete before delete on pocket_moves        for each row execute function trg_no_delete();
create trigger xfer_no_delete before delete on transfers           for each row execute function trg_no_delete();

-- ---------- 5. View: saldo, laporan, peringatan ----------
-- Buku besar: semua pergerakan kas per unit dan kantong
create view ledger_entries with (security_invoker = true) as
  select unit_id, pocket, tx_date as entry_date,
         case tx_type when 'pemasukan' then amount else -amount end as delta,
         'transaksi'::text as source, id as ref_id
    from transactions where status = 'aktif'
  union all
  select unit_id, from_pocket, move_date, -amount, 'pindah_dana', id from pocket_moves where status = 'aktif'
  union all
  select unit_id, to_pocket,   move_date,  amount, 'pindah_dana', id from pocket_moves where status = 'aktif'
  union all
  select from_unit_id, from_pocket, effective_date, -amount, 'transfer', id from transfers where status = 'disetujui'
  union all
  select to_unit_id,   to_pocket,   effective_date,  amount, 'transfer', id from transfers where status = 'disetujui';

-- Saldo terkini per unit = saldo awal + semua pergerakan (tidak pernah diketik manual)
create view unit_balances with (security_invoker = true) as
  select s.*, s.cash + s.bank as total
  from (
    select u.id as unit_id, u.name, u.business_type, u.is_active, u.min_balance, u.bank_account_id,
           (u.opening_cash + coalesce(sum(l.delta) filter (where l.pocket = 'tunai'), 0))::bigint as cash,
           (u.opening_bank + coalesce(sum(l.delta) filter (where l.pocket = 'bank'),  0))::bigint as bank
    from units u left join ledger_entries l on l.unit_id = u.id
    group by u.id
  ) s;

-- Saldo pada tanggal tertentu (untuk "saldo awal bulan" di laporan)
create function balance_as_of(p_unit uuid, p_date date)
returns table (saldo_tunai bigint, saldo_bank bigint) language sql stable as $$
  select (u.opening_cash + coalesce(sum(l.delta) filter (where l.pocket = 'tunai' and l.entry_date <= p_date), 0))::bigint,
         (u.opening_bank + coalesce(sum(l.delta) filter (where l.pocket = 'bank'  and l.entry_date <= p_date), 0))::bigint
  from units u left join ledger_entries l on l.unit_id = u.id
  where u.id = p_unit group by u.id $$;

-- Laporan bulanan per unit (hanya pemasukan/pengeluaran; transfer & pindah dana tidak ikut)
create view v_monthly_summary with (security_invoker = true) as
  select unit_id, date_trunc('month', tx_date::timestamp)::date as month,
         coalesce(sum(amount) filter (where tx_type = 'pemasukan'), 0)::bigint   as pemasukan,
         coalesce(sum(amount) filter (where tx_type = 'pengeluaran'), 0)::bigint as pengeluaran,
         (coalesce(sum(amount) filter (where tx_type = 'pemasukan'), 0)
        - coalesce(sum(amount) filter (where tx_type = 'pengeluaran'), 0))::bigint as selisih
  from transactions where status = 'aktif' group by 1, 2;

create view v_category_summary with (security_invoker = true) as
  select t.unit_id, date_trunc('month', t.tx_date::timestamp)::date as month,
         t.tx_type, c.id as category_id, c.name as category_name,
         sum(t.amount)::bigint as total, count(*) as jumlah
  from transactions t join categories c on c.id = t.category_id
  where t.status = 'aktif' group by 1, 2, 3, 4, 5;

create view v_cycle_summary with (security_invoker = true) as
  select cy.id as cycle_id, cy.unit_id, cy.name, cy.status, cy.start_date,
         coalesce(sum(t.amount) filter (where t.tx_type = 'pemasukan'), 0)::bigint   as pemasukan,
         coalesce(sum(t.amount) filter (where t.tx_type = 'pengeluaran'), 0)::bigint as pengeluaran,
         (coalesce(sum(t.amount) filter (where t.tx_type = 'pemasukan'), 0)
        - coalesce(sum(t.amount) filter (where t.tx_type = 'pengeluaran'), 0))::bigint as selisih
  from cycles cy left join transactions t on t.cycle_id = cy.id and t.status = 'aktif'
  group by cy.id;

-- Sisa utang per pinjaman
create view loan_balances with (security_invoker = true) as
  select s.*, s.principal_effective - s.paid as outstanding,
         case when s.principal_effective = 0 then 'tidak_berlaku'
              when s.principal_effective - s.paid <= 0 then 'lunas'
              else 'belum_lunas' end as loan_status
  from (
    select l.id, l.lender_unit_id, l.borrower_unit_id, l.loan_date, l.is_opening, l.note,
           (case when l.is_opening then l.principal
                 else coalesce(sum(t.amount) filter (where t.kind = 'pinjaman' and t.status = 'disetujui'), 0)
            end)::bigint as principal_effective,
           coalesce(sum(t.amount) filter (where t.kind = 'cicilan' and t.status = 'disetujui'), 0)::bigint as paid,
           greatest(l.loan_date, coalesce(max(t.effective_date) filter (where t.status = 'disetujui'), l.loan_date)) as last_activity
    from loans l left join transfers t on t.loan_id = l.id
    group by l.id
  ) s;

-- Peringatan saldo: kuning = di bawah batas minimum, merah = ada kantong/total minus
create view v_alert_balance with (security_invoker = true) as
  select unit_id, name, cash, bank, total, min_balance,
         case when cash < 0 or bank < 0 or total < 0 then 'minus' else 'rendah' end as level
  from unit_balances
  where is_active and (cash < 0 or bank < 0 or total < min_balance);

-- Peringatan pinjaman lama belum dicicil
create view v_alert_loans with (security_invoker = true) as
  select b.id as loan_id, b.lender_unit_id, b.borrower_unit_id, b.outstanding, b.last_activity,
         (today_wib() - b.last_activity) as hari_tanpa_cicilan
  from loan_balances b, app_settings s
  where b.outstanding > 0 and b.last_activity < today_wib() - s.loan_stale_days;

-- Nama unit untuk semua pengguna login (agar kasir bisa melihat nama unit lawan pinjaman)
create view unit_directory as select id, name, business_type from units where is_active;

-- ---------- 6. Fungsi (RPC) untuk transfer, persetujuan, dan tutup buku ----------
-- Admin: langsung disetujui. Kasir: berstatus 'diajukan' sampai disetujui admin.
create function create_transfer(
  p_kind transfer_kind, p_loan_id uuid,
  p_from_unit uuid, p_from_pocket cash_pocket,
  p_to_unit uuid,   p_to_pocket cash_pocket,
  p_amount bigint, p_date date, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_admin boolean := is_admin(); v_loan uuid; v_id uuid;
        v_lender uuid; v_borrower uuid; v_out bigint;
begin
  if auth.uid() is null then raise exception 'Harus login'; end if;
  if not (v_admin or has_unit_access(p_from_unit) or has_unit_access(p_to_unit)) then
    raise exception 'Tidak punya akses ke unit ini';
  end if;
  if p_from_unit = p_to_unit then raise exception 'Unit asal dan tujuan harus berbeda'; end if;
  if p_amount <= 0 then raise exception 'Jumlah harus lebih dari nol'; end if;

  if p_kind = 'pinjaman' then
    insert into loans (lender_unit_id, borrower_unit_id, principal, loan_date, note)
    values (p_from_unit, p_to_unit, p_amount, p_date, p_note) returning id into v_loan;
  else
    select lender_unit_id, borrower_unit_id into v_lender, v_borrower from loans where id = p_loan_id;
    if not found then raise exception 'Pinjaman tidak ditemukan'; end if;
    if p_from_unit <> v_borrower or p_to_unit <> v_lender then
      raise exception 'Cicilan harus dari unit peminjam ke unit pemberi';
    end if;
    select outstanding into v_out from loan_balances where id = p_loan_id;
    if p_amount > v_out then raise exception 'Cicilan melebihi sisa utang (Rp %)', v_out; end if;
    v_loan := p_loan_id;
  end if;

  insert into transfers (loan_id, kind, from_unit_id, from_pocket, to_unit_id, to_pocket,
                         amount, effective_date, note, status, requested_by, approved_by, decided_at)
  values (v_loan, p_kind, p_from_unit, p_from_pocket, p_to_unit, p_to_pocket,
          p_amount, p_date, p_note,
          case when v_admin then 'disetujui'::transfer_status else 'diajukan'::transfer_status end,
          auth.uid(),
          case when v_admin then auth.uid() end,
          case when v_admin then now() end)
  returning id into v_id;
  return v_id;
end $$;

-- Admin menyetujui / menolak pengajuan, atau membatalkan transfer yang sudah disetujui
create function decide_transfer(p_id uuid, p_status transfer_status) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Hanya admin'; end if;
  update transfers set status = p_status, approved_by = auth.uid(), decided_at = now() where id = p_id;
end $$;

-- Tutup / buka bulan per unit (bulan berjalan belum boleh ditutup)
create function close_month(p_unit uuid, p_month date) returns void
language plpgsql security definer set search_path = public as $$
declare v_m date := date_trunc('month', p_month::timestamp)::date;
begin
  if not is_admin() then raise exception 'Hanya admin'; end if;
  if v_m >= date_trunc('month', today_wib()::timestamp)::date then
    raise exception 'Bulan berjalan belum bisa ditutup';
  end if;
  insert into month_closures (unit_id, month, closed_by) values (p_unit, v_m, auth.uid())
  on conflict do nothing;
  insert into month_closure_log (unit_id, month, action, by_user) values (p_unit, v_m, 'ditutup', auth.uid());
end $$;

create function reopen_month(p_unit uuid, p_month date) returns void
language plpgsql security definer set search_path = public as $$
declare v_m date := date_trunc('month', p_month::timestamp)::date;
begin
  if not is_admin() then raise exception 'Hanya admin'; end if;
  delete from month_closures where unit_id = p_unit and month = v_m;
  insert into month_closure_log (unit_id, month, action, by_user) values (p_unit, v_m, 'dibuka', auth.uid());
end $$;

-- Tutup semua bulan dari awal riwayat sampai bulan tertentu (untuk data impor 2024).
-- p_unit null = semua unit aktif.
create function close_months_until(p_unit uuid, p_until date) returns int
language plpgsql security definer set search_path = public as $$
declare r record; m date; n int := 0;
        v_last date := date_trunc('month', p_until::timestamp)::date;
begin
  if not is_admin() then raise exception 'Hanya admin'; end if;
  if v_last >= date_trunc('month', today_wib()::timestamp)::date then
    raise exception 'Bulan berjalan belum bisa ditutup';
  end if;
  for r in select id, start_date from units where is_active and (p_unit is null or id = p_unit) loop
    m := date_trunc('month', r.start_date::timestamp)::date;
    while m <= v_last loop
      insert into month_closures (unit_id, month, closed_by) values (r.id, m, auth.uid())
      on conflict do nothing;
      if found then
        insert into month_closure_log (unit_id, month, action, by_user) values (r.id, m, 'ditutup', auth.uid());
        n := n + 1;
      end if;
      m := (m + interval '1 month')::date;
    end loop;
  end loop;
  return n;
end $$;

revoke execute on function create_transfer, decide_transfer, close_month, reopen_month, close_months_until from public, anon;
grant  execute on function create_transfer, decide_transfer, close_month, reopen_month, close_months_until to authenticated;

-- ---------- 7. Aturan akses (Row Level Security) ----------
alter table profiles            enable row level security;
alter table bank_accounts       enable row level security;
alter table units               enable row level security;
alter table cashier_units       enable row level security;
alter table categories          enable row level security;
alter table cycles              enable row level security;
alter table transactions        enable row level security;
alter table transaction_history enable row level security;
alter table pocket_moves        enable row level security;
alter table loans               enable row level security;
alter table transfers           enable row level security;
alter table month_closures      enable row level security;
alter table month_closure_log   enable row level security;
alter table app_settings        enable row level security;

-- Profil: kasir hanya melihat dirinya; admin mengelola semua (kata sandi diatur lewat Supabase Auth)
create policy profiles_select on profiles for select to authenticated using (id = auth.uid() or is_admin());
create policy profiles_admin  on profiles for all    to authenticated using (is_admin()) with check (is_admin());

create policy cashier_units_select on cashier_units for select to authenticated using (user_id = auth.uid() or is_admin());
create policy cashier_units_admin  on cashier_units for all    to authenticated using (is_admin()) with check (is_admin());

create policy bank_accounts_admin on bank_accounts for all to authenticated using (is_admin()) with check (is_admin());

create policy units_select on units for select to authenticated using (has_unit_access(id));
create policy units_admin  on units for all    to authenticated using (is_admin()) with check (is_admin());

create policy categories_select on categories for select to authenticated using (true);
create policy categories_admin  on categories for all    to authenticated using (is_admin()) with check (is_admin());

create policy cycles_select on cycles for select to authenticated using (has_unit_access(unit_id));
create policy cycles_admin  on cycles for all    to authenticated using (is_admin()) with check (is_admin());

-- Transaksi: kasir hanya pada unit yang ditugaskan; tidak ada kebijakan hapus
create policy tx_select on transactions for select to authenticated using (has_unit_access(unit_id));
create policy tx_insert on transactions for insert to authenticated
  with check (has_unit_access(unit_id) and created_by = auth.uid());
create policy tx_update on transactions for update to authenticated
  using (has_unit_access(unit_id)) with check (has_unit_access(unit_id));

create policy hist_select on transaction_history for select to authenticated using (is_admin());

create policy moves_select on pocket_moves for select to authenticated using (has_unit_access(unit_id));
create policy moves_insert on pocket_moves for insert to authenticated
  with check (has_unit_access(unit_id) and created_by = auth.uid());
create policy moves_update on pocket_moves for update to authenticated
  using (has_unit_access(unit_id)) with check (has_unit_access(unit_id));

-- Pinjaman & transfer: dibaca oleh pihak yang terlibat; dibuat lewat fungsi create_transfer
create policy loans_select on loans for select to authenticated
  using (has_unit_access(lender_unit_id) or has_unit_access(borrower_unit_id));
create policy loans_admin  on loans for all    to authenticated using (is_admin()) with check (is_admin());

create policy transfers_select on transfers for select to authenticated
  using (has_unit_access(from_unit_id) or has_unit_access(to_unit_id));

create policy closures_select on month_closures for select to authenticated using (has_unit_access(unit_id));
create policy closure_log_select on month_closure_log for select to authenticated using (is_admin());

create policy settings_select on app_settings for select to authenticated using (true);
create policy settings_admin  on app_settings for update to authenticated using (is_admin()) with check (is_admin());

-- Pengguna anonim (belum login) tidak boleh mengakses apa pun
revoke all on all tables    in schema public from anon;
revoke all on all functions in schema public from anon;
grant select on unit_directory to authenticated;

-- ---------- 8. Penyimpanan foto nota ----------
-- Aturan nama file: <unit_id>/<nama-file>.jpg  (folder pertama = id unit)
insert into storage.buckets (id, name, public) values ('receipts', 'receipts', false)
on conflict (id) do nothing;

create policy receipts_select on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and public.has_unit_access(((storage.foldername(name))[1])::uuid));
create policy receipts_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and public.has_unit_access(((storage.foldername(name))[1])::uuid));
create policy receipts_update on storage.objects for update to authenticated
  using (bucket_id = 'receipts' and public.has_unit_access(((storage.foldername(name))[1])::uuid));
create policy receipts_delete on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and public.is_admin());

-- ---------- 9. Kategori awal (admin bisa mengubah lewat aplikasi) ----------
create function _seed(bt business_type, tt tx_type, names text[]) returns void language sql as $$
  insert into categories (business_type, tx_type, name, sort_order)
  select bt, tt, n, o from unnest(names) with ordinality as t(n, o) $$;

select _seed('air_isi_ulang','pemasukan',  array['Penjualan air isi ulang','Penjualan galon baru atau tutup galon','Ongkos antar','Lainnya']);
select _seed('air_isi_ulang','pengeluaran',array['Listrik','Gaji karyawan','Filter dan cartridge','Lampu UV dan perawatan mesin','Servis pompa atau mesin','Air baku','Galon, tutup, dan segel','BBM antar','Uji kualitas air dan perizinan','Kebersihan dan perlengkapan','Lainnya']);
select _seed('gas_lpg','pemasukan',        array['Penjualan tabung','Penjualan isi ulang','Lainnya']);
select _seed('gas_lpg','pengeluaran',      array['Pembelian stok tabung dari agen','Gaji karyawan','Listrik','BBM antar','Perawatan','Lainnya']);
select _seed('laundry','pemasukan',        array['Cuci kiloan','Cuci satuan','Setrika saja','Antar-jemput','Lainnya']);
select _seed('laundry','pengeluaran',      array['Deterjen dan pewangi','Listrik','Air','Gaji karyawan','Perawatan mesin','Plastik dan hanger','Lainnya']);
select _seed('peternakan','pemasukan',     array['Penjualan hewan ternak','Penjualan hasil olahan','Lainnya']);
select _seed('peternakan','pengeluaran',   array['Pembelian bibit atau bakalan','Pakan','Obat dan vitamin','Dokter hewan','Gaji karyawan','Perawatan kandang','Transportasi','Lainnya']);
select _seed('pertanian','pemasukan',      array['Penjualan hasil panen','Lainnya']);
select _seed('pertanian','pengeluaran',    array['Bibit','Pupuk','Pestisida','Sewa atau olah lahan','Irigasi dan listrik pompa','Upah panen','Transportasi','Lainnya']);
select _seed('lainnya','pemasukan',        array['Penjualan','Lainnya']);
select _seed('lainnya','pengeluaran',      array['Operasional','Gaji karyawan','Lainnya']);
drop function _seed(business_type, tx_type, text[]);

-- =====================================================================
-- LANGKAH SETELAH MENJALANKAN SKEMA INI
-- 1. Supabase > Authentication > Providers > Email: MATIKAN "Allow new users to sign up"
--    (kasir tidak boleh mendaftar sendiri; akun dibuat admin).
-- 2. Buat akun admin: Authentication > Users > Add user (email asli + kata sandi), lalu jalankan:
--      update profiles set role = 'admin', full_name = 'Nama Manager'
--      where id = (select id from auth.users where email = 'email-admin@contoh.com');
-- 3. Akun kasir dibuat dari aplikasi (lewat fungsi server di Vercel dengan service role) memakai
--    email internal username@buma.local; profil terbentuk otomatis sebagai 'cashier'.
-- 4. Input unit usaha, saldo awal, rekening bank, dan penugasan kasir lewat menu admin.
-- =====================================================================
