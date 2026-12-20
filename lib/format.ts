export const rp = (n: number | string | null | undefined) => {
  const v = Number(n ?? 0)
  return (v < 0 ? '−Rp ' : 'Rp ') + Math.abs(v).toLocaleString('id-ID')
}

export const tgl = (d: string) =>
  new Date(d + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })

export const todayWIB = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' })

export const BIZ_LABEL: Record<string, string> = {
  air_isi_ulang: 'Air isi ulang',
  gas_lpg: 'Gas LPG',
  laundry: 'Laundry',
  peternakan: 'Peternakan',
  pertanian: 'Pertanian',
  lainnya: 'Lainnya',
}

export const CYCLE_TYPES = ['peternakan', 'pertanian']

export function nextMonthStart(ym: string) {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(Date.UTC(y, m, 1))
  return d.toISOString().slice(0, 10)
}
