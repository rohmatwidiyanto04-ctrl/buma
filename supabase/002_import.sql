-- =====================================================================
-- BUMA - Migrasi 002: dukungan impor Excel/CSV
-- Jalankan SETELAH schema.sql (SQL Editor > New query). Aman dijalankan sekali.
-- Isi: tabel batch impor, penanda batch di transaksi/pinjaman, dan fungsi
--      impor yang sifatnya semua-atau-tidak-sama-sekali, plus pembatalan impor.
-- =====================================================================

create table import_batches (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('transaksi', 'pinjaman')),
  filename     text,
  row_count    int not null,
  status       text not null default 'aktif' check (status in ('aktif', 'dibatalkan')),
  created_by   uuid references profiles(id) default auth.uid(),
  created_at   timestamptz not null default now(),
  cancelled_at timestamptz
);

alter table transactions add column import_batch_id uuid references import_batches(id);
alter table loans        add column import_batch_id uuid references import_batches(id);
create index on transactions (import_batch_id);

alter table import_batches enable row level security;
create policy import_batches_admin on import_batches for all to authenticated
  using (is_admin()) with check (is_admin());
revoke all on import_batches from anon;

-- Impor transaksi. Semua baris masuk atau tidak sama sekali. Seluruh aturan
-- (tanggal, bulan ditutup, kategori) tetap diperiksa oleh trigger untuk tiap baris.
create function import_transactions(p_filename text, p_rows jsonb) returns jsonb
language plpgsql as $$
declare v_batch uuid; v_n int;
begin
  if not is_admin() then raise exception 'Hanya admin'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'Tidak ada baris untuk diimpor'; end if;
  if jsonb_array_length(p_rows) > 20000 then raise exception 'Maksimal 20.000 baris per impor'; end if;
  v_n := jsonb_array_length(p_rows);
  insert into import_batches (kind, filename, row_count) values ('transaksi', p_filename, v_n) returning id into v_batch;
  insert into transactions (unit_id, tx_date, tx_type, pocket, category_id, amount, note, cycle_id, source, import_batch_id)
  select (r->>'unit_id')::uuid, (r->>'tx_date')::date, (r->>'tx_type')::tx_type, (r->>'pocket')::cash_pocket,
         (r->>'category_id')::uuid, (r->>'amount')::bigint, nullif(r->>'note', ''), nullif(r->>'cycle_id', '')::uuid,
         'import', v_batch
  from jsonb_array_elements(p_rows) r;
  return jsonb_build_object('batch_id', v_batch, 'inserted', v_n);
end $$;

-- Impor pinjaman lama (data awal). Tidak menggerakkan kas; hanya mencatat sisa utang.
create function import_opening_loans(p_filename text, p_rows jsonb) returns jsonb
language plpgsql as $$
declare v_batch uuid; v_n int;
begin
  if not is_admin() then raise exception 'Hanya admin'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'Tidak ada baris untuk diimpor'; end if;
  v_n := jsonb_array_length(p_rows);
  insert into import_batches (kind, filename, row_count) values ('pinjaman', p_filename, v_n) returning id into v_batch;
  insert into loans (lender_unit_id, borrower_unit_id, principal, loan_date, note, is_opening, import_batch_id)
  select (r->>'lender_unit_id')::uuid, (r->>'borrower_unit_id')::uuid, (r->>'principal')::bigint,
         (r->>'loan_date')::date, nullif(r->>'note', ''), true, v_batch
  from jsonb_array_elements(p_rows) r;
  return jsonb_build_object('batch_id', v_batch, 'inserted', v_n);
end $$;

-- Membatalkan satu impor. Transaksi ditandai "dibatalkan" (jejak tetap ada).
-- Pinjaman awal dihapus (gagal jika sudah ada cicilan atas pinjaman itu).
create function cancel_import_batch(p_batch uuid) returns int
language plpgsql as $$
declare v_kind text; v_n int;
begin
  if not is_admin() then raise exception 'Hanya admin'; end if;
  select kind into v_kind from import_batches where id = p_batch and status = 'aktif';
  if not found then raise exception 'Impor tidak ditemukan atau sudah dibatalkan'; end if;
  if v_kind = 'transaksi' then
    update transactions set status = 'dibatalkan' where import_batch_id = p_batch and status = 'aktif';
  else
    delete from loans where import_batch_id = p_batch;
  end if;
  get diagnostics v_n = row_count;
  update import_batches set status = 'dibatalkan', cancelled_at = now() where id = p_batch;
  return v_n;
end $$;

revoke execute on function import_transactions, import_opening_loans, cancel_import_batch from public, anon;
grant  execute on function import_transactions, import_opening_loans, cancel_import_batch to authenticated;
