<template>
  <q-dialog :model-value="modelValue" @update:model-value="onVisibility">
    <q-card class="pairing-card">
      <q-card-section class="pairing-header">
        <div class="pairing-header__copy">
          <div class="pairing-eyebrow">{{ t('pairing.eyebrow') }}</div>
          <h2 class="pairing-title">{{ title }}</h2>
        </div>
        <q-btn
          flat
          dense
          round
          icon="close"
          :aria-label="t('pairing.close')"
          @click="close"
        />
      </q-card-section>

      <q-card-section v-if="loading" class="pairing-body">
        <div class="pairing-loading" role="status">{{ t('pairing.loading') }}</div>
      </q-card-section>

      <q-card-section v-else-if="mode === 'target'" class="pairing-body">
        <template v-if="!paired">
          <p class="pairing-copy">{{ targetIntro }}</p>

          <div class="pairing-grid">
            <div class="pairing-qr-col">
              <DevicePairingQr
                :text="requestEncoded"
                :label="t('pairing.requestQrLabel')"
                :size="230"
              />
            </div>
            <div class="pairing-code-col">
              <div class="pairing-label">{{ t('pairing.codeLabel') }}</div>
              <div class="pairing-code">{{ formattedCode }}</div>
              <p class="pairing-hint">{{ t('pairing.codeHint') }}</p>
            </div>
          </div>

          <div class="pairing-scanner">
            <div class="pairing-section-title">{{ t('pairing.scanReply') }}</div>
            <p class="pairing-hint">{{ t('pairing.cameraHint') }}</p>
            <div class="pairing-camera">
              <video
                ref="videoRef"
                class="pairing-video"
                :class="{ 'pairing-video--hidden': !cameraActive }"
                playsinline
                muted
              />
              <canvas ref="canvasRef" class="pairing-canvas" aria-hidden="true" />
              <q-btn
                v-if="!cameraActive"
                color="primary"
                unelevated
                icon="qr_code_scanner"
                :label="t('pairing.openCamera')"
                :disable="busy || needsRestart"
                @click="startCamera"
              />
              <q-btn
                v-else
                flat
                color="primary"
                icon="videocam_off"
                :label="t('pairing.stopCamera')"
                @click="stopCamera"
              />
              <p v-if="cameraError" class="pairing-error" role="alert">{{ cameraError }}</p>
            </div>

            <div class="pairing-paste">
              <q-input
                v-model="replyInput"
                outlined
                dense
                autogrow
                type="textarea"
                :label="t('pairing.replyPasteLabel')"
                :hint="t('pairing.replyPasteHint')"
              />
              <q-btn
                color="primary"
                unelevated
                :label="t('pairing.useReply')"
                :loading="busy"
                :disable="!replyInput.trim() || busy || needsRestart"
                @click="acceptReply(replyInput)"
              />
            </div>
          </div>

          <p v-if="error" class="pairing-error" role="alert">{{ error }}</p>
          <q-btn
            v-if="needsRestart"
            flat
            color="primary"
            icon="refresh"
            :label="t('pairing.startOver')"
            @click="restartTarget"
          />
        </template>

        <div v-else class="pairing-done">
          <q-icon name="check_circle" size="42px" color="positive" aria-hidden="true" />
          <div class="pairing-section-title">{{ t('pairing.pairedTitle') }}</div>
          <p class="pairing-copy">{{ pairedMessage }}</p>
        </div>
      </q-card-section>

      <q-card-section v-else class="pairing-body">
        <p class="pairing-copy">{{ t('pairing.sourceIntro') }}</p>

        <div v-if="!parsedRequest" class="pairing-scanner">
          <p class="pairing-hint">{{ t('pairing.cameraHint') }}</p>
          <div class="pairing-camera">
            <video
              ref="videoRef"
              class="pairing-video"
              :class="{ 'pairing-video--hidden': !cameraActive }"
              playsinline
              muted
            />
            <canvas ref="canvasRef" class="pairing-canvas" aria-hidden="true" />
            <q-btn
              v-if="!cameraActive"
              color="primary"
              unelevated
              icon="qr_code_scanner"
              :label="t('pairing.openCamera')"
              :disable="busy"
              @click="startCamera"
            />
            <q-btn
              v-else
              flat
              color="primary"
              icon="videocam_off"
              :label="t('pairing.stopCamera')"
              @click="stopCamera"
            />
            <p v-if="cameraError" class="pairing-error" role="alert">{{ cameraError }}</p>
          </div>

          <div class="pairing-paste">
            <q-input
              v-model="requestInput"
              outlined
              dense
              autogrow
              type="textarea"
              :label="t('pairing.requestPasteLabel')"
            />
            <q-btn
              color="primary"
              unelevated
              :label="t('pairing.readRequest')"
              :loading="busy"
              :disable="!requestInput.trim() || busy"
              @click="readRequestInput(requestInput)"
            />
          </div>
        </div>

        <div v-else-if="!responseEncoded" class="pairing-confirm">
          <div class="pairing-label">{{ t('pairing.targetCodeLabel') }}</div>
          <div class="pairing-code">{{ formattedParsedCode }}</div>
          <p class="pairing-copy">{{ sourceSummary }}</p>
          <p class="pairing-hint">{{ t('pairing.confirmHint') }}</p>
          <div class="pairing-actions">
            <q-btn
              color="primary"
              unelevated
              :label="t('pairing.approve')"
              :loading="busy"
              :disable="busy"
              @click="approveRequest"
            />
            <q-btn
              flat
              :label="t('pairing.startOver')"
              :disable="busy"
              @click="resetSource"
            />
          </div>
        </div>

        <div v-else class="pairing-reply">
          <div class="pairing-label">{{ t('pairing.replyQrLabel') }}</div>
          <DevicePairingQr
            :text="responseEncoded"
            :label="t('pairing.replyQrLabel')"
            :size="300"
          />
          <p class="pairing-copy">{{ t('pairing.replyDone') }}</p>
          <q-btn
            flat
            color="primary"
            icon="content_copy"
            :label="copied ? t('pairing.copied') : t('pairing.copyReply')"
            @click="copyReply"
          />
        </div>

        <p v-if="error" class="pairing-error" role="alert">{{ error }}</p>
      </q-card-section>

      <q-card-actions align="right" class="pairing-footer">
        <q-btn
          flat
          :label="isFinished ? t('pairing.done') : t('pairing.cancel')"
          @click="close"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script>
