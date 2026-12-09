import { Ionicons } from '@expo/vector-icons'
import { Image } from 'expo-image'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { RampSheet } from '../../components/RampSheet'
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { NewsRow } from '../../components/NewsRow'
import { WalletToday } from '../../components/WalletToday'
import {
  Attribution,
  ErrorState,
  GUTTER,
  GroupHeader,
  IconName,
  IconButton,
  LargeHeader,
  RowSkeleton,
  SearchField,
  Segmented,
  Skeleton,
  Tap,
} from '../../components/primitives'
import { marketMeta, TokenRow } from '../../components/rows'
import { SectorCard } from '../../components/SectorCard'
import { api, MarketRow, Sector } from '../../lib/api'
import { useAsync } from '../../lib/hooks'
import { useProfile } from '../../lib/profile'
import { colors, dockSpace, type, W } from '../../theme'

const NEWS_ON_HOME = 10

type Movers = 'trending' | 'hot' | 'gainers' | 'losers'
const MOVERS: { key: Movers; label: string }[] = [
  { key: 'trending', label: 'Trending' },
  { key: 'hot', label: 'Hot' },
  { key: 'gainers', label: 'Gainers' },
  { key: 'losers', label: 'Losers' },
]

// Solana sectors first, then the biggest movers either way.
function featured(all: Sector[]): Sector[] {
  const sol = all.filter((s) => s.solana)
  const movers = all
    .filter((s) => !s.solana)
    .sort((a, b) => Math.abs(b.change24h as number) - Math.abs(a.change24h as number))
    .slice(0, 8)
  return [...sol, ...movers]
}

function ProfileButton() {
  const router = useRouter()
  const { profile } = useProfile()
  // Remember which photo failed, so picking a new one shows again.
  const [brokenUri, setBrokenUri] = useState<string | null>(null)
  return (
    <Tap onPress={() => router.push('/profile')} scale={0.92} accessibilityLabel="Profile">
      {profile.avatarUri && profile.avatarUri !== brokenUri ? (
        <Image source={{ uri: profile.avatarUri }} style={styles.avatar} contentFit="cover" onError={() => setBrokenUri(profile.avatarUri)} />
      ) : (
        <View style={[styles.avatar, styles.avatarEmpty]}>
          <Ionicons name="person" size={18} color={colors.inkSoft} />
        </View>
      )}
    </Tap>
  )
}

// Round action button, as in modern wallet apps.
function Action({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Tap onPress={onPress} style={styles.action} accessibilityLabel={label}>
      <View style={styles.actionIcon}>
        <Ionicons name={icon} size={22} color={colors.accent} />
      </View>
      <Text style={styles.actionText} numberOfLines={1}>
        {label}
      </Text>
    </Tap>
  )
}
function TokenList({ rows, meta, onOpen }: { rows: MarketRow[] | null; meta?: (r: MarketRow) => string; onOpen: (mint: string) => void }) {
  if (!rows) return <>{[0, 1, 2].map((i) => <RowSkeleton key={i} first={i === 0} last={i === 2} />)}</>
  if (!rows.length) return <Text style={styles.empty}>Nothing to show from CoinGecko right now.</Text>
  return (
    <>
      {rows.map((r, i) => (
        <TokenRow
          key={r.token.address}
          first={i === 0}
          last={i === rows.length - 1}
          symbol={r.token.symbol}
          name={r.token.name}
          imageUrl={r.token.imageUrl}
          priceUsd={r.priceUsd}
          change={r.change24h}
          tag={r.dex ?? undefined}
          warning={r.liquidityLevel === 'danger' ? 'Low liquidity' : undefined}
          meta={meta ? meta(r) : marketMeta(r.volume24h, r.liquidityUsd)}
          onPress={() => onOpen(r.token.address)}
        />
      ))}
    </>
  )
}

