// Price, change and liquidity alerts. Stored in KV, checked by a cron trigger, sent via Expo push.

export type AlertKind = 'price_above' | 'price_below' | 'drop_24h' | 'liquidity_below'
const KINDS: AlertKind[] = ['price_above', 'price_below', 'drop_24h', 'liquidity_below']

export interface Alert {
  id: string
  device: string
  pushToken: string
  mint: string
  symbol: string
  kind: AlertKind
  value: number
  createdAt: number
}

export interface AlertsEnv {
  ALERTS: KVNamespace
  CG_NETWORK: string
  ALERT_MAX_PER_DEVICE: string
  EXPO_PUSH_URL: string
}

export class AlertError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

type Cg = <T>(path: string) => Promise<T>

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const PUSH_TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,}\]$/

// Push tokens are hashed for key names so they never appear in key listings.
async function deviceId(pushToken: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pushToken))
  return [...new Uint8Array(digest)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('')
}

function maxPerDevice(env: AlertsEnv): number {
  const n = Number(env.ALERT_MAX_PER_DEVICE)
  if (!Number.isFinite(n) || n <= 0) throw new AlertError(500, 'Worker config ALERT_MAX_PER_DEVICE is missing or not a number')
  return n
}

async function listFor(env: AlertsEnv, device: string): Promise<Alert[]> {
  const res = await env.ALERTS.list<Alert>({ prefix: `a:${device}:` })
  return res.keys.map((k) => k.metadata).filter((a): a is Alert => !!a)
}

export async function listAlerts(env: AlertsEnv, pushToken: string) {
  if (!PUSH_TOKEN.test(pushToken)) throw new AlertError(400, 'Invalid push token')
  const alerts = await listFor(env, await deviceId(pushToken))
  return { alerts: alerts.map(({ pushToken: _p, ...a }) => a).sort((a, b) => b.createdAt - a.createdAt) }
}

export async function createAlert(env: AlertsEnv, request: Request) {
  const b = (await request.json().catch(() => null)) as Partial<Alert> | null
  if (!b?.pushToken || !PUSH_TOKEN.test(b.pushToken)) throw new AlertError(400, 'Invalid push token')
  if (!b.mint || !BASE58.test(b.mint)) throw new AlertError(400, 'mint must be a Solana address')
  if (!b.kind || !KINDS.includes(b.kind)) throw new AlertError(400, `kind must be one of ${KINDS.join(', ')}`)
  const value = Number(b.value)
  if (!Number.isFinite(value) || value <= 0) throw new AlertError(400, 'value must be a positive number')
  if (b.kind === 'drop_24h' && value >= 100) throw new AlertError(400, 'A 24h drop must be under 100%')
  const symbol = typeof b.symbol === 'string' ? b.symbol.slice(0, 20) : ''
  const device = await deviceId(b.pushToken)
  if ((await listFor(env, device)).length >= maxPerDevice(env)) throw new AlertError(400, `You can have at most ${env.ALERT_MAX_PER_DEVICE} alerts`)
  const alert: Alert = { id: crypto.randomUUID(), device, pushToken: b.pushToken, mint: b.mint, symbol, kind: b.kind, value, createdAt: Date.now() }
  // The alert lives in metadata so the cron can read every alert with list() alone.
  await env.ALERTS.put(`a:${device}:${alert.id}`, '', { metadata: alert })
  const { pushToken: _p, ...pub } = alert
  return { alert: pub }
}

export async function deleteAlert(env: AlertsEnv, pushToken: string, id: string) {
  if (!PUSH_TOKEN.test(pushToken)) throw new AlertError(400, 'Invalid push token')
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new AlertError(400, 'Invalid alert id')
  await env.ALERTS.delete(`a:${await deviceId(pushToken)}:${id}`)
  return { deleted: id }
}

function fmtUsd(v: number): string {
  if (v >= 1) return `$${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
  return `$${v.toPrecision(4)}`
}

function message(a: Alert, price: number | null, change: number | null, liq: number | null) {
  const s = a.symbol || 'Your token'
  switch (a.kind) {
    case 'price_above':
      return price !== null && price >= a.value ? { title: `${s} is up to ${fmtUsd(price)}`, body: `It crossed your ${fmtUsd(a.value)} alert. Tap to trade.` } : null
    case 'price_below':
      return price !== null && price <= a.value ? { title: `${s} fell to ${fmtUsd(price)}`, body: `It crossed your ${fmtUsd(a.value)} alert. Tap to trade.` } : null
    case 'drop_24h':
      return change !== null && change <= -a.value ? { title: `${s} is down ${Math.abs(change).toFixed(1)}% today`, body: `More than your ${a.value}% alert. Tap to review.` } : null
    case 'liquidity_below':
      return liq !== null && liq <= a.value
        ? { title: `${s} liquidity dropped to ${fmtUsd(liq)}`, body: `Below your ${fmtUsd(a.value)} alert. This can come before a rug. Tap to review.` }
        : null
  }
}

// Cron: check every alert against live CoinGecko data and send the ones that trigger, once.
export async function runAlerts(cg: Cg, env: AlertsEnv) {
  const all: { key: string; alert: Alert }[] = []
  let cursor: string | undefined
  do {
    const res = await env.ALERTS.list<Alert>({ prefix: 'a:', cursor })
    for (const k of res.keys) if (k.metadata) all.push({ key: k.name, alert: k.metadata })
    cursor = res.list_complete ? undefined : res.cursor
  } while (cursor)
  if (!all.length) return { checked: 0, sent: 0 }

  const mints = [...new Set(all.map((x) => x.alert.mint))]
  const data = new Map<string, { price: number | null; change: number | null; liq: number | null }>()
  for (let i = 0; i < mints.length; i += 30) {
    const res = await cg<any>(`/onchain/networks/${env.CG_NETWORK}/tokens/multi/${mints.slice(i, i + 30).join(',')}?include=top_pools`)
    const pools = new Map<string, any>()
    for (const inc of res.included ?? []) if (inc.type === 'pool') pools.set(inc.id, inc)
    for (const t of res.data ?? []) {
      const top = pools.get(t.relationships?.top_pools?.data?.[0]?.id)
      const isBase = top?.relationships?.base_token?.data?.id === t.id
      const num = (v: unknown) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v))
      data.set(t.attributes.address, {
        price: num(t.attributes.price_usd),
        change: isBase ? num(top.attributes?.price_change_percentage?.h24) : null,
        liq: num(t.attributes.total_reserve_in_usd),
      })
    }
  }

  const messages: { key: string; to: string; title: string; body: string; data: object }[] = []
  for (const { key, alert } of all) {
    const d = data.get(alert.mint)
    if (!d) continue
    const m = message(alert, d.price, d.change, d.liq)
    if (m) messages.push({ key, to: alert.pushToken, ...m, data: { mint: alert.mint, kind: alert.kind } })
  }
  if (!messages.length) return { checked: all.length, sent: 0 }

  // Expo accepts up to 100 messages per request.
  for (let i = 0; i < messages.length; i += 100) {
    const batch = messages.slice(i, i + 100)
    const res = await fetch(env.EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(batch.map(({ to, title, body, data }) => ({ to, title, body, data, sound: 'default', priority: 'high', channelId: 'alerts' }))),
    })
    if (!res.ok) throw new AlertError(502, `Expo push ${res.status}: ${(await res.text()).slice(0, 200)}`)
    // One-shot alerts: remove once delivered to Expo.
    await Promise.all(batch.map((m) => env.ALERTS.delete(m.key)))
  }
  return { checked: all.length, sent: messages.length }
}
