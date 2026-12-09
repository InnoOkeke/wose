'use no memo'
import { FlexWidget, TextWidget } from 'react-native-android-widget'
import { pct, price } from '../lib/format'
import { colors } from '../theme'

export interface WidgetRow {
  mint: string
  symbol: string
  priceUsd: number | null
  change24h: number | null
}

export interface WidgetData {
  wallet: { total: number; change: number | null } | null
  walletError: string | null
  rows: WidgetRow[]
  rowsError: string | null
  updatedAt: number
}

const changeColor = (v: number | null) => (v === null ? colors.inkSoft : v >= 0 ? colors.up : colors.down)
const hex = (c: string) => c as `#${string}`

// Home-screen widget: wallet value and today's change, then the first watchlist tokens with live prices.
export function WoseWidget({ data }: { data: WidgetData }) {
  const time = new Date(data.updatedAt)
  const hh = `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      style={{ height: 'match_parent', width: 'match_parent', backgroundColor: hex(colors.surface), borderRadius: 22, padding: 14, flexDirection: 'column' }}
    >
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent' }}>
        <TextWidget text="Wose" style={{ fontSize: 15, fontWeight: '800', color: hex(colors.ink) }} />
        <FlexWidget style={{ flex: 1 }} />
        <TextWidget text={`CoinGecko · ${hh}`} style={{ fontSize: 11, color: hex(colors.inkFaint) }} />
      </FlexWidget>

      {data.wallet ? (
        <FlexWidget style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: 8 }}>
          <TextWidget text={price(data.wallet.total)} style={{ fontSize: 26, fontWeight: '800', color: hex(colors.ink) }} />
          {data.wallet.change !== null ? (
            <TextWidget text={`  ${pct(data.wallet.change)} today`} style={{ fontSize: 13, fontWeight: '600', color: hex(changeColor(data.wallet.change)) }} />
          ) : null}
        </FlexWidget>
      ) : (
        <TextWidget text={data.walletError ?? 'Connect a wallet in Wose to see its value'} style={{ fontSize: 13, color: hex(colors.inkSoft), marginTop: 8 }} />
      )}

      <FlexWidget style={{ height: 1, width: 'match_parent', backgroundColor: hex(colors.separator), marginTop: 10, marginBottom: 6 }} />

      {data.rowsError ? (
        <TextWidget text={data.rowsError} style={{ fontSize: 12, color: hex(colors.down) }} />
      ) : data.rows.length ? (
        data.rows.map((r) => (
          <FlexWidget
            key={r.mint}
            clickAction="OPEN_URI"
            clickActionData={{ uri: `wose://token/${r.mint}` }}
            style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent', paddingVertical: 4 }}
          >
            <TextWidget text={r.symbol} style={{ fontSize: 14, fontWeight: '700', color: hex(colors.ink) }} />
            <FlexWidget style={{ flex: 1 }} />
            <TextWidget text={price(r.priceUsd)} style={{ fontSize: 14, color: hex(colors.ink) }} />
            <TextWidget text={`  ${pct(r.change24h)}`} style={{ fontSize: 13, fontWeight: '600', color: hex(changeColor(r.change24h)) }} />
          </FlexWidget>
        ))
      ) : (
        <TextWidget text="Star tokens in Wose to follow them here" style={{ fontSize: 12, color: hex(colors.inkSoft) }} />
      )}
    </FlexWidget>
  )
}

