import AsyncStorage from '@react-native-async-storage/async-storage'
import { createSolanaRpc } from '@solana/kit'
import { requestWidgetUpdate, WidgetTaskHandlerProps } from 'react-native-android-widget'
import { tokensBatched } from '../lib/api'
import { loadHoldings, summarize } from '../lib/portfolio'
import { Rpc } from '../lib/wallet'
import { formatError } from '../utils/format-error'
import { WidgetData, WoseWidget } from './WoseWidget'

export const WIDGET_WALLET_KEY = 'wose.widget.wallet.v1'
const WATCHLIST_KEY = 'wose.watchlist.v1'
const ROWS = 3

async function load(): Promise<WidgetData> {
  const [owner, rawList] = await Promise.all([AsyncStorage.getItem(WIDGET_WALLET_KEY), AsyncStorage.getItem(WATCHLIST_KEY)])
  const list: string[] = rawList ? JSON.parse(rawList) : []
  const out: WidgetData = { wallet: null, walletError: null, rows: [], rowsError: null, updatedAt: Date.now() }
  const rpcUrl = process.env.EXPO_PUBLIC_SOLANA_RPC_URL
  await Promise.all([
    owner && rpcUrl
      ? loadHoldings(createSolanaRpc(rpcUrl) as unknown as Rpc, owner)
          .then((h) => {
            const s = summarize(h)
            out.wallet = { total: s.total, change: s.change }
          })
          .catch((e) => (out.walletError = formatError(e)))
      : Promise.resolve(),
    list.length
      ? tokensBatched(list.slice(0, ROWS))
          .then((m) => {
            out.rows = list
              .slice(0, ROWS)
              .map((mint) => m.get(mint))
              .filter((t) => !!t)
              .map((t) => ({ mint: t!.address, symbol: t!.symbol, priceUsd: t!.priceUsd ? Number(t!.priceUsd) : null, change24h: t!.change24h }))
          })
          .catch((e) => (out.rowsError = formatError(e)))
      : Promise.resolve(),
  ])
  return out
}

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  if (props.widgetAction === 'WIDGET_DELETED' || props.widgetAction === 'WIDGET_CLICK') return
  props.renderWidget(<WoseWidget data={await load()} />)
}

// Refresh the widget from inside the app (after connecting a wallet or changing the watchlist).
export function updateWidget() {
  void requestWidgetUpdate({ widgetName: 'Wose', renderWidget: async () => <WoseWidget data={await load()} /> }).catch(() => undefined)
}
