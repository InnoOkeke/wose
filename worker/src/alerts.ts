// Price, change and liquidity alerts + automatic Holdings Watchdog. Stored in KV, checked every 2 minutes by cron, sent via Expo push.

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

export interface WatchdogToken {
  mint: string
  symbol: string
  baselineLiqUsd: number | null
}

export interface Watchdog {
  device: string
  pushToken: string
  owner: string
  dropPct: number
  liqDropPct: number
  tokens: WatchdogToken[]
  fired: Record<string, number>
  updatedAt: number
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
const SKIP_MINTS = new Set([
  'So11111111111111111111111111111111111111112', // Wrapped SOL
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
])
const WATCHDOG_COOLDOWN_MS = 24 * 60 * 60 * 1000
const WATCHDOG_MIN_LIQ_USD = 1000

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

export async function getWatchdog(env: AlertsEnv, pushToken: string) {
  if (!PUSH_TOKEN.test(pushToken)) throw new AlertError(400, 'Invalid push token')
  const device = await deviceId(pushToken)
  const w = (await env.ALERTS.get(`w:${device}`, 'json')) as Watchdog | null
  if (!w) return { watchdog: null }
  const { pushToken: _p, ...pub } = w
  return { watchdog: pub }
}

export async function setWatchdog(cg: Cg, env: AlertsEnv, request: Request) {
  const b = (await request.json().catch(() => null)) as {
    pushToken?: unknown
    owner?: unknown
    dropPct?: unknown
    liqDropPct?: unknown
    tokens?: unknown
  } | null
  if (!b || typeof b.pushToken !== 'string' || !PUSH_TOKEN.test(b.pushToken)) throw new AlertError(400, 'Invalid push token')
  if (typeof b.owner !== 'string' || !BASE58.test(b.owner)) throw new AlertError(400, 'owner must be a Solana wallet address')
  if (!Array.isArray(b.tokens)) throw new AlertError(400, 'tokens must be an array')

  const dropPct = b.dropPct !== undefined ? Number(b.dropPct) : 20
  const liqDropPct = b.liqDropPct !== undefined ? Number(b.liqDropPct) : 50
  if (!Number.isFinite(dropPct) || dropPct < 5 || dropPct >= 95) throw new AlertError(400, 'dropPct must be between 5 and 95')
  if (!Number.isFinite(liqDropPct) || liqDropPct < 10 || liqDropPct >= 95) throw new AlertError(400, 'liqDropPct must be between 10 and 95')

  const max = maxPerDevice(env)
  const seen = new Set<string>()
  const picked: { mint: string; symbol: string }[] = []
  for (const item of b.tokens) {
    const mint = typeof item?.mint === 'string' ? item.mint : ''
    if (!BASE58.test(mint) || SKIP_MINTS.has(mint) || seen.has(mint)) continue
    seen.add(mint)
    picked.push({ mint, symbol: typeof item?.symbol === 'string' ? item.symbol.slice(0, 20) : '' })
    if (picked.length >= max) break
  }

  const snap = await fetchTokenStats(
    cg,
    env,
    picked.map((t) => t.mint),
  )

  const device = await deviceId(b.pushToken)
  const prev = (await env.ALERTS.get(`w:${device}`, 'json')) as Watchdog | null
  const keepFired: Record<string, number> = {}
  if (prev?.fired) {
    const now = Date.now()
    for (const [k, ts] of Object.entries(prev.fired)) {
      const mint = k.split(':')[0]
      if (seen.has(mint) && now - ts < WATCHDOG_COOLDOWN_MS) keepFired[k] = ts
    }
  }

  const tokens: WatchdogToken[] = picked.map((t) => ({
    mint: t.mint,
    symbol: t.symbol || snap.get(t.mint)?.symbol || t.mint.slice(0, 6),
    baselineLiqUsd: snap.get(t.mint)?.liq ?? null,
  }))

  const watchdog: Watchdog = {
    device,
    pushToken: b.pushToken,
    owner: b.owner,
    dropPct,
    liqDropPct,
    tokens,
    fired: keepFired,
    updatedAt: Date.now(),
  }
  await env.ALERTS.put(`w:${device}`, JSON.stringify(watchdog))
  const { pushToken: _p, ...pub } = watchdog
  return { watchdog: pub }
}

export async function deleteWatchdog(env: AlertsEnv, pushToken: string) {
  if (!PUSH_TOKEN.test(pushToken)) throw new AlertError(400, 'Invalid push token')
  const device = await deviceId(pushToken)
  await env.ALERTS.delete(`w:${device}`)
  return { deleted: true }
}

async function fetchTokenStats(cg: Cg, env: AlertsEnv, mints: string[]) {
  const data = new Map<string, { symbol: string; price: number | null; change: number | null; liq: number | null }>()
  for (let i = 0; i < mints.length; i += 30) {
    const res = await cg<any>(`/onchain/networks/${env.CG_NETWORK}/tokens/multi/${mints.slice(i, i + 30).join(',')}?include=top_pools`)
    const pools = new Map<string, any>()
    for (const inc of res.included ?? []) if (inc.type === 'pool') pools.set(inc.id, inc)
    for (const t of res.data ?? []) {
      const top = pools.get(t.relationships?.top_pools?.data?.[0]?.id)
      const isBase = top?.relationships?.base_token?.data?.id === t.id
      const num = (v: unknown) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v))
      data.set(t.attributes.address, {
        symbol: typeof t.attributes.symbol === 'string' ? t.attributes.symbol : '',
        price: num(t.attributes.price_usd),
        change: isBase ? num(top.attributes?.price_change_percentage?.h24) : null,
        liq: num(t.attributes.total_reserve_in_usd),
      })
    }
  }
  return data
}