export default function Discover() {
  const [rampOpen, setRampOpen] = useState(false)
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { profile } = useProfile()
  const [movers, setMovers] = useState<Movers>('trending')
  const d = useAsync(() => api.discover(), [])
  const sectors = useAsync(() => api.sectors(), [])
  const news = useAsync(() => api.news().then((r) => r.items), [])

  const open = (mint: string) => router.push({ pathname: '/token/[mint]', params: { mint } })
  const market = (list: string) => router.navigate({ pathname: '/market', params: { section: 'crypto', list } })

  const data = d.data

  return (
    <ScrollView
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingBottom: dockSpace(insets.bottom) }}
      refreshControl={
        <RefreshControl
          refreshing={d.refreshing}
          onRefresh={() => {
            void d.refresh()
            void sectors.refresh()
            void news.refresh()
          }}
          tintColor={colors.inkSoft}
          colors={[colors.accent]}
        />
      }
    >
      <LargeHeader
        top={insets.top}
        title="Discover"
        eyebrow={profile.name ? `Hi, ${profile.name}` : null}
        right={
          <>
            <ProfileButton />
            <IconButton icon="notifications-outline" onPress={() => router.push('/alerts')} />
          </>
        }
      />
      <SearchField placeholder="Search tokens" onPress={() => router.push('/search')} />

      {/* Hero: the connected wallet's day, or a prompt to connect. */}
      <WalletToday />

      {/* Token checks, one tap each. */}
      <View style={styles.actions}>
        <Action icon="swap-vertical-outline" label="Buy / Sell" onPress={() => setRampOpen(true)} />
        <Action icon="shield-checkmark-outline" label="Check safety" onPress={() => router.push({ pathname: '/search', params: { check: '1' } })} />
        <Action icon="flash-outline" label="Blink" onPress={() => router.push('/blink')} />
        <Action icon="finger-print-outline" label="Wallet scan" onPress={() => router.push('/health')} />
      </View>

      {!d.error ? (
        <>
          <GroupHeader
            title="Movers"
            action={movers === 'trending' ? 'See all' : undefined}
            onAction={() => market('trending')}
          />
          <View style={styles.moversTabs}>
            <Segmented value={movers} onChange={setMovers} options={MOVERS} />
          </View>
          <TokenList
            rows={data ? data[movers] : null}
            meta={
              movers === 'hot'
                ? (r) => `Traded ${(r as MarketRow & { turnover: number }).turnover.toFixed(1)}× its market cap today`
                : undefined
            }
            onOpen={open}
          />
        </>
      ) : (
        <>
          <GroupHeader title="Movers" />
          <ErrorState message={d.error} onRetry={() => void d.reload()} />
        </>
      )}

      <GroupHeader title="Sectors today" action="See all" onAction={() => router.push('/sectors')} />
      {sectors.error ? (
        <Text style={styles.error}>{sectors.error}</Text>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: GUTTER, gap: 10 }}>
          {sectors.data
            ? featured(sectors.data.sectors).map((s) => (
                <SectorCard key={s.id} s={s} onPress={() => router.push({ pathname: '/sector/[id]', params: { id: s.id, name: s.name } })} />
              ))
            : [0, 1, 2].map((i) => <Skeleton key={i} w={148} h={150} r={16} />)}
        </ScrollView>
      )}

      <GroupHeader title="News" action={news.data && news.data.length > NEWS_ON_HOME ? 'See all' : undefined} onAction={() => router.push('/news')} />
      {news.error ? (
        <ErrorState message={news.error} onRetry={() => void news.reload()} />
      ) : news.data ? (
        news.data.length ? (
          news.data.slice(0, NEWS_ON_HOME).map((item, i, all) => <NewsRow key={item.url} item={item} first={i === 0} last={i === all.length - 1} />)
        ) : (
          <Text style={styles.empty}>CoinGecko has no news right now.</Text>
        )
      ) : (
        [0, 1, 2].map((i) => <RowSkeleton key={i} first={i === 0} last={i === 2} />)
      )}

      <Attribution />
      <RampSheet visible={rampOpen} onClose={() => setRampOpen(false)} />
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  avatar: { width: 36, height: 36, borderRadius: 18 },
  avatarEmpty: { backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: GUTTER, marginTop: 18 },
  action: { alignItems: 'center', gap: 7, width: 80 },
  actionIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  actionText: { ...type.caption, color: colors.ink, fontFamily: W['600'] },
  error: { ...type.footnote, color: colors.down, paddingHorizontal: GUTTER + 4, marginTop: 8 },
  moversTabs: { paddingHorizontal: GUTTER, marginBottom: 12 },
  empty: { ...type.footnote, color: colors.inkSoft, paddingHorizontal: GUTTER + 4 },
})
