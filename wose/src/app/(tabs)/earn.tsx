import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Linking, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { EmptyState, ErrorState, GUTTER, Group, LargeHeader, Row, RowSkeleton, Segmented, Separator, Tap, TokenLogo } from '../../components/primitives'
import { api, EarnRow } from '../../lib/api'
import { compact } from '../../lib/format'
import { useAsync } from '../../lib/hooks'
import { colors, dockSpace, font, type } from '../../theme'

type Kind = 'lending' | 'staking'

export const apyText = (v: number | null) => (v === null ? '—' : `${v.toFixed(2)}%`)

export default function Earn() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const [kind, setKind] = useState<Kind>('lending')
  const res = useAsync(() => api.earn(), [])
  const rows = (res.data?.rows ?? [])
    .filter((r) => r.kind === kind)
    .sort((a, b) => Number(b.venue !== null) - Number(a.venue !== null) || (b.apy ?? 0) - (a.apy ?? 0))

  return (
    <ScrollView
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingBottom: dockSpace(insets.bottom) }}
      refreshControl={<RefreshControl refreshing={res.refreshing} onRefresh={() => void res.refresh()} tintColor={colors.inkSoft} colors={[colors.accent]} />}
    >
      <LargeHeader top={insets.top} title="Earn" />
      <View style={{ paddingHorizontal: GUTTER, marginBottom: 14 }}>
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { key: 'lending', label: 'Lending' },
            { key: 'staking', label: 'Staking' },
          ]}
        />
      </View>
      {res.error ? (
        <ErrorState message={res.error} onRetry={() => void res.reload()} />
      ) : !res.data ? (
        [0, 1, 2, 3, 4].map((i) => <RowSkeleton key={i} first={i === 0} last={i === 4} />)
      ) : !rows.length ? (
        <EmptyState icon="trending-up-outline" title="Nothing to show" text="DefiLlama returned no pools of this kind." />
      ) : (
        <Group>
          {rows.map((r, i) => (
            <Opportunity key={r.id} row={r} first={i === 0} onPress={() => router.push({ pathname: '/earn/[id]', params: { id: r.id } })} />
          ))}
        </Group>
      )}
      <Text style={styles.foot}>
        {kind === 'lending' ? 'Supply a token to a lending market and earn interest from borrowers. ' : 'Stake SOL with a liquid staking protocol and receive a token that keeps earning. '}
        Rates change constantly and are not guaranteed.
      </Text>
      <Tap onPress={() => void Linking.openURL('https://defillama.com')}>
        <Text style={styles.attr}>Yields and TVL by DefiLlama · Prices and logos by CoinGecko</Text>
      </Tap>
    </ScrollView>
  )
}

function Opportunity({ row, first, onPress }: { row: EarnRow; first: boolean; onPress: () => void }) {
  return (
    <View>
      {!first ? <Separator inset={62} /> : null}
      <Tap onPress={onPress}>
        <View style={styles.row}>
          <TokenLogo uri={row.imageUrl} size={36} />
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={1}>
              {row.symbol}
            </Text>
            <Text style={styles.sub} numberOfLines={1}>
              {row.protocol} · TVL {compact(row.tvlUsd)}
              {row.venue === 'jupiter' || row.venue === 'kamino' ? ' · In-app' : row.venue === 'swap' ? ' · Swap in app' : ''}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.apy}>{apyText(row.apy)}</Text>
            <Text style={styles.sub}>APY</Text>
          </View>
        </View>
      </Tap>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: GUTTER, paddingVertical: 12 },
  title: { ...type.headline, color: colors.ink },
  sub: { ...type.footnote, color: colors.inkSoft },
  apy: { fontSize: 18, fontFamily: font.displayHeavy, color: colors.up },
  foot: { ...type.footnote, color: colors.inkFaint, paddingHorizontal: 20, marginTop: 12 },
  attr: { ...type.footnote, color: colors.inkSoft, textAlign: 'center', marginTop: 12, textDecorationLine: 'underline' },
})
