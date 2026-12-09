import { useLocalSearchParams, useRouter } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, EmptyState, ErrorState, GUTTER, Group, GroupFooter, NavBar, Row, Skeleton, TokenLogo } from '../../components/primitives'
import { api } from '../../lib/api'
import { compact } from '../../lib/format'
import { useAsync } from '../../lib/hooks'
import { colors, font, type } from '../../theme'

const pct = (v: number | null, digits = 2) => (v === null ? '—' : `${v.toFixed(digits)}%`)

export default function EarnDetail() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { id } = useLocalSearchParams<{ id: string }>()
  const res = useAsync(() => api.earn().then((r) => r.rows.find((x) => x.id === id) ?? null), [id])
  const r = res.data

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <NavBar top={insets.top} title={r ? r.protocol : 'Earn'} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}>
        {res.error ? (
          <ErrorState message={res.error} onRetry={() => void res.reload()} />
        ) : !r ? (
          res.loading ? <Skeleton w="90%" h={200} r={14} style={{ margin: GUTTER }} /> : <EmptyState icon="alert-circle-outline" title="Pool not found" text="This pool is no longer listed." />
        ) : (
          <>
            <View style={styles.hero}>
              <TokenLogo uri={r.imageUrl} size={56} />
              <Text style={styles.apy}>{pct(r.apy)}</Text>
              <Text style={styles.sub}>
                APY on {r.symbol}
                {r.poolMeta ? ` · ${r.poolMeta}` : ''}
              </Text>
            </View>

            <Group>
              <Row title="Base rate" value={pct(r.apyBase)} />
              <Row divider title="Reward rate" value={pct(r.apyReward)} />
              <Row divider title="30 day average" value={pct(r.apyMean30d)} />
              <Row divider title="Change over 7 days" value={r.apyChange7d === null ? '—' : `${r.apyChange7d > 0 ? '+' : ''}${r.apyChange7d.toFixed(2)} pts`} />
            </Group>
            <GroupFooter text="Reward rates come from incentive tokens and can end without notice. The base rate is what the protocol itself pays." />

            <Group style={{ marginTop: 8 }}>
              <Row title="Total value locked" value={compact(r.tvlUsd)} />
              <Row divider title="Type" value={r.kind === 'lending' ? 'Lending' : 'Liquid staking'} />
              <Row divider title="Stablecoin" value={r.stablecoin ? 'Yes' : 'No'} />
            </Group>
            <GroupFooter text={r.kind === 'lending' ? 'Your deposit is lent to borrowers. Risks include bad debt, smart contract bugs and withdrawals being limited when most funds are borrowed.' : 'Your SOL is staked by the protocol and you receive a token that grows in value. Risks include smart contract bugs and the token trading below the value of the SOL behind it.'} />

            {r.protocolUrl ? (
              <View style={{ paddingHorizontal: GUTTER, marginTop: 18 }}>
                <Button title={`Open ${r.protocol}`} icon="open-outline" onPress={() => void WebBrowser.openBrowserAsync(r.protocolUrl as string)} />
              </View>
            ) : null}
            <Text style={styles.attr}>Yields and TVL by DefiLlama · Prices and logos by CoinGecko</Text>
          </>
        )}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', paddingVertical: 22, gap: 6 },
  apy: { fontSize: 44, fontFamily: font.displayHeavy, color: colors.up, marginTop: 6 },
  sub: { ...type.subhead, color: colors.inkSoft },
  attr: { ...type.footnote, color: colors.inkFaint, textAlign: 'center', marginTop: 16 },
})
