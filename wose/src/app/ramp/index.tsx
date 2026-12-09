import { Ionicons } from '@expo/vector-icons'
import { useLocalSearchParams, useRouter } from 'expo-router'
import * as Location from 'expo-location'
import { useEffect, useMemo, useState } from 'react'
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { EmptyState, ErrorState, GUTTER, Group, GroupFooter, GroupHeader, groupItem, IconName, NavBar, Row, RowSkeleton, SearchField, Separator } from '../../components/primitives'
import { api, RampMethod, RampMode, RampProvider } from '../../lib/api'
import { COUNTRIES, COUNTRY_CODES, countryName } from '../../lib/countries'
import { useAsync } from '../../lib/hooks'
import { colors, font, radius, type } from '../../theme'

const TOKENS = ['USDC', 'USDT', 'SOL'] as const
const METHOD: Record<RampMethod, { label: string; icon: IconName; text: string }> = {
  mobile: { label: 'Mobile money', icon: 'phone-portrait-outline', text: 'M-Pesa, MTN MoMo and other wallets' },
  bank: { label: 'Bank transfer', icon: 'business-outline', text: 'From or to your bank account' },
  card: { label: 'Card', icon: 'card-outline', text: 'Debit or credit card' },
  ach: { label: 'ACH', icon: 'swap-horizontal-outline', text: 'US or Canadian bank account' },
  cash: { label: 'Cash', icon: 'cash-outline', text: 'At a MoneyGram location' },
}
const ORDER: Record<RampMode, RampMethod[]> = { buy: ['mobile', 'bank', 'card', 'cash'], sell: ['ach', 'bank', 'mobile', 'cash'] }

// Buy or sell: token and country, then method, then the providers that offer it.
export default function Ramp() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const params = useLocalSearchParams<{ mode?: string }>()
  const mode: RampMode = params.mode === 'sell' ? 'sell' : 'buy'
  const res = useAsync(() => api.rampProviders(), [])
  const [token, setToken] = useState<string | null>(null)
  const [country, setCountry] = useState<string | null>(null)
  const [method, setMethod] = useState<RampMethod | null>(null)
  const [picker, setPicker] = useState(false)
  const [located, setLocated] = useState<'idle' | 'finding' | 'found' | string>('idle')

  // Fill in the country from the phone's location, if the user allows it. They can still change it.
  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync()
        if (!perm.granted) return
        setLocated('finding')
        const pos = (await Location.getLastKnownPositionAsync()) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Lowest }))
        const [place] = await Location.reverseGeocodeAsync(pos.coords)
        const code = place?.isoCountryCode?.toUpperCase()
        if (!live) return
        if (code && code in COUNTRIES) {
          setCountry((c) => c ?? code)
          setLocated('found')
        } else setLocated('Could not tell your country from your location.')
      } catch (e) {
        if (live) setLocated(e instanceof Error ? e.message : 'Location is unavailable.')
      }
    })()
    return () => {
      live = false
    }
  }, [])

  // A provider fits when it supports this direction, token and country. Unknown coverage counts as a fit.
  const fits = (p: RampProvider) =>
    p.modes.includes(mode) && (!p.assets || (!!token && p.assets.includes(token))) && (!p.countries || (!!country && country in p.countries))
  const methods = useMemo(() => {
    if (!res.data || !token || !country) return []
    return ORDER[mode].filter(
      (m) => (m !== 'ach' || res.data!.achCountries.includes(country)) && res.data!.providers.some((p) => fits(p) && p.methods[mode].includes(m)),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [res.data, token, country, mode])
  const providers = res.data && method ? res.data.providers.filter((p) => fits(p) && p.methods[mode].includes(method)) : []

  const verb = mode === 'buy' ? 'Buy' : 'Sell'
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <NavBar top={insets.top} title={verb} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}>
        {res.error ? <ErrorState message={res.error} onRetry={() => void res.reload()} /> : null}

        <GroupHeader title={mode === 'buy' ? 'Token to buy' : 'Token to sell'} />
        <View style={styles.chips}>
          {TOKENS.map((t) => (
            <Pressable key={t} onPress={() => { setToken(t); setMethod(null) }} style={[styles.chip, token === t && styles.chipOn]}>
              <Text style={[styles.chipText, token === t && { color: colors.onAccent }]}>{t}</Text>
            </Pressable>
          ))}
        </View>

        <GroupHeader title="Country" />
        <Group>
          <Row icon="location-outline" title={country ? countryName(country) : located === 'finding' ? 'Finding your country…' : 'Choose your country'} chevron onPress={() => setPicker(true)} />
        </Group>
        {located === 'found' && country ? <GroupFooter text="From your location. Tap to change." /> : located !== 'idle' && located !== 'finding' && located !== 'found' ? <GroupFooter text={located} /> : null}

        {token && country ? (
          <>
            <GroupHeader title={mode === 'buy' ? 'Payment method' : 'Payout method'} />
            {!res.data ? (
              [0, 1, 2].map((i) => <RowSkeleton key={i} first={i === 0} last={i === 2} />)
            ) : methods.length ? (
              <Group>
                {methods.map((m, i) => (
                  <Row
                    key={m}
                    divider={i > 0}
                    icon={METHOD[m].icon}
                    title={METHOD[m].label}
                    subtitle={METHOD[m].text}
                    right={method === m ? <Ionicons name="checkmark-circle" size={22} color={colors.accent} /> : undefined}
                    onPress={() => setMethod(m)}
                  />
                ))}
              </Group>
            ) : (
              <EmptyState icon="globe-outline" title="Nothing available" text={`No provider offers ${token} ${mode === 'buy' ? 'purchases' : 'sales'} in ${countryName(country)} yet.`} />
            )}
          </>
        ) : null}

        {method ? (
          <>
            <GroupHeader title="Provider" />
            <Group>
              {providers.map((p, i) => (
                <Row
                  key={p.id}
                  divider={i > 0}
                  title={p.name}
                  subtitle={p.blurb}
                  value={p.configured ? null : 'Not set up'}
                  valueColor={colors.warn}
                  chevron
                  onPress={() =>
                    router.push({
                      pathname: '/ramp/[provider]',
                      params: { provider: p.id, mode, asset: token as string, country: country as string, method, fiat: p.countries?.[country as string] ?? '' },
                    })
                  }
                />
              ))}
            </Group>
            <GroupFooter text="Each provider completes the order and may ask you to verify your identity. Wose never holds your money or your keys." />
          </>
        ) : null}
      </ScrollView>
      <CountryPicker visible={picker} onClose={() => setPicker(false)} onPick={(c) => { setCountry(c); setMethod(null) }} />
    </View>
  )
}