function fmtUsd(v: number): string {
  if (v >= 1) return `$${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
  return `$${v.toPrecision(4)}`
}

function message(a: Alert, price: number | null, change: number | null, liq: number | null) {
  const s = a.symbol || 'Your token'
  switch (a.kind) {
    case 'price_above':
      return price !== null && price >= a.value ? { title: `${s} is up to ${fmtUsd(price)}`, body: `It crossed your ${fmtUsd(a.value)} alert. Tap to swap.` } : null
    case 'price_below':
      return price !== null && price <= a.value ? { title: `${s} fell to ${fmtUsd(price)}`, body: `It crossed your ${fmtUsd(a.value)} alert. Tap to swap.` } : null
    case 'drop_24h':
      return change !== null && change <= -a.value ? { title: `${s} is down ${Math.abs(change).toFixed(1)}% today`, body: `More than your ${a.value}% alert. Tap to review.` } : null
    case 'liquidity_below':
      return liq !== null && liq <= a.value
        ? { title: `${s} liquidity dropped to ${fmtUsd(liq)}`, body: `Below your ${fmtUsd(a.value)} alert. This can come before a rug. Tap to review.` }
        : null
  }
}

// Cron: check every manual alert and every active Holdings Watchdog against live CoinGecko data.
export async function runAlerts(cg: Cg, env: AlertsEnv) {
  const all: { key: string; alert: Alert }[] = []
  let cursor: string | undefined
  do {
    const res = await env.ALERTS.list<Alert>({ prefix: 'a:', cursor })
    for (const k of res.keys) if (k.metadata) all.push({ key: k.name, alert: k.metadata })
    cursor = res.list_complete ? undefined : res.cursor
  } while (cursor)

  const watchdogs: { key: string; watchdog: Watchdog }[] = []
  let wCursor: string | undefined
  do {
    const res = await env.ALERTS.list({ prefix: 'w:', cursor: wCursor })
    for (const k of res.keys) {
      const w = (await env.ALERTS.get(k.name, 'json')) as Watchdog | null
      if (w && w.tokens.length) watchdogs.push({ key: k.name, watchdog: w })
    }
    wCursor = res.list_complete ? undefined : res.cursor
  } while (wCursor)

  if (!all.length && !watchdogs.length) return { checked: 0, sent: 0 }

  const mints = [...new Set([...all.map((x) => x.alert.mint), ...watchdogs.flatMap((x) => x.watchdog.tokens.map((t) => t.mint))])]
  const data = await fetchTokenStats(cg, env, mints)

  const messages: { deleteKey?: string; to: string; title: string; body: string; categoryId: string; data: object }[] = []
  for (const { key, alert } of all) {
    const d = data.get(alert.mint)
    if (!d) continue
    const m = message(alert, d.price, d.change, d.liq)
    if (m) {
      messages.push({
        deleteKey: key,
        to: alert.pushToken,
        ...m,
        categoryId: alert.kind === 'liquidity_below' ? 'safety_alert' : 'trade_alert',
        data: { mint: alert.mint, kind: alert.kind },
      })
    }
  }

  const now = Date.now()
  const updatedWatchdogs: { key: string; watchdog: Watchdog }[] = []
  for (const { key, watchdog: w } of watchdogs) {
    let dirty = false
    for (const t of w.tokens) {
      const d = data.get(t.mint)
      if (!d) continue
      const sym = t.symbol || d.symbol || 'Token'
      const liqKey = `${t.mint}:liq`
      const dropKey = `${t.mint}:drop`

      if (
        d.liq !== null &&
        t.baselineLiqUsd !== null &&
        t.baselineLiqUsd >= WATCHDOG_MIN_LIQ_USD &&
        d.liq <= t.baselineLiqUsd * (1 - w.liqDropPct / 100) &&
        now - (w.fired[liqKey] ?? 0) >= WATCHDOG_COOLDOWN_MS
      ) {
        const drop = Math.round((1 - d.liq / t.baselineLiqUsd) * 100)
        messages.push({
          to: w.pushToken,
          title: `Watchdog: ${sym} liquidity dropped ${drop}%`,
          body: `Pool liquidity fell to ${fmtUsd(d.liq)} (was ${fmtUsd(t.baselineLiqUsd)}). Tap to check safety or sell.`,
          categoryId: 'safety_alert',
          data: { mint: t.mint, kind: 'liquidity_below' },
        })
        w.fired[liqKey] = now
        dirty = true
      } else if (d.change !== null && d.change <= -w.dropPct && now - (w.fired[dropKey] ?? 0) >= WATCHDOG_COOLDOWN_MS) {
        messages.push({
          to: w.pushToken,
          title: `Watchdog: ${sym} is down ${Math.abs(d.change).toFixed(1)}% (24h)`,
          body: `Crossed your -${w.dropPct}% holdings watchdog. Tap to review or sell.`,
          categoryId: 'trade_alert',
          data: { mint: t.mint, kind: 'drop_24h' },
        })
        w.fired[dropKey] = now
        dirty = true
      }
    }
    if (dirty) updatedWatchdogs.push({ key, watchdog: w })
  }

  if (!messages.length) return { checked: all.length + watchdogs.length, sent: 0 }

  // Expo accepts up to 100 messages per request.
  for (let i = 0; i < messages.length; i += 100) {
    const batch = messages.slice(i, i + 100)
    const res = await fetch(env.EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(
        batch.map(({ to, title, body, categoryId, data }) => ({
          to,
          title,
          body,
          categoryId,
          data,
          sound: 'default',
          priority: 'high',
          channelId: 'alerts',
        })),
      ),
    })
    if (!res.ok) throw new AlertError(502, `Expo push ${res.status}: ${(await res.text()).slice(0, 200)}`)
    const toDelete = batch.map((m) => m.deleteKey).filter((k): k is string => !!k)
    if (toDelete.length) await Promise.all(toDelete.map((k) => env.ALERTS.delete(k)))
  }
  if (updatedWatchdogs.length) {
    await Promise.all(updatedWatchdogs.map(({ key, watchdog }) => env.ALERTS.put(key, JSON.stringify(watchdog))))
  }
  return { checked: all.length + watchdogs.length, sent: messages.length }
}
