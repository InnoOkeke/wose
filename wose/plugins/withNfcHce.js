// Expo config plugin: adds Android Host Card Emulation (HCE) so two phones with Wose open
// can transfer a Solana Pay or Blink payment link by tapping together (NFC Forum Type 4 NDEF tag).
const fs = require('fs')
const path = require('path')
const {
  AndroidConfig,
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
  withStringsXml,
} = require('@expo/config-plugins')

const APDU_XML = `<host-apdu-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:description="@string/wose_hce_service_desc"
    android:requireDeviceUnlock="true">
    <aid-group android:description="@string/wose_hce_aid_desc"
        android:category="other">
        <aid-filter android:name="D2760000850101" />
    </aid-group>
</host-apdu-service>
`

const HCE_SERVICE_KT = `package app.wose.mobile.nfc

import android.nfc.cardemulation.HostApduService
import android.os.Bundle

// Holds the active NDEF payment request served by Android HCE while Receive is open.
object WoseHceStore {
  @Volatile
  var ndefFile: ByteArray? = null

  @Volatile
  var onReadListener: (() -> Unit)? = null
}

// Emulates an NFC Forum Type 4 NDEF Tag (AID D2760000850101) so another Android phone
// scanning NFC reads the current Solana Pay or Blink URI directly.
class WoseNfcHceService : HostApduService() {
  private var selectedFile = FILE_NONE
  private var readNotified = false

  override fun processCommandApdu(commandApdu: ByteArray, extras: Bundle?): ByteArray {
    if (matchesSelectAid(commandApdu)) {
      if (WoseHceStore.ndefFile != null) {
        selectedFile = FILE_NONE
        readNotified = false
        return SW_OK
      }
      return SW_NOT_FOUND
    }

    if (matchesSelectFile(commandApdu, FILE_CC_ID)) {
      if (WoseHceStore.ndefFile != null) {
        selectedFile = FILE_CC
        return SW_OK
      }
      return SW_NOT_FOUND
    }

    if (matchesSelectFile(commandApdu, FILE_NDEF_ID)) {
      if (WoseHceStore.ndefFile != null) {
        selectedFile = FILE_NDEF
        return SW_OK
      }
      return SW_NOT_FOUND
    }

    if (commandApdu.size >= 4 && commandApdu[0] == 0x00.toByte() && commandApdu[1] == 0xB0.toByte()) {
      val file = when (selectedFile) {
        FILE_CC -> CC_FILE
        FILE_NDEF -> WoseHceStore.ndefFile
        else -> null
      } ?: return SW_NOT_FOUND

      val offset = ((commandApdu[2].toInt() and 0xFF) shl 8) or (commandApdu[3].toInt() and 0xFF)
      val leRaw = if (commandApdu.size >= 5) (commandApdu[4].toInt() and 0xFF) else 0
      val le = if (leRaw == 0) 256 else leRaw

      if (offset < 0 || offset > file.size) return SW_WRONG_P1P2

      val end = minOf(offset + le, file.size)
      val slice = file.copyOfRange(offset, end)

      if (selectedFile == FILE_NDEF && end >= file.size && file.size > 2 && !readNotified) {
        readNotified = true
        WoseHceStore.onReadListener?.invoke()
      }

      return slice + SW_OK
    }

    return SW_INS_NOT_SUPPORTED
  }

  override fun onDeactivated(reason: Int) {
    selectedFile = FILE_NONE
    readNotified = false
  }

  private fun matchesSelectAid(apdu: ByteArray): Boolean {
    if (apdu.size != SELECT_AID.size && apdu.size != SELECT_AID.size + 1) return false
    for (i in SELECT_AID.indices) {
      if (apdu[i] != SELECT_AID[i]) return false
    }
    return apdu.size == SELECT_AID.size || apdu[SELECT_AID.size] == 0x00.toByte()
  }

  private fun matchesSelectFile(apdu: ByteArray, fileId: ByteArray): Boolean {
    if (apdu.size != 7 && apdu.size != 8) return false
    if (apdu.size == 8 && apdu[7] != 0x00.toByte()) return false
    return apdu[0] == 0x00.toByte() &&
      apdu[1] == 0xA4.toByte() &&
      apdu[2] == 0x00.toByte() &&
      apdu[3] == 0x0C.toByte() &&
      apdu[4] == 0x02.toByte() &&
      apdu[5] == fileId[0] &&
      apdu[6] == fileId[1]
  }

  companion object {
    private const val FILE_NONE = 0
    private const val FILE_CC = 1
    private const val FILE_NDEF = 2

    private val SELECT_AID = byteArrayOf(
      0x00.toByte(), 0xA4.toByte(), 0x04.toByte(), 0x00.toByte(), 0x07.toByte(),
      0xD2.toByte(), 0x76.toByte(), 0x00.toByte(), 0x00.toByte(), 0x85.toByte(), 0x01.toByte(), 0x01.toByte(),
    )
    private val FILE_CC_ID = byteArrayOf(0xE1.toByte(), 0x03.toByte())
    private val FILE_NDEF_ID = byteArrayOf(0xE1.toByte(), 0x04.toByte())

    // NFC Forum Type 4 Tag Capability Container v2.0 (15 bytes): MLe=255, MLc=255, NDEF File E104, 2048B max, read-only.
    private val CC_FILE = byteArrayOf(
      0x00.toByte(), 0x0F.toByte(),
      0x20.toByte(),
      0x00.toByte(), 0xFF.toByte(),
      0x00.toByte(), 0xFF.toByte(),
      0x04.toByte(), 0x06.toByte(),
      0xE1.toByte(), 0x04.toByte(),
      0x08.toByte(), 0x00.toByte(),
      0x00.toByte(),
      0xFF.toByte(),
    )

    private val SW_OK = byteArrayOf(0x90.toByte(), 0x00.toByte())
    private val SW_NOT_FOUND = byteArrayOf(0x6A.toByte(), 0x82.toByte())
    private val SW_WRONG_P1P2 = byteArrayOf(0x6B.toByte(), 0x00.toByte())
    private val SW_INS_NOT_SUPPORTED = byteArrayOf(0x6D.toByte(), 0x00.toByte())
  }
}
`

