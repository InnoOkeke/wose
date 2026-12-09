// On/off ramp providers. Each provider declares how its flow works; the Worker reports which ones have
// credentials set. Nothing is quoted or started for a provider whose secrets are missing: the caller gets
// the real reason. Provider secrets live only in Worker secrets (wrangler secret put <NAME>).
import { GuardError } from './guard'

export type RampMode = 'buy' | 'sell'
// form: the app collects details and the provider API quotes and fulfils. hosted: the provider's own widget finishes the order.
// cash: the user completes the order at a physical agent location.
export type RampKind = 'form' | 'hosted' | 'cash'
export type RampMethod = 'mobile' | 'bank' | 'card' | 'ach' | 'cash'

interface Provider {
  id: string
  name: string
  kind: RampKind
  modes: RampMode[]
  // Payment methods for buying, payout methods for selling.
  methods: { buy: RampMethod[]; sell: RampMethod[] }
  blurb: string
  secrets: string[]
  // From the provider's documentation. Omitted means the provider reports coverage itself once its keys are set.
  assets?: string[]
  fiats?: string[]
  countries?: Record<string, string> // ISO country -> local currency
}

export interface RampEnv {
  [secret: string]: unknown
}

// Centiiv Protocol API: https://c-vmch.readme.io/reference/overview-1
const CENTIIV_BASE = 'https://api.centiiv.io'
// Countries Centiiv documents offramp beneficiaries for, with their currency.
const CENTIIV_COUNTRIES: Record<string, string> = {
  NG: 'NGN', KE: 'KES', GH: 'GHS', UG: 'UGX', TZ: 'TZS', RW: 'RWF', CM: 'XAF', GA: 'XAF', CI: 'XOF', SN: 'XOF', TG: 'XOF', CD: 'CDF', ET: 'ETB', ZA: 'ZAR', CN: 'CNY',
}

const PROVIDERS: Provider[] = [
  {
    id: 'centiiv',
    name: 'Centiiv',
    kind: 'form',
    modes: ['buy', 'sell'],
    methods: { buy: ['mobile', 'bank'], sell: ['mobile', 'bank'] },
    blurb: 'Bank transfer and mobile money, settled in stablecoins on Solana.',
    secrets: ['CENTIIV_API_KEY'],
    assets: ['USDC', 'USDT'],
    fiats: [...new Set(Object.values(CENTIIV_COUNTRIES))],
    countries: CENTIIV_COUNTRIES,
  },
  {
    id: 'moneygram',
    name: 'MoneyGram',
    kind: 'cash',
    modes: ['buy', 'sell'],
    methods: { buy: ['cash'], sell: ['cash'] },
    blurb: 'Turn cash into USDC, or USDC into cash, at MoneyGram locations.',
    secrets: ['MONEYGRAM_API_KEY'],
    assets: ['USDC'],
  },
  { id: 'moonpay', name: 'MoonPay', kind: 'hosted', modes: ['buy', 'sell'], methods: { buy: ['card', 'bank'], sell: ['ach', 'bank'] }, blurb: 'Card, bank and Apple or Google Pay.', secrets: ['MOONPAY_PUBLISHABLE_KEY', 'MOONPAY_SECRET_KEY'] },
  { id: 'coinbase', name: 'Coinbase', kind: 'hosted', modes: ['buy', 'sell'], methods: { buy: ['card'], sell: ['ach'] }, blurb: 'Buy and sell with a Coinbase account or card.', secrets: ['COINBASE_CDP_KEY_ID', 'COINBASE_CDP_KEY_SECRET'] },
  { id: 'paybis', name: 'Paybis', kind: 'hosted', modes: ['buy', 'sell'], methods: { buy: ['card', 'bank'], sell: ['bank'] }, blurb: 'Card and bank payments.', secrets: ['PAYBIS_API_KEY'] },
  { id: 'alchemypay', name: 'Alchemy Pay', kind: 'hosted', modes: ['buy', 'sell'], methods: { buy: ['card', 'bank'], sell: ['bank'] }, blurb: 'Card, bank and local payment methods.', secrets: ['ALCHEMYPAY_APP_ID', 'ALCHEMYPAY_SECRET'] },
]

