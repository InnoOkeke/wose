import { Ionicons } from '@expo/vector-icons'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { Image } from 'expo-image'
import * as ImagePicker from 'expo-image-picker'
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, GUTTER, Group, GroupFooter, GroupHeader, NavBar, Row, Segmented, Tap } from '../components/primitives'
import { saveProfile, useProfile } from '../lib/profile'
import { useSeekerVerification, useSkrDomain } from '../lib/seeker'
import { colors, setThemePref, themePref, type, font, W } from '../theme'
import { formatError } from '../utils/format-error'

export default function ProfileScreen() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { account } = useMobileWallet()
  const { profile, ready } = useProfile()
  const { result: sgt, busy: sgtBusy, error: sgtError, verify: verifySgt } = useSeekerVerification(account?.address)
  const skrDomain = useSkrDomain(account?.address)
  const [name, setName] = useState('')
  const [avatarUri, setAvatarUri] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!ready) return
    setName(profile.name ?? '')
    setAvatarUri(profile.avatarUri)
  }, [ready, profile])

  async function pick() {
    setError(null)
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 })
      if (!res.canceled && res.assets[0]) setAvatarUri(res.assets[0].uri)
    } catch (e) {
      setError(formatError(e))
    }
  }

  async function save() {
    setSaving(true)
    setError(null)
    try {
      await saveProfile({ name, avatarUri })
      router.back()
    } catch (e) {
      setError(formatError(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <NavBar top={insets.top} title="Profile" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <View style={styles.center}>
          <Tap onPress={() => void pick()} scale={0.95}>
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={styles.avatar} contentFit="cover" />
            ) : (
              <View style={[styles.avatar, styles.avatarEmpty]}>
                <Ionicons name="person" size={44} color={colors.silver} />
              </View>
            )}
          </Tap>
          <Tap onPress={() => void pick()} style={{ marginTop: 12 }}>
            <Text style={styles.link}>{avatarUri ? 'Change photo' : 'Add photo'}</Text>
          </Tap>
        </View>

        <GroupHeader title="Name" />
        <Group>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="What should Wose call you?"
            placeholderTextColor={colors.inkFaint}
            style={styles.input}
            maxLength={40}
            autoCorrect={false}
          />
        </Group>
        <GroupFooter text="Your name and photo stay on this device. Wose shows them only after you add them here." />

        {avatarUri ? (
          <Group style={{ marginTop: 24 }}>
            <Row icon="trash-outline" iconColor={colors.down} iconBg={colors.downSoft} title="Remove photo" onPress={() => setAvatarUri(null)} />
          </Group>
        ) : null}

        <GroupHeader title="Appearance" />
        <Segmented
          style={{ marginHorizontal: GUTTER }}
          value={themePref}
          onChange={(v) => void setThemePref(v)}
          options={[
            { key: 'system', label: 'System' },
            { key: 'light', label: 'Light' },
            { key: 'dark', label: 'Dark' },
          ]}
        />
        <GroupFooter text="System follows your phone's setting. Changing this reloads Wose." />

        <GroupHeader title="Seeker" />
        {account ? (
          <>
            <Group>
              {skrDomain ? <Row title=".skr domain" value={skrDomain} /> : null}
              <Row
                divider={!!skrDomain}
                icon={sgt?.verified ? 'shield-checkmark' : 'phone-portrait-outline'}
                iconColor={sgt?.verified ? colors.up : colors.accent}
                iconBg={sgt?.verified ? colors.upSoft : colors.fill}
                title={sgt?.verified ? 'Seeker verified' : sgt ? 'No Seeker Genesis Token' : 'Seeker Genesis Token'}
                subtitle={
                  sgt?.verified
                    ? `${sgt.mintAddresses.length} Seeker Genesis Token${sgt.mintAddresses.length === 1 ? '' : 's'}`
                    : sgt
                      ? 'Not found in this wallet on mainnet'
                      : 'Sign in with your wallet to verify Seeker ownership'
                }
              />
            </Group>
            {sgtError ? <Text style={styles.error}>{sgtError}</Text> : null}
            <View style={{ paddingHorizontal: GUTTER, marginTop: 12 }}>
              <Button
                title={sgt?.verified ? 'Re-check Seeker' : sgt ? 'Check again' : 'Verify Seeker'}
                kind="tinted"
                busy={sgtBusy}
                onPress={() => void verifySgt()}
              />
            </View>
          </>
        ) : (
          <GroupFooter text="Connect a wallet on the Wallet tab to verify your Seeker Genesis Token or .skr domain." />
        )}

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={{ paddingHorizontal: GUTTER, marginTop: 28 }}>
          <Button title="Save" busy={saving} onPress={() => void save()} />
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', paddingTop: 16 },
  avatar: { width: 108, height: 108, borderRadius: 54 },
  avatarEmpty: { backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center' },
  link: { ...type.body, color: colors.accent, fontFamily: W['600'] },
  input: { ...type.body, color: colors.ink, paddingHorizontal: GUTTER, height: 50 },
  error: { ...type.footnote, color: colors.down, paddingHorizontal: GUTTER + 4, marginTop: 14 },
})
