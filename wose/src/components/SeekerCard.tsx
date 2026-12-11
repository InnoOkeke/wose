import { Ionicons } from '@expo/vector-icons'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useRouter } from 'expo-router'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import { api } from '../lib/api'
import { SKR_MINT } from '../lib/config'
import { amount, pct, price, usd } from '../lib/format'
import { useAsync } from '../lib/hooks'
import { Holding } from '../lib/portfolio'
import { useSeekerVerification } from '../lib/seeker'
import { colors, radius, type, W } from '../theme'
import { GUTTER, Group, GroupHeader, Row, Separator, Tap, TokenLogo } from './primitives'

// Shows the user's SKR balance with live CoinGecko pricing and server-verified Seeker Genesis Token status.
export function SeekerCard({ holdings }: { holdings: Holding[] | null }) {
  const router = useRouter()
  const { account } = useMobileWallet()
  const owner = account?.address
  const { result, busy, error, verify } = useSeekerVerification(owner)
  const skr = useAsync(() => api.tokens([SKR_MINT]).then((r) => r.tokens[0] ?? null), [])

  const held = holdings?.find((h) => h.mint === SKR_MINT) ?? null
  const info = held?.info ?? skr.data ?? null
  const bal = held?.amount ?? 0
  const unitPrice = info?.priceUsd ? Number(info.priceUsd) : null
  const val = held?.value ?? (unitPrice !== null ? bal * unitPrice : null)

  const balText = bal > 0 && val !== null ? `${amount(bal)} SKR (${usd(val)})` : `${amount(bal)} SKR`
  const marketText = unitPrice !== null ? `${price(unitPrice)} (${pct(info?.change24h ?? null)})` : skr.error ? 'Price unavailable' : null
  const skrSub = marketText ? `${balText} · ${marketText}` : balText

  const count = result?.mintAddresses.length ?? 0
  const sgtTitle = result?.verified ? 'Seeker verified' : result ? 'No Seeker Genesis Token' : 'Seeker Genesis Token'
  const sgtSub = result?.verified
    ? `${count} Seeker Genesis Token${count === 1 ? '' : 's'}`
    : result
      ? 'Not found in this wallet on mainnet'
      : 'Sign in to verify Seeker ownership'
  const sgtAction = result?.verified ? 'Re-check' : result ? 'Check again' : 'Verify'

  return (
    <>
      <GroupHeader title="Seeker" />
      <Group>
        <Tap onPress={() => router.push({ pathname: '/token/[mint]', params: { mint: SKR_MINT } })}>
          <View style={styles.row}>
            <TokenLogo uri={info?.imageUrl ?? null} size={34} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.title} numberOfLines={1}>
                {info?.symbol ?? 'SKR'}
              </Text>
              <Text style={styles.sub} numberOfLines={1}>
                {skrSub}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.silver} />
          </View>
        </Tap>

        <Row
          divider
          icon={result?.verified ? 'shield-checkmark' : 'phone-portrait-outline'}
          iconColor={result?.verified ? colors.up : colors.accent}
          iconBg={result?.verified ? colors.upSoft : colors.fill}
          title={sgtTitle}
          subtitle={sgtSub}
          onPress={busy || !owner ? undefined : () => void verify()}
          right={
            <Pressable
              disabled={busy || !owner}
              onPress={() => void verify()}
              hitSlop={8}
              style={({ pressed }) => [styles.pill, pressed && { opacity: 0.7 }]}
            >
              {busy ? (
                <ActivityIndicator size="small" color={colors.accent} />
              ) : (
                <Text style={styles.pillText}>{sgtAction}</Text>
              )}
            </Pressable>
          }
        />

        {error ? (
          <>
            <Separator inset={GUTTER} />
            <Text style={styles.error}>{error}</Text>
          </>
        ) : null}
      </Group>
    </>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: GUTTER, paddingVertical: 12 },
  title: { ...type.body, color: colors.ink, fontFamily: W['500'] },
  sub: { ...type.footnote, color: colors.inkSoft, marginTop: 1 },
  pill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.fill, minWidth: 68, alignItems: 'center' },
  pillText: { ...type.caption, color: colors.accent, fontFamily: W['600'] },
  error: { ...type.footnote, color: colors.down, paddingHorizontal: GUTTER, paddingVertical: 10 },
})
