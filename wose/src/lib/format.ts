function finite(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

// Price with precision that adapts to tiny memecoin prices: $0.0₅1926
export function price(v: unknown): string {
  const n = finite(v)
  if (n === null) return '—'
  if (n === 0) return '$0.00'
  const abs = Math.abs(n)
  if (abs >= 1000) return `$${n.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`
  if (abs >= 1) return `$${n.toFixed(2)}`
  if (abs >= 0.01) return `$${n.toFixed(4)}`
  // Count leading zeros after the decimal point and show them as a subscript.
  const zeros = Math.floor(-Math.log10(abs)) - 1
  if (zeros >= 3) {
    const digits = Math.round(abs * 10 ** (zeros + 4))
    const sub = String(zeros)
      .split('')
      .map((d) => '₀₁₂₃₄₅₆₇₈₉'[Number(d)])
      .join('')
    return `$0.0${sub}${digits}`
  }
  return `$${n.toPrecision(4)}`
}

export function usd(v: unknown): string {
  const n = finite(v)
  if (n === null) return '—'
  return n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 })
}

export function compact(v: unknown, prefix = '$'): string {
  const n = finite(v)
  if (n === null) return '—'
  const abs = Math.abs(n)
  const units: [number, string][] = [
    [1e12, 'T'],
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'K'],
  ]
  for (const [size, unit] of units) {
    if (abs >= size) return `${prefix}${(n / size).toFixed(abs / size >= 100 ? 0 : 1)}${unit}`
  }
  return `${prefix}${n.toFixed(abs >= 1 ? 0 : 2)}`
}

export function pct(v: unknown): string {
  const n = finite(v)
  if (n === null) return '—'
  const sign = n > 0 ? '+' : ''
  return `${sign}${Math.abs(n) >= 1000 ? compact(n, '') : n.toFixed(2)}%`
}

export function amount(v: unknown, max = 6): string {
  const n = finite(v)
  if (n === null) return '—'
  if (n !== 0 && Math.abs(n) < 10 ** -max) return n.toExponential(2)
  return n.toLocaleString('en-US', { maximumFractionDigits: Math.abs(n) >= 1000 ? 2 : max })
}

export function shortAddress(a: string, size = 4): string {
  return a.length <= size * 2 + 3 ? a : `${a.slice(0, size)}…${a.slice(-size)}`
}

export function age(iso: string | null | undefined): string {
  if (!iso) return '—'
  const ms = Date.now() - Date.parse(iso)
  if (!Number.isFinite(ms)) return '—'
  const m = Math.floor(ms / 60000)
  if (m < 60) return `${Math.max(m, 0)}m`
  const h = Math.floor(m / 60)
  if (h < 48) return `${h}h`
  const d = Math.floor(h / 24)
  if (d < 365) return `${d}d`
  return `${(d / 365).toFixed(1)}y`
}

export { finite }