const HCE_MODULE_KT = `package app.wose.mobile.nfc

import android.content.ComponentName
import android.content.pm.PackageManager
import android.nfc.NdefMessage
import android.nfc.NdefRecord
import android.nfc.NfcAdapter
import android.nfc.cardemulation.CardEmulation
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule

class WoseNfcHceModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext), LifecycleEventListener {

  init {
    reactContext.addLifecycleEventListener(this)
  }

  override fun getName(): String = "WoseNfcHce"

  @ReactMethod
  fun isSupported(promise: Promise) {
    promise.resolve(hasHceSupport())
  }

  @ReactMethod
  fun isEnabled(promise: Promise) {
    val adapter = NfcAdapter.getDefaultAdapter(reactApplicationContext)
    promise.resolve(adapter != null && adapter.isEnabled)
  }

  @ReactMethod
  fun startSharing(url: String, promise: Promise) {
    val adapter = NfcAdapter.getDefaultAdapter(reactApplicationContext)
    if (!hasHceSupport() || adapter == null || !adapter.isEnabled) {
      promise.resolve(false)
      return
    }

    val ndefBytes = try {
      NdefMessage(arrayOf(NdefRecord.createUri(url))).toByteArray()
    } catch (e: Exception) {
      promise.reject("E_NDEF_ENCODE", e.message ?: "Could not encode NFC URL", e)
      return
    }

    if (ndefBytes.size > 2046) {
      promise.reject("E_NDEF_TOO_LARGE", "Payment link is too large for NFC (\${ndefBytes.size} bytes).")
      return
    }

    val file = ByteArray(2 + ndefBytes.size)
    file[0] = ((ndefBytes.size shr 8) and 0xFF).toByte()
    file[1] = (ndefBytes.size and 0xFF).toByte()
    System.arraycopy(ndefBytes, 0, file, 2, ndefBytes.size)

    WoseHceStore.ndefFile = file
    WoseHceStore.onReadListener = {
      if (reactApplicationContext.hasActiveReactInstance()) {
        reactApplicationContext
          .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
          .emit("WoseHceRead", null)
      }
    }

    setPreferred(true)
    promise.resolve(true)
  }

  @ReactMethod
  fun stopSharing(promise: Promise) {
    WoseHceStore.ndefFile = null
    WoseHceStore.onReadListener = null
    setPreferred(false)
    promise.resolve(true)
  }

  @ReactMethod
  fun addListener(eventName: String) {
    // Required for RN NativeEventEmitter compatibility.
  }

  @ReactMethod
  fun removeListeners(count: Int) {
    // Required for RN NativeEventEmitter compatibility.
  }

  override fun onHostResume() {
    if (WoseHceStore.ndefFile != null) {
      setPreferred(true)
    }
  }

  override fun onHostPause() {
    setPreferred(false)
  }

  override fun onHostDestroy() {
    WoseHceStore.ndefFile = null
    WoseHceStore.onReadListener = null
    setPreferred(false)
  }

  private fun hasHceSupport(): Boolean {
    val pm = reactApplicationContext.packageManager
    return pm.hasSystemFeature(PackageManager.FEATURE_NFC_HOST_CARD_EMULATION) &&
      NfcAdapter.getDefaultAdapter(reactApplicationContext) != null
  }

  private fun setPreferred(enable: Boolean) {
    val activity = reactApplicationContext.currentActivity ?: return
    val adapter = NfcAdapter.getDefaultAdapter(reactApplicationContext) ?: return
    val cardEmulation = try {
      CardEmulation.getInstance(adapter)
    } catch (_: Exception) {
      return
    }
    val component = ComponentName(reactApplicationContext, WoseNfcHceService::class.java)
    activity.runOnUiThread {
      try {
        if (enable) cardEmulation.setPreferredService(activity, component)
        else cardEmulation.unsetPreferredService(activity)
      } catch (_: Exception) {
        // Ignore if activity is no longer resumed.
      }
    }
  }
}
`

