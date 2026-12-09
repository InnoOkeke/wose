import { Ionicons } from '@expo/vector-icons'
import { useMemo, useState } from 'react'
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { api } from '../lib/api'
import { setCurrency } from '../lib/currency'
import { useAsync } from '../lib/hooks'
import { colors, radius, type } from '../theme'
import { ErrorState, GUTTER, groupItem, SearchField, Separator, Skeleton } from './primitives'

function displayName(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'currency' }).of(code.toUpperCase()) ?? code.toUpperCase()
  } catch {
    return code.toUpperCase()
  }
}

export function CurrencyPicker({ visible, current, onClose }: { visible: boolean; current: string | null; onClose: () => void }) {
  const insets = useSafeAreaInsets()
  const [q, setQ] = useState('')
  const res = useAsync(() => api.fiatCurrencies().then((r) => r.currencies), [], visible)
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return (res.data ?? []).filter((c) => !needle || c.includes(needle) || displayName(c).toLowerCase().includes(needle))
  }, [res.data, q])

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 8 }}>
        <View style={styles.header}>
          <Text style={styles.title}>Your currency</Text>
          <Pressable onPress={onClose} hitSlop={12} style={styles.close}>
            <Ionicons name="close" size={18} color={colors.inkSoft} />
          </Pressable>
        </View>
        <SearchField placeholder="Naira, euro, NGN" value={q} onChangeText={setQ} />
        {res.error ? (
          <ErrorState message={res.error} onRetry={() => void res.reload()} />
        ) : !res.data ? (
          <View style={{ padding: GUTTER, gap: 10 }}>
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} w="100%" h={44} r={10} />
            ))}
          </View>
        ) : (
          <FlatList
            data={list}
            keyExtractor={(c) => c}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingTop: 12, paddingBottom: insets.bottom + 24 }}
            renderItem={({ item, index }) => (
              <View style={groupItem(index === 0, index === list.length - 1)}>
                {index > 0 ? <Separator /> : null}
                <Pressable
                  onPress={() => {
                    void setCurrency(item)
                    onClose()
                  }}
                  style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.fill }]}
                >
                  <Text style={styles.code}>{item.toUpperCase()}</Text>
                  <Text style={styles.name} numberOfLines={1}>
                    {displayName(item)}
                  </Text>
                  {item === current ? <Ionicons name="checkmark" size={18} color={colors.accent} /> : null}
                </Pressable>
              </View>
            )}
          />
        )}
        <Text style={styles.note}>Currencies CoinGecko prices USDC in.</Text>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: GUTTER, marginBottom: 12 },
  title: { ...type.title2, color: colors.ink },
  close: { width: 30, height: 30, borderRadius: radius.pill, backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: GUTTER, paddingVertical: 13 },
  code: { ...type.headline, color: colors.ink, width: 52 },
  name: { ...type.body, color: colors.inkSoft, flex: 1 },
  note: { ...type.footnote, color: colors.inkFaint, textAlign: 'center', paddingBottom: 12 },
})