// ACH only exists in the US and Canada.
const ACH_COUNTRIES = ['US', 'CA']
const missing = (env: RampEnv, p: Provider) => p.secrets.filter((s) => !env[s])

export function rampProviders(env: RampEnv) {
  return {
    achCountries: ACH_COUNTRIES,
    providers: PROVIDERS.map((p) => {
      const m = missing(env, p)
      return { id: p.id, name: p.name, kind: p.kind, modes: p.modes, methods: p.methods, blurb: p.blurb, assets: p.assets ?? null, fiats: p.fiats ?? null, countries: p.countries ?? null, configured: m.length === 0, missing: m }
    }),
  }
}

function provider(env: RampEnv, id: unknown): Provider {
  const p = PROVIDERS.find((x) => x.id === id)
  if (!p) throw new GuardError(400, 'Unknown provider.')
  const m = missing(env, p)
  if (m.length) throw new GuardError(503, `${p.name} is not set up yet. The Worker is missing ${m.join(', ')}.`)
  return p
}

function checkMode(p: Provider, mode: unknown): RampMode {
  if (!p.modes.includes(mode as RampMode)) throw new GuardError(400, `${p.name} does not support ${String(mode)}.`)
  return mode as RampMode
}

export interface RampQuote {
  provider: string
  mode: RampMode
  fiat: string
  asset: string
  payAmount: string
  payAsset: string
  receiveAmount: string
  receiveAsset: string
  rate: string
  fee: string
  feeAsset: string
}

// Quote for a provider whose pricing comes from its API.
export async function rampQuote(env: RampEnv, body: any): Promise<RampQuote> {
  const p = provider(env, body?.provider)
  const mode = checkMode(p, body?.mode)
  const fiat = String(body?.fiat ?? '').toUpperCase()
  const asset = String(body?.asset ?? '').toUpperCase()
  const amount = String(body?.amount ?? '')
  if (!/^\d{1,12}(\.\d{1,8})?$/.test(amount) || Number(amount) <= 0) throw new GuardError(400, 'amount must be a positive number')
  if (p.assets && !p.assets.includes(asset)) throw new GuardError(400, `${p.name} supports ${p.assets.join(', ')}.`)
  if (p.fiats && !p.fiats.includes(fiat)) throw new GuardError(400, `${p.name} supports ${p.fiats.join(', ')}.`)

  if (p.id !== 'centiiv') throw new GuardError(501, `Quotes for ${p.name} are not built yet.`)

  // Buy: amount is fiat to pay. Sell: amount is stablecoin to send.
  const buy = mode === 'buy'
  const res = await fetch(`${CENTIIV_BASE}/public/quote`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': String(env.CENTIIV_API_KEY), 'x-platform': 'wose-mobile' },
    body: JSON.stringify({ fromAsset: buy ? fiat : asset, toAsset: buy ? asset : fiat, amount: Number(amount), network: 'SOLANA' }),
  })
  const text = await res.text()
  let j: any
  try {
    j = JSON.parse(text)
  } catch {
    throw new GuardError(502, `Centiiv returned ${res.status} with an unreadable body.`)
  }
  if (!res.ok) throw new GuardError(res.status === 401 ? 502 : res.status >= 500 ? 502 : 400, `Centiiv: ${typeof j?.message === 'string' ? j.message : `request failed with ${res.status}`}`)
  for (const k of ['rate', 'estimatedReceivableAmount', 'fees', 'totalToPay']) {
    if (j?.[k] === undefined || j[k] === null) throw new GuardError(502, `Centiiv's quote is missing ${k}.`)
  }
  return {
    provider: p.id,
    mode,
    fiat,
    asset,
    payAmount: String(j.totalToPay),
    payAsset: buy ? fiat : asset,
    receiveAmount: String(j.estimatedReceivableAmount),
    receiveAsset: buy ? asset : fiat,
    rate: String(j.rate),
    fee: String(j.fees),
    feeAsset: buy ? asset : fiat,
  }
}

// Starts an order. Hosted providers return a URL for the app to open; form and cash providers return their next step.
export async function rampSession(env: RampEnv, body: any) {
  const p = provider(env, body?.provider)
  checkMode(p, body?.mode)
  throw new GuardError(501, `Starting orders with ${p.name} is not built yet.`)
}
