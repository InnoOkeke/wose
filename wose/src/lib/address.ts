import { isAddress } from '@solana/kit'

// Pulls a Solana address out of a QR payload or pasted text.
// Handles a bare address, a solana: URI, or a URL that contains one.
export function extractAddress(text: string): string | null {
  const matches = text.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g)
  if (!matches) return null
  return matches.find((m) => isAddress(m)) ?? null
}

// Parses a decimal string like "0.25" into base units without floating point.
export function toBaseUnits(input: string, decimals: number): bigint | null {
  const v = input.trim()
  if (!/^\d+(\.\d+)?$/.test(v)) return null
  const [whole, frac = ''] = v.split('.')
  if (frac.length > decimals) return null
  return BigInt(whole + frac.padEnd(decimals, '0'))
}
