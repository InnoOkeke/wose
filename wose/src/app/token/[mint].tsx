import { useLocalSearchParams } from 'expo-router'
import { TokenDetail } from '../../components/TokenDetail'

export default function TokenScreen() {
  const { mint, tab, action } = useLocalSearchParams<{ mint: string; tab?: string; action?: string }>()
  return <TokenDetail mint={mint} initialTab={tab} initialAction={action === 'buy' || action === 'sell' ? action : undefined} />
}
