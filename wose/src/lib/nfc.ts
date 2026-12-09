import NfcManager, { Ndef, NfcEvents, NfcTech, TagEvent } from 'react-native-nfc-manager'

let started: Promise<boolean> | null = null

// True when the phone has NFC. Starts the NFC manager once.
export function nfcReady(): Promise<boolean> {
  started ??= NfcManager.isSupported().then(async (ok) => {
    if (ok) await NfcManager.start()
    return ok
  })
  return started
}

async function requireEnabled() {
  if (!(await nfcReady())) throw new Error('This phone has no NFC.')
  if (!(await NfcManager.isEnabled())) throw new Error('NFC is turned off. Turn it on in your phone settings.')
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

// Listens for NFC tags while a screen is open. Returns a function that stops listening.
export async function listenForLinks(onLink: (link: string) => void, onError: (message: string) => void): Promise<() => void> {
  if (!(await nfcReady())) return () => undefined
  NfcManager.setEventListener(NfcEvents.DiscoverTag, (tag: TagEvent) => {
    const link = firstLink(tag)
    if (link) onLink(link)
    else onError('That NFC tag has no link on it.')
  })
  await NfcManager.registerTagEvent().catch((e) => onError(e instanceof Error ? e.message : 'Could not start NFC.'))
  return () => {
    NfcManager.setEventListener(NfcEvents.DiscoverTag, null)
    void NfcManager.unregisterTagEvent().catch(() => undefined)
  }
}
