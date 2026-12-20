// Pembacaan file Excel/CSV dan pembersihan nilai untuk fitur impor (tanpa dependensi React)

export type Cell = string | number | boolean | Date | null | undefined
export type Table = { headers: string[]; rows: { line: number; cells: Record<string, Cell> }[] }

const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')

export const TX_COLUMNS: Record<string, string[]> = {
  tanggal: ['tanggal', 'tgl', 'date'],
  jenis: ['jenis', 'tipe', 'type', 'jenistransaksi'],
  kategori: ['kategori', 'pos', 'category'],
  jumlah: ['jumlah', 'nominal', 'nilai', 'amount', 'rp'],
  kantong: ['kantong', 'kas', 'metode', 'pocket'],
  keterangan: ['keterangan', 'catatan', 'uraian', 'deskripsi', 'note'],
  siklus: ['siklus', 'cycle', 'batch'],
  unit: ['unit', 'unitusaha'],
}
export const LOAN_COLUMNS: Record<string, string[]> = {
  pemberi: ['pemberi', 'unitpemberi', 'dari', 'lender'],
  peminjam: ['peminjam', 'unitpeminjam', 'kepada', 'borrower'],
  sisa: ['sisautang', 'sisa', 'utang', 'jumlah', 'nominal'],
  tanggal: ['tanggal', 'tgl', 'date'],
  keterangan: ['keterangan', 'catatan', 'note'],
}

function parseCsv(text: string): string[][] {
  text = text.replace(/^\uFEFF/, '')
  const first = text.split(/\r?\n/, 1)[0] ?? ''
  const count = (c: string) => first.split(c).length - 1
  const delim = count(';') > count(',') ? ';' : count('\t') > count(',') ? '\t' : ','
  const rows: string[][] = []
  let row: string[] = [], cur = '', q = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++ }
      else if (ch === '"') q = false
      else cur += ch
    } else if (ch === '"') q = true
    else if (ch === delim) { row.push(cur); cur = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cur); rows.push(row); row = []; cur = ''
    } else cur += ch
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row) }
  return rows
}

// Membaca file .xlsx/.csv dan memetakan judul kolom (boleh beda huruf/spasi) ke nama baku
export async function readTable(file: File, columns: Record<string, string[]>): Promise<Table> {
  let grid: Cell[][]
  if (/\.(csv|txt)$/i.test(file.name)) {
    grid = parseCsv(await file.text())
  } else {
    const { readSheet } = await import('read-excel-file/browser')
    grid = (await readSheet(file)) as Cell[][]
  }
  const isEmpty = (r: Cell[]) => r.every((c) => c === null || c === undefined || String(c).trim() === '')
  const hi = grid.findIndex((r) => !isEmpty(r))
  if (hi < 0) throw new Error('File kosong')
  const lookup: Record<string, string> = {}
  for (const [key, aliases] of Object.entries(columns)) aliases.forEach((a) => { if (!(a in lookup)) lookup[a] = key })
  const colKeys = grid[hi].map((h) => lookup[norm(h)] ?? '')
  const rows: Table['rows'] = []
  for (let i = hi + 1; i < grid.length; i++) {
    if (isEmpty(grid[i])) continue
    const cells: Record<string, Cell> = {}
    colKeys.forEach((k, ci) => { if (k && !(k in cells)) cells[k] = grid[i][ci] })
    rows.push({ line: i + 1, cells })
  }
  return { headers: Array.from(new Set(colKeys.filter(Boolean))), rows }
}

const MONTHS: Record<string, number> = {
  jan: 1, januari: 1, feb: 2, februari: 2, mar: 3, maret: 3, apr: 4, april: 4, mei: 5, may: 5, jun: 6, juni: 6,
  jul: 7, juli: 7, agu: 8, agt: 8, agustus: 8, aug: 8, sep: 9, sept: 9, september: 9, okt: 10, oktober: 10, oct: 10,
  nov: 11, november: 11, des: 12, desember: 12, dec: 12,
}

function ymd(y: number, m: number, d: number): string | null {
  if (y < 1990 || y > 2100) return null
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null
  return dt.toISOString().slice(0, 10)
}

export function parseDate(v: Cell): string | null {
  if (v === null || v === undefined || v === '') return null
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10)
  if (typeof v === 'number') {
    if (v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10)
    return null
  }
  const s = String(v).trim()
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) return ymd(+m[1], +m[2], +m[3])
  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/) // hari/bulan/tahun
  if (m) return ymd(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1])
  m = s.match(/^(\d{1,2})\s+([A-Za-z]+)\.?\s+(\d{4})$/)
  if (m && MONTHS[m[2].toLowerCase()]) return ymd(+m[3], MONTHS[m[2].toLowerCase()], +m[1])
  return null
}