const HCE_PACKAGE_KT = `package app.wose.mobile.nfc

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class WoseNfcHcePackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(WoseNfcHceModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}
`

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, content, 'utf8')
}

module.exports = function withNfcHce(config) {
  config = withDangerousMod(config, [
    'android',
    (cfg) => {
      const main = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main')
      writeFile(path.join(main, 'res', 'xml', 'apduservice.xml'), APDU_XML)
      writeFile(path.join(main, 'java', 'app', 'wose', 'mobile', 'nfc', 'WoseNfcHceService.kt'), HCE_SERVICE_KT)
      writeFile(path.join(main, 'java', 'app', 'wose', 'mobile', 'nfc', 'WoseNfcHceModule.kt'), HCE_MODULE_KT)
      writeFile(path.join(main, 'java', 'app', 'wose', 'mobile', 'nfc', 'WoseNfcHcePackage.kt'), HCE_PACKAGE_KT)
      return cfg
    },
  ])

  config = withStringsXml(config, (cfg) => {
    cfg.modResults = AndroidConfig.Strings.setStringItem(
      [
        { $: { name: 'wose_hce_service_desc' }, _: 'Wose tap-to-pay' },
        { $: { name: 'wose_hce_aid_desc' }, _: 'Wose NFC payment link' },
      ],
      cfg.modResults,
    )
    return cfg
  })

  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest
    manifest['uses-feature'] = manifest['uses-feature'] || []
    const hasFeature = manifest['uses-feature'].some(
      (f) => f.$?.['android:name'] === 'android.hardware.nfc.hce',
    )
    if (!hasFeature) {
      manifest['uses-feature'].push({
        $: { 'android:name': 'android.hardware.nfc.hce', 'android:required': 'false' },
      })
    }

    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults)
    app.service = app.service || []
    const hasService = app.service.some((s) => s.$?.['android:name'] === '.nfc.WoseNfcHceService')
    if (!hasService) {
      app.service.push({
        $: {
          'android:name': '.nfc.WoseNfcHceService',
          'android:exported': 'true',
          'android:permission': 'android.permission.BIND_NFC_SERVICE',
        },
        'intent-filter': [
          {
            action: [{ $: { 'android:name': 'android.nfc.cardemulation.action.HOST_APDU_SERVICE' } }],
            category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
          },
        ],
        'meta-data': [
          {
            $: {
              'android:name': 'android.nfc.cardemulation.host_apdu_service',
              'android:resource': '@xml/apduservice',
            },
          },
        ],
      })
    }
    return cfg
  })

  config = withMainApplication(config, (cfg) => {
    let src = cfg.modResults.contents
    if (!src.includes('WoseNfcHcePackage')) {
      src = src.replace(
        'import expo.modules.ExpoReactHostFactory',
        'import expo.modules.ExpoReactHostFactory\nimport app.wose.mobile.nfc.WoseNfcHcePackage',
      )
      src = src.replace(
        'PackageList(this).packages.apply {',
        'PackageList(this).packages.apply {\n          add(WoseNfcHcePackage())',
      )
      cfg.modResults.contents = src
    }
    return cfg
  })

  return config
}
