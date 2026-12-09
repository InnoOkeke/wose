import { Image } from 'expo-image'
import { StyleSheet, Text, View } from 'react-native'
import type { Sector } from '../lib/api'
import { compact } from '../lib/format'
import { colors, radius, type } from '../theme'
import { ChangeBadge, Tap } from './primitives'

// Overlapping logos of the sector's top three coins, from CoinGecko.
export function TopLogos({ images, size = 22 }: { images: string[]; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', height: size }}>
      {images.slice(0, 3).map((u, i) => (
        <Image
          key={u}
          source={{ uri: u }}
          style={{ width: size, height: size, borderRadius: size / 2, marginLeft: i ? -size * 0.3 : 0, borderWidth: 2, borderColor: colors.surface }}
          contentFit="cover"
        />
      ))}
    </View>
  )
}

export function SectorCard({ s, onPress }: { s: Sector; onPress: () => void }) {
  return (
    <Tap onPress={onPress} style={styles.card}>
      <TopLogos images={s.topImages} />
      <Text style={styles.name} numberOfLines={2}>
        {s.name}
      </Text>
      <Text style={styles.cap}>{compact(s.marketCapUsd)}</Text>
      <View style={{ alignSelf: 'flex-start' }}>
        <ChangeBadge value={s.change24h} width={0} />
      </View>
    </Tap>
  )
}

const styles = StyleSheet.create({
  card: { width: 148, backgroundColor: colors.surface, borderRadius: radius.lg, padding: 14, gap: 8 },
  name: { ...type.headline, color: colors.ink, minHeight: 42 },
  cap: { ...type.footnote, color: colors.inkSoft },
})