// Mengubah "Rp 1.250.000", "1,250,000", 1250000 menjadi angka rupiah bulat
export function parseAmount(v: Cell): number | null {
  if (v === null || v === undefined || v === '') return null
  if (typeof v === 'number') return isFinite(v) ? Math.round(v) : null
  let s = String(v).trim().replace(/rp\.?/gi, '').replace(/\s/g, '')
  if (!s) return null
  const neg = /^-|^\(.*\)$/.test(s)
  s = s.replace(/[()-]/g, '')
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '')
  else s = s.replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(s)) return null
  const n = Math.round(parseFloat(s))
  return neg ? -n : n
}

export function parseJenis(v: Cell): 'pemasukan' | 'pengeluaran' | null {
  const s = norm(v)
  if (['pemasukan', 'masuk', 'income', 'in', 'debit', 'penerimaan', 'pendapatan'].includes(s)) return 'pemasukan'
  if (['pengeluaran', 'keluar', 'expense', 'out', 'kredit', 'biaya', 'belanja'].includes(s)) return 'pengeluaran'
  return null
}

export function parsePocket(v: Cell): 'tunai' | 'bank' | null | 'blank' {
  if (v === null || v === undefined || String(v).trim() === '') return 'blank'
  const s = norm(v)
  if (['tunai', 'cash', 'kas', 'laci'].includes(s)) return 'tunai'
  if (['bank', 'transfer', 'rekening', 'tf'].includes(s)) return 'bank'
  return null
}

export const clean = (v: Cell) => (v === null || v === undefined ? '' : String(v).trim())
export const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')

export function csvEscape(s: unknown) {
  const t = String(s ?? '')
  return /[",\n;]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
}
export function downloadText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob(['\uFEFF' + text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  URL.revokeObjectURL(url)
}

export async function downloadTemplate(kind: 'transaksi' | 'pinjaman') {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const h = (value: string) => ({ value, fontWeight: 'bold' as const })
  const data =
    kind === 'transaksi'
      ? [[h('tanggal'), h('jenis'), h('kategori'), h('jumlah'), h('kantong'), h('keterangan'), h('siklus'), h('unit')]]
      : [[h('pemberi'), h('peminjam'), h('sisa_utang'), h('tanggal'), h('keterangan')]]
  const help =
    kind === 'transaksi'
      ? [
          'Isi mulai baris ke-2 pada sheet "Data". Jangan ubah judul kolom.',
          'tanggal: 15/01/2024 atau 2024-01-15 (hari/bulan/tahun).',
          'jenis: pemasukan atau pengeluaran.',
          'kategori: nama pos, misalnya Listrik atau Pakan. Nama yang belum dikenal bisa dipetakan saat pratinjau.',
          'jumlah: angka rupiah, misalnya 1250000 atau Rp 1.250.000.',
          'kantong: tunai atau bank (kosong = memakai pilihan default di aplikasi).',
          'keterangan: catatan bebas (wajib jika kategori "Lainnya").',
          'siklus: nama siklus (opsional, khusus peternakan dan pertanian).',
          'unit: boleh dikosongkan jika satu file untuk satu unit; pilih unitnya di aplikasi.',
          'Perpindahan uang antar unit, setoran ke bank, dan penarikan tunai jangan dimasukkan di sini; catat lewat menu Transfer.',
        ]
      : [
          'Isi mulai baris ke-2 pada sheet "Data". Jangan ubah judul kolom.',
          'pemberi dan peminjam: nama unit persis seperti di aplikasi.',
          'sisa_utang: sisa utang saat ini dalam rupiah, bukan pokok awal.',
          'tanggal: opsional; kosong = hari ini.',
          'Pinjaman lama tidak mengubah saldo kas unit.',
        ]
  await writeXlsxFile(
    [
      { sheet: 'Data', data, columns: data[0].map(() => ({ width: 16 })) },
      { sheet: 'Petunjuk', data: help.map((t) => [{ value: t }]), columns: [{ width: 110 }] },
    ]
  ).toFile(kind === 'transaksi' ? 'templat-transaksi-buma.xlsx' : 'templat-pinjaman-awal-buma.xlsx')
}