import { copyToClipboard } from 'quasar'
import { t } from 'src/i18n'
import DevicePairingQr from 'src/components/DevicePairingQr.vue'
import {
  buildPairingResponse,
  createPairingTarget,
  formatPairingCode,
  normalizePairingContext,
  pairingCode,
  readPairingRequest
} from 'src/services/devicePairing'

export default {
  name: 'DevicePairingDialog',
  components: { DevicePairingQr },
  props: {
    modelValue: { type: Boolean, default: false },
    mode: {
      type: String,
      default: 'target',
      validator: value => value === 'target' || value === 'source'
    },
    scope: {
      type: String,
      required: true,
      validator: value => value === 'vault' || value === 'smartlock'
    },
    context: { type: Object, default: () => ({}) },
    title: { type: String, default: '' },
    completeTarget: { type: Function, default: null },
    sourcePayload: { type: Function, default: null }
  },
  emits: ['update:modelValue', 'paired'],
  data () {
    return {
      loading: false,
      busy: false,
      error: '',
      cameraError: '',
      pairingSession: null,
      requestEncoded: '',
      code: '',
      replyInput: '',
      cameraActive: false,
      cameraToken: 0,
      scanTimer: null,
      jsqrModule: null,
      stream: null,
      paired: false,
      pairedMessage: '',
      needsRestart: false,
      requestInput: '',
      parsedRequest: null,
      parsedCode: '',
      responseEncoded: '',
      copied: false,
      flowToken: 0
    }
  },
  computed: {
    flowKey () {
      if (!this.modelValue) return ''
      return [this.mode, this.scope, JSON.stringify(this.context || {})].join('|')
    },
    formattedCode () {
      return this.code ? formatPairingCode(this.code) : '000 000'
    },
    formattedParsedCode () {
      return this.parsedCode ? formatPairingCode(this.parsedCode) : '000 000'
    },
    targetIntro () {
      return this.t(this.scope === 'vault' ? 'pairing.targetIntroVault' : 'pairing.targetIntroSmartlock')
    },
    sourceSummary () {
      const context = this.parsedRequest?.request?.c || {}
      if (this.scope === 'vault') {
        return this.t('pairing.summaryVault', {
          blog: '@' + (context.blog || ''),
          account: '@' + (context.account || '')
        })
      }
      return this.t('pairing.summarySmartlock', { username: '@' + (context.username || '') })
    },
    isFinished () {
      return this.paired || Boolean(this.responseEncoded)
    }
  },
  watch: {
    flowKey: {
      immediate: true,
      handler (key) {
        if (!key) {
          this.teardown()
          return
        }
        this.startFlow()
      }
    }
  },
  beforeUnmount () {
    this.teardown()
  },
  methods: {
    t (key, params) {
      return t(key, params)
    },
    onVisibility (value) {
      this.$emit('update:modelValue', Boolean(value))
    },
    close () {
      this.$emit('update:modelValue', false)
    },
    resetView () {
      this.loading = false
      this.busy = false
      this.error = ''
      this.cameraError = ''
      this.requestEncoded = ''
      this.code = ''
      this.replyInput = ''
      this.paired = false
      this.pairedMessage = ''
      this.needsRestart = false
      this.requestInput = ''
      this.parsedRequest = null
      this.parsedCode = ''
      this.responseEncoded = ''
      this.copied = false
    },
    teardown () {
      this.flowToken += 1
      this.stopCamera()
      if (this.pairingSession) {
        try { this.pairingSession.dispose() } catch {}
      }
      this.pairingSession = null
      this.resetView()
    },
    async startFlow () {
      this.teardown()
      const token = this.flowToken
      if (this.mode !== 'target') return
      this.loading = true
      try {
        const session = await createPairingTarget({
          scope: this.scope,
          context: this.context
        })
        if (token !== this.flowToken) {
          session.dispose()
          return
        }
        this.pairingSession = session
        this.requestEncoded = session.requestEncoded
        this.code = session.code
      } catch (error) {
        if (token === this.flowToken) {
          this.error = error?.message || this.t('pairing.errorGeneric')
        }
      } finally {
        if (token === this.flowToken) this.loading = false
      }
    },
    async restartTarget () {
      if (this.loading) return
      await this.startFlow()
    },
    async acceptReply (input) {
      const text = String(input || '').trim()
      if (!text || this.busy || this.paired || this.needsRestart || !this.pairingSession) return
      const flow = this.flowToken
      this.error = ''
      this.busy = true
      let accepted = false
      try {
        const payload = await this.pairingSession.accept(text)
        accepted = true
        if (flow !== this.flowToken) return
        let message = ''
        if (typeof this.completeTarget === 'function') {
          const result = await this.completeTarget(payload)
          if (typeof result === 'string' && result) message = result
        }
        if (flow !== this.flowToken) return
        this.paired = true
        this.pairedMessage = message || this.t('pairing.pairedMessage')
        this.stopCamera()
        this.$emit('paired', payload)
      } catch (error) {
        if (flow !== this.flowToken) return
        this.error = error?.message || this.t('pairing.errorGeneric')
        if (accepted || !this.pairingSession?.active) this.needsRestart = true
      } finally {
        if (flow === this.flowToken) this.busy = false
      }
    },
    async readRequestInput (input) {
      const text = String(input || '').trim()
      if (!text || this.busy) return
      this.error = ''
      this.busy = true
      try {
        const request = readPairingRequest(text)
        if (request.s !== this.scope) {
          throw new Error(this.t('pairing.wrongScope'))
        }
        const expected = normalizePairingContext(this.scope, this.context || {})
        const sameContext = Object.keys(expected).every(key => expected[key] === request.c[key])
        if (!sameContext) {
          throw new Error(this.t('pairing.contextMismatch'))
        }
        const code = await pairingCode(request)
        this.stopCamera()
        this.parsedRequest = { encoded: text, request }
        this.parsedCode = code
        this.responseEncoded = ''
        this.copied = false
      } catch (error) {
        this.error = error?.message || this.t('pairing.errorGeneric')
      } finally {
        this.busy = false
      }
    },
    async approveRequest () {
      if (!this.parsedRequest || this.busy || typeof this.sourcePayload !== 'function') return
      this.error = ''
      this.busy = true
      try {
        const payload = await this.sourcePayload(this.parsedRequest.request)
        const { encoded } = await buildPairingResponse(this.parsedRequest.encoded, payload)
        this.responseEncoded = encoded
      } catch (error) {
        if (error?.message !== 'Cancelled by user.') {
          this.error = error?.message || this.t('pairing.errorGeneric')
        }
      } finally {
        this.busy = false
      }
    },
    resetSource () {
      this.stopCamera()
      this.error = ''
      this.requestInput = ''
      this.parsedRequest = null
      this.parsedCode = ''
      this.responseEncoded = ''
      this.copied = false
    },
    async copyReply () {
      if (!this.responseEncoded) return
      try {
        await copyToClipboard(this.responseEncoded)
        this.copied = true
      } catch {
        this.error = this.t('pairing.copyFailed')
      }
    },
    async ensureScanner () {
      if (this.jsqrModule) return this.jsqrModule
      const mod = await import('jsqr')
      this.jsqrModule = mod.default || mod
      return this.jsqrModule
    },
    async startCamera () {
      if (this.cameraActive) return
      this.cameraError = ''
      if (typeof navigator === 'undefined' || !navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        this.cameraError = this.t('pairing.cameraUnavailable')
        return
      }
      const token = ++this.cameraToken
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' } }
        })
        if (token !== this.cameraToken) {
          stream.getTracks().forEach(track => track.stop())
          return
        }
        this.stream = stream
        await this.ensureScanner()
        if (token !== this.cameraToken) {
          stream.getTracks().forEach(track => track.stop())
          return
        }
        this.cameraActive = true
        await this.$nextTick()
        const video = this.$refs.videoRef
        if (!video || token !== this.cameraToken) {
          this.stopCamera()
          return
        }
        video.srcObject = stream
        await video.play()
        if (token === this.cameraToken) this.scanFrame(token)
      } catch {
        if (token === this.cameraToken) {
          this.stopCamera()
          this.cameraError = this.t('pairing.cameraUnavailable')
        }
      }
    },
    stopCamera () {
      this.cameraToken += 1
      this.cameraActive = false
      if (this.scanTimer) {
        clearTimeout(this.scanTimer)
        this.scanTimer = null
      }
      if (this.stream) {
        try {
          this.stream.getTracks().forEach(track => track.stop())
        } catch {}
        this.stream = null
      }
      const video = this.$refs?.videoRef
      if (video) {
        try { video.srcObject = null } catch {}
      }
    },
    scheduleScan (token, delay = 180) {
      if (this.scanTimer) clearTimeout(this.scanTimer)
      this.scanTimer = setTimeout(() => this.scanFrame(token), delay)
    },
    scanFrame (token) {
      this.scanTimer = null
      if (token !== this.cameraToken || !this.cameraActive) return
      const video = this.$refs.videoRef
      const canvas = this.$refs.canvasRef
      if (!video || !canvas || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
        this.scheduleScan(token, 150)
        return
      }
      const width = video.videoWidth
      const height = video.videoHeight
      const scale = Math.min(1, 960 / Math.max(width, height))
      const canvasWidth = Math.max(1, Math.round(width * scale))
      const canvasHeight = Math.max(1, Math.round(height * scale))
      if (canvas.width !== canvasWidth) canvas.width = canvasWidth
      if (canvas.height !== canvasHeight) canvas.height = canvasHeight
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) {
        this.stopCamera()
        this.cameraError = this.t('pairing.cameraUnavailable')
        return
      }
      context.drawImage(video, 0, 0, canvasWidth, canvasHeight)
      const image = context.getImageData(0, 0, canvasWidth, canvasHeight)
      let result = null
      try {
        result = this.jsqrModule(image.data, canvasWidth, canvasHeight, { inversionAttempts: 'attemptBoth' })
      } catch {}
      if (result?.data) {
        this.onScanDetected(result.data)
        return
      }
      this.scheduleScan(token, 180)
    },
    onScanDetected (text) {
      this.stopCamera()
      if (this.mode === 'target') {
        // WebAuthn registration requires a user gesture. Keep the scanned
        // reply in the field so the user taps "Use reply" to accept it and
        // create the new passkey.
        this.replyInput = text
        this.error = ''
        return
      }
      this.requestInput = text
      this.readRequestInput(text)
    }
  }
}
</script>

