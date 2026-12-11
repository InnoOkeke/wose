import { DeviceEventEmitter, NativeModules, Platform } from 'react-native'
import NfcManager, { Ndef, NfcAdapter, NfcEvents, NfcTech, TagEvent } from 'react-native-nfc-manager'

export type NfcState = 'unsupported' | 'disabled' | 'ready'

type HceNativeModule = {
  isSupported: () => Promise<boolean>
  isEnabled: () => Promise<boolean>
  startSharing: (url: string) => Promise<boolean>
  stopSharing: () => Promise<boolean>
}

const HceNative: HceNativeModule | null =
  Platform.OS === 'android' ? ((NativeModules.WoseNfcHce as HceNativeModule | undefined) ?? null) : null

let started: Promise<boolean> | null = null

// True when the phone has NFC. Starts the NFC manager once.
export function nfcReady(): Promise<boolean> {
  started ??= NfcManager.isSupported().then(async (ok) => {
    if (ok) await NfcManager.start()
    return ok
  })
  return started
}

export async function nfcStatus(): Promise<NfcState> {
  if (!(await nfcReady())) return 'unsupported'
  if (!(await NfcManager.isEnabled())) return 'disabled'
  return 'ready'
}

export async function openNfcSettings(): Promise<void> {
  await NfcManager.goToNfcSetting().catch(() => undefined)
}

async function requireEnabled() {
  const status = await nfcStatus()
  if (status === 'unsupported') throw new Error('This phone has no NFC.')
  if (status === 'disabled') throw new Error('NFC is turned off. Turn it on in your phone settings.')
}

// Writes a link (a Solana Pay request) to an NFC tag or sticker held to the phone.
export async function writeLinkToTag(url: string) {
  await requireEnabled()
  try {
    await NfcManager.requestTechnology(NfcTech.Ndef, { alertMessage: 'Hold an NFC tag to the back of your phone' })
    const bytes = Ndef.encodeMessage([Ndef.uriRecord(url)])
    if (!bytes) throw new Error('Could not encode the payment request for NFC.')
    await NfcManager.ndefHandler.writeNdefMessage(bytes)
  } finally {
    await NfcManager.cancelTechnologyRequest().catch(() => undefined)
  }
}

function firstLink(tag: TagEvent): string | null {
  for (const r of tag.ndefMessage ?? []) {
    const payload = new Uint8Array(r.payload as number[])
    try {
      if (Ndef.isType(r, Ndef.TNF_WELL_KNOWN, Ndef.RTD_URI)) return Ndef.uri.decodePayload(payload)
      if (Ndef.isType(r, Ndef.TNF_WELL_KNOWN, Ndef.RTD_TEXT)) return Ndef.text.decodePayload(payload)
    } catch {
      // Not a readable record; try the next one.
    }
  }
  return null
}

// Listens for NFC tags (including another phone running Wose HCE) while a screen is open.
export async function listenForLinks(onLink: (link: string) => void, onError: (message: string) => void): Promise<() => void> {
  if ((await nfcStatus()) !== 'ready') return () => undefined
  NfcManager.setEventListener(NfcEvents.DiscoverTag, (tag: TagEvent) => {
    const link = firstLink(tag)
    if (link) onLink(link)
    else onError('That NFC tag has no link on it.')
  })
  await NfcManager.registerTagEvent({
    isReaderModeEnabled: true,
    readerModeFlags: NfcAdapter.FLAG_READER_NFC_A | NfcAdapter.FLAG_READER_NFC_B,
    readerModeDelay: 100,
  }).catch((e) => onError(e instanceof Error ? e.message : 'Could not start NFC.'))
  return () => {
    NfcManager.setEventListener(NfcEvents.DiscoverTag, null)
    void NfcManager.unregisterTagEvent().catch(() => undefined)
  }
}

export async function isHceSupported(): Promise<boolean> {
  if (!HceNative) return false
  return HceNative.isSupported().catch(() => false)
}

export async function startHceShare(url: string): Promise<boolean> {
  if (!HceNative) return false
  return HceNative.startSharing(url).catch(() => false)
}

export async function stopHceShare(): Promise<void> {
  if (!HceNative) return
  await HceNative.stopSharing().catch(() => undefined)
}

export function onHceRead(cb: () => void): () => void {
  if (!HceNative) return () => undefined
  const sub = DeviceEventEmitter.addListener('WoseHceRead', cb)
  return () => sub.remove()
}