function CountryPicker({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (code: string) => void }) {
  const insets = useSafeAreaInsets()
  const [q, setQ] = useState('')
  const all = useMemo(() => COUNTRY_CODES.map((c) => ({ code: c, name: countryName(c) })).sort((a, b) => a.name.localeCompare(b.name)), [])
  const list = all.filter((c) => !q.trim() || c.name.toLowerCase().includes(q.trim().toLowerCase()) || c.code.toLowerCase() === q.trim().toLowerCase())
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 8 }}>
        <View style={styles.header}>
          <Text style={styles.title}>Your country</Text>
          <Pressable onPress={onClose} hitSlop={12} style={styles.close}>
            <Ionicons name="close" size={18} color={colors.inkSoft} />
          </Pressable>
        </View>
        <SearchField placeholder="Search countries" value={q} onChangeText={setQ} />
        <FlatList
          data={list}
          keyExtractor={(c) => c.code}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingTop: 12, paddingBottom: insets.bottom + 24 }}
          renderItem={({ item, index }) => (
            <View style={groupItem(index === 0, index === list.length - 1)}>
              {index > 0 ? <Separator /> : null}
              <Pressable
                onPress={() => {
                  onPick(item.code)
                  onClose()
                }}
                style={({ pressed }) => [styles.countryRow, pressed && { backgroundColor: colors.fill }]}
              >
                <Text style={styles.countryName}>{item.name}</Text>
                <Text style={styles.countryCode}>{item.code}</Text>
              </Pressable>
            </View>
          )}
        />
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', gap: 8, paddingHorizontal: GUTTER },
  chip: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: radius.lg, backgroundColor: colors.surface },
  chipOn: { backgroundColor: colors.accent },
  chipText: { ...type.headline, fontFamily: font.bold, color: colors.ink },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: GUTTER, marginBottom: 12 },
  title: { ...type.title2, color: colors.ink },
  close: { width: 30, height: 30, borderRadius: radius.pill, backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center' },
  countryRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: GUTTER, paddingVertical: 13 },
  countryName: { ...type.body, color: colors.ink, flex: 1 },
  countryCode: { ...type.footnote, color: colors.inkFaint },
})
