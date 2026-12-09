import * as WebBrowser from 'expo-web-browser'
import { Image } from 'expo-image'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import * as Haptics from 'expo-haptics'
import { NewsItem } from '../lib/api'
import { age } from '../lib/format'
import { colors, type } from '../theme'
import { GUTTER, groupItem, Separator } from './primitives'

// One CoinGecko news item. Opens the source article in the in-app browser.
export function NewsRow({ item, first, last }: { item: NewsItem; first: boolean; last: boolean }) {
  const [broken, setBroken] = useState(false)
  const meta = [item.source, item.postedAt ? `${age(item.postedAt)} ago` : null].filter(Boolean).join(' · ')
  return (
    <View style={groupItem(first, last)}>
      {!first ? <Separator /> : null}
      <Pressable
        onPress={() => {
          void Haptics.selectionAsync()
          void WebBrowser.openBrowserAsync(item.url)
        }}
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.fill }]}
        accessibilityRole="link"
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title} numberOfLines={3}>
            {item.title}
          </Text>
          {meta ? <Text style={styles.meta}>{meta}</Text> : null}
        </View>
        {item.imageUrl && !broken ? (
          <Image source={{ uri: item.imageUrl }} style={styles.thumb} contentFit="cover" transition={150} onError={() => setBroken(true)} />
        ) : null}
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: GUTTER, paddingVertical: 12 },
  title: { ...type.subhead, color: colors.ink },
  meta: { ...type.caption, color: colors.inkSoft, marginTop: 4 },
  thumb: { width: 64, height: 64, borderRadius: 10, backgroundColor: colors.fill },
})
