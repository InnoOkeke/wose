import { Ionicons } from '@expo/vector-icons'
import { useMemo, useState } from 'react'
import { FlatList, Modal, SectionList, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { api } from '../lib/api'
import { shortAddress } from '../lib/format'
import { useAsync, useDebounced } from '../lib/hooks'
import { useHoldings } from '../lib/portfolio'
import { colors, font, radius, type } from '../theme'
import { Attribution, EmptyState, ErrorState, GUTTER, groupItem, SearchField, Separator, Skeleton, TokenLogo } from './primitives'

export interface PickedToken {
  mint: string
  symbol: string
  name: string | null
  imageUrl: string | null
}

interface Item extends PickedToken {
  sub: string | null
}

// Pick any Solana token: search CoinGecko's pools, or choose from what the wallet holds.
export function TokenPicker({ visible, onClose, onPick, title = 'Choose a token' }: { visible: boolean; onClose: () => void; onPick: (t: PickedToken) => void; title?: string }) {
  const insets = useSafeAreaInsets()
  const [q, setQ] = useState('')
  const term = useDebounced(q.trim(), 350)
  const holdings = useHoldings()
  const found = useAsync(() => api.search(term), [term], visible && term.length >= 2)
  const lists = useAsync(() => api.picker(), [], visible)

  const searchItems: Item[] = useMemo(() => {
    const seen = new Set<string>()
    const out: Item[] = []
    for (const r of found.data?.rows ?? []) {
      if (seen.has(r.token.address)) continue
      seen.add(r.token.address)
      out.push({ mint: r.token.address, symbol: r.token.symbol, name: r.token.name, imageUrl: r.token.imageUrl, sub: shortAddress(r.token.address) })
    }
    return out
  }, [found.data])

  // Browsing: the wallet's tokens, then CoinGecko lists. A token appears once, in the first list that has it.
  const sections = useMemo(() => {
    const seen = new Set<string>()
    const out: { title: string; data: Item[] }[] = []
    const add = (title: string, list: Item[]) => {
      const data = list.filter((i) => !seen.has(i.mint))
      data.forEach((i) => seen.add(i.mint))
      if (data.length) out.push({ title, data })
    }
    add(
      'Your wallet',
      (holdings.data ?? []).filter((h) => h.info).map((h) => ({ mint: h.mint, symbol: h.info!.symbol, name: h.info!.name, imageUrl: h.info!.imageUrl, sub: null })),
    )
    for (const s of lists.data?.sections ?? []) add(s.title, s.tokens.map((t) => ({ mint: t.mint, symbol: t.symbol, name: t.name, imageUrl: t.imageUrl, sub: null })))
    return out
  }, [holdings.data, lists.data])

  const searching = term.length >= 2
  const loading = searching ? found.loading : lists.loading
  const error = searching ? found.error : lists.error
  const empty = searching ? !searchItems.length : !sections.length

  const pick = (item: Item) => {
    onPick({ mint: item.mint, symbol: item.symbol, name: item.name, imageUrl: item.imageUrl })
    onClose()
  }
  const renderRow = (item: Item, index: number, count: number) => (
    <View style={groupItem(index === 0, index === count - 1)}>
      {index > 0 ? <Separator inset={60} /> : null}
      <Pressable onPress={() => pick(item)} style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.fill }]}>
        <TokenLogo uri={item.imageUrl} size={34} />
        <View style={{ flex: 1 }}>
          <Text style={styles.symbol} numberOfLines={1}>
            {item.symbol}
          </Text>
          <Text style={styles.name} numberOfLines={1}>
            {[item.name, item.sub].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </Pressable>
    </View>
  )
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 8 }}>
        <View style={styles.header}>
          <Text style={styles.title}>{title}</Text>
          <Pressable onPress={onClose} hitSlop={12} style={styles.close}>
            <Ionicons name="close" size={18} color={colors.inkSoft} />
          </Pressable>
        </View>
        <SearchField placeholder="Search any token or paste an address" value={q} onChangeText={setQ} />
        {error ? (
          <ErrorState message={error} onRetry={() => void (searching ? found.reload() : lists.reload())} />
        ) : loading && empty ? (
          <View style={{ padding: GUTTER, gap: 10 }}>
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} w="100%" h={48} r={10} />
            ))}
          </View>
        ) : empty ? (
          <EmptyState icon="search-outline" title="No tokens found" text="CoinGecko has no Solana pool matching this search." />
        ) : searching ? (
          <FlatList
            data={searchItems}
            keyExtractor={(t) => t.mint}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingTop: 12, paddingBottom: insets.bottom + 24 }}
            renderItem={({ item, index }) => renderRow(item, index, searchItems.length)}
          />
        ) : (
          <SectionList
            sections={sections}
            keyExtractor={(t) => t.mint}
            keyboardShouldPersistTaps="handled"
            stickySectionHeadersEnabled={false}
            contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
            renderSectionHeader={({ section }) => <Text style={styles.section}>{section.title}</Text>}
            renderItem={({ item, index, section }) => renderRow(item, index, section.data.length)}
          />
        )}
        <Attribution compact />      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: GUTTER, marginBottom: 12 },
  title: { ...type.title2, color: colors.ink },
  close: { width: 30, height: 30, borderRadius: radius.pill, backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: GUTTER, paddingVertical: 11 },
  symbol: { ...type.headline, color: colors.ink },
  name: { ...type.footnote, color: colors.inkSoft },
  section: { ...type.footnote, fontFamily: font.semibold, color: colors.inkSoft, textTransform: 'uppercase', paddingHorizontal: GUTTER, paddingTop: 18, paddingBottom: 8 },
  attr: { ...type.footnote, color: colors.inkFaint, textAlign: 'center', paddingBottom: 12 },
})