<style scoped>
.pairing-card {
  width: min(720px, 96vw);
  max-height: 92vh;
  overflow: auto;
  background: var(--c-surface);
  color: var(--c-text);
}

.pairing-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  padding-bottom: 0.5rem;
}

.pairing-header__copy {
  min-width: 0;
}

.pairing-eyebrow {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.pairing-title {
  margin: 0.25rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-lg);
  line-height: 1.25;
}

.pairing-body {
  padding-top: 0.25rem;
}

.pairing-loading {
  padding: 1rem 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.pairing-copy {
  margin: 0 0 0.85rem;
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.pairing-hint {
  margin: 0.35rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.pairing-grid {
  display: flex;
  align-items: center;
  gap: 1.25rem;
  flex-wrap: wrap;
  margin-bottom: 1.1rem;
}

.pairing-qr-col {
  display: flex;
  justify-content: center;
}

.pairing-code-col {
  flex: 1 1 220px;
  min-width: 0;
}

.pairing-label {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.pairing-code {
  margin: 0.3rem 0 0;
  color: var(--c-text);
  font-size: clamp(1.8rem, 6vw, 2.5rem);
  font-variant-numeric: tabular-nums;
  font-weight: 700;
  letter-spacing: 0.08em;
  line-height: 1.1;
}

.pairing-section-title {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.pairing-scanner {
  padding-top: 0.85rem;
  border-top: 1px solid var(--c-border);
}

.pairing-camera {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.5rem;
  margin-top: 0.65rem;
}

.pairing-video {
  width: 100%;
  max-width: 360px;
  aspect-ratio: 4 / 3;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
  background: var(--c-surface-2);
  object-fit: cover;
}

.pairing-video--hidden {
  display: none;
}

.pairing-canvas {
  display: none;
}

.pairing-paste {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.6rem;
  margin-top: 0.75rem;
}

.pairing-paste :deep(.q-field) {
  width: 100%;
}

.pairing-confirm,
.pairing-reply,
.pairing-done {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.4rem;
  text-align: center;
}

.pairing-confirm .pairing-copy {
  margin: 0.35rem 0 0;
}

.pairing-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-top: 0.75rem;
}

.pairing-reply .pairing-copy {
  margin: 0.5rem 0 0.25rem;
}

.pairing-done .pairing-copy {
  margin: 0.4rem 0 0;
}

.pairing-error {
  margin: 0.65rem 0 0;
  padding: 0.55rem 0.65rem;
  border: 1px solid color-mix(in srgb, var(--c-negative) 32%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-negative) 5%, transparent);
  color: var(--c-negative-soft);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.pairing-footer {
  padding-top: 0.25rem;
}
</style>
