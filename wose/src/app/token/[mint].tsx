import { useLocalSearchParams } from 'expo-router'
import { TokenDetail } from '../../components/TokenDetail'

export default function TokenScreen() {
  const { mint, tab } = useLocalSearchParams<{ mint: string; tab?: string }>()
  return <TokenDetail mint={mint} initialTab={tab} />
}
