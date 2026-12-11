// Links that point at a Solana Action: solana-action:<url>, a blink with ?action=, or a
// Solana Pay transaction request (solana:https://...).
export function isBlinkUrl(text: string): boolean {
  const t = text.trim()
  if (/^solana:https/i.test(t)) return true
  if (/^solana-action:/i.test(t)) {
    const rest = t.replace(/^solana-action:/i, '')
    try {
      return /^https:\/\//i.test(rest) || /^https:\/\//i.test(decodeURIComponent(rest))
    } catch {
      return false
    }
  }
  try {
    const u = new URL(t)
    return u.protocol === 'https:' && (u.searchParams.get('action') ?? '').startsWith('solana-action:')
  } catch {
    return false
  }
}