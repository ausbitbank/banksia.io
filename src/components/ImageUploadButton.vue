<template>
  <span class="image-upload-btn">
    <q-btn
      :flat="flat"
      :dense="dense"
      :round="round"
      :size="size"
      :color="color"
      :label="label"
      icon="add_photo_alternate"
      type="button"
      :loading="busy"
      :disable="disabled || busy"
      :aria-label="busy ? $t('imageUploadButton.uploading') : ariaLabel"
      :title="busy ? $t('imageUploadButton.uploadingTitle') : title"
      @click="openPicker"
    />
    <input
      ref="input"
      class="image-upload-btn__input"
      type="file"
      accept="image/*"
      :multiple="maxFiles > 1"
      tabindex="-1"
      aria-hidden="true"
      @change="onFileChange"
    >
  </span>
</template>

<style scoped>
.image-upload-btn {
  display: inline-flex;
  flex: none;
}

.image-upload-btn__input {
  display: none;
}
</style>

<script>
import { LocalStorage } from 'quasar'
import { t } from 'src/i18n'
import { altFromFileName } from 'src/utils/media'
import {
  appendUploadHistory,
  buildImageChecksumSigningPayload,
  buildImageSigningPayload,
  imageHostErrorMessage,
  readImageBytes,
  uploadImage,
  validateImageFile
} from 'src/services/imageHost'
import { signImageUploadChallenge } from 'src/services/imageSigning'
import { promptSmartlockUnlock } from 'src/services/smartlockUnlockPrompt'

export default {
  name: 'ImageUploadButton',
  props: {
    username: { type: String, default: '' },
    loginType: { type: String, default: '' },
    disabled: { type: Boolean, default: false },
    label: { type: String, default: '' },
    title: { type: String, default: () => t('imageUploadButton.uploadImage') },
    ariaLabel: { type: String, default: () => t('imageUploadButton.uploadImage') },
    successMessage: { type: String, default: '' },
    successCaption: { type: String, default: () => t('imageUploadButton.insertedCaption') },
    maxFiles: { type: Number, default: 4 },
    color: { type: String, default: '' },
    round: { type: Boolean, default: true },
    flat: { type: Boolean, default: true },
    dense: { type: Boolean, default: true },
    size: { type: String, default: 'sm' }
  },
  emits: ['insert', 'before-pick'],
  data () {
    return {
      busy: false,
      progress: 0
    }
  },
  computed: {
    account () {
      return this.username || this.$hiveStore?.user?.username || ''
    },
    mode () {
      return this.loginType || this.$hiveStore?.user?.loginType || ''
    },
    smartlockSessionMs () {
      const minutes = Number(this.$hiveStore?.user?.settings?.smartlockSessionMinutes) || 15
      return minutes * 60 * 1000
    }
  },
  methods: {
    openPicker () {
      if (this.busy || this.disabled) return
      if (!this.account) {
        this.$q.notify({
          type: 'warning',
          message: t('imageUploadButton.loginRequired'),
          caption: t('imageUploadButton.signingCaption')
        })
        return
      }
      this.$emit('before-pick')
      const input = this.$refs.input
      if (!input) return
      input.value = ''
      input.click()
    },
    onFileChange (event) {
      const files = Array.from(event?.target?.files || [])
      if (event?.target) event.target.value = ''
      this.uploadFiles(files)
    },
    /**
     * Public entry point for paste and drop handlers. Returns the number of
     * images that uploaded and were emitted for insertion.
     */
    async uploadFiles (files) {
      if (this.busy) return 0
      const candidates = Array.from(files || [])
      if (!candidates.length) return 0
      if (!this.account) {
        this.$q.notify({
          type: 'warning',
          message: t('imageUploadButton.loginRequired'),
          caption: t('imageUploadButton.signingCaption')
        })
        return 0
      }

      const accepted = []
      for (const file of candidates) {
        const validation = validateImageFile(file)
        if (!validation.ok) {
          this.$q.notify({
            type: 'negative',
            message: validation.error,
            caption: String(file?.name || '')
          })
          continue
        }
        accepted.push(file)
      }
      if (!accepted.length) return 0

      const max = Math.max(1, Number(this.maxFiles) || 1)
      const queue = accepted.slice(0, max)
      if (accepted.length > queue.length) {
        this.$q.notify({
          type: 'warning',
          message: t('imageUploadButton.maxFiles', { max })
        })
      }

      this.busy = true
      this.progress = 0
      const uploaded = []
      let dismiss = null
      try {
        dismiss = this.$q.notify({
          spinner: true,
          message: queue.length > 1 ? t('imageUploadButton.uploadingMany', { count: queue.length }) : t('imageUploadButton.uploadingTitle'),
          timeout: 0
        })
      } catch {
        // A missing notifier must not block the upload itself.
      }

      try {
        for (const file of queue) {
          try {
            const bytes = await readImageBytes(file)
            // HiveAuth's relay cannot carry a whole file through the signing
            // message; use the image host's checksum endpoint instead.
            const checksum = this.mode === 'hiveauth'
            const payload = checksum
              ? await buildImageChecksumSigningPayload(bytes)
              : buildImageSigningPayload(bytes)
            const signature = await signImageUploadChallenge({
              username: this.account,
              loginType: this.mode,
              payload,
              smartlockSessionMs: this.smartlockSessionMs,
              promptUnlock: () => this.promptSmartlockUnlock()
            })
            const url = await uploadImage({
              username: this.account,
              signature,
              file,
              checksum,
              onProgress: value => { this.progress = value }
            })
            const alt = altFromFileName(file.name)
            uploaded.push({ url, alt })
            appendUploadHistory(LocalStorage, this.account, {
              url,
              alt,
              name: file.name,
              size: file.size,
              type: file.type
            })
          } catch (error) {
            this.$q.notify({
              type: 'negative',
              message: imageHostErrorMessage(error),
              caption: String(file?.name || '')
            })
            // A cancelled signature would only prompt again for the next file.
            if (/cancel|denied/i.test(String(error?.message || ''))) break
            if (/cancel|denied/i.test(String(error?.code || ''))) break
          }
        }
      } finally {
        if (typeof dismiss === 'function') dismiss()
        this.busy = false
        this.progress = 0
      }

      if (uploaded.length) {
        this.$emit('insert', uploaded)
        this.$q.notify({
          type: 'positive',
          message: this.successMessage || (uploaded.length > 1 ? t('imageUploadButton.uploadedMany', { count: uploaded.length }) : t('imageUploadButton.uploadedOne')),
          caption: this.successCaption
        })
      }
      return uploaded.length
    },
    promptSmartlockUnlock () {
      return promptSmartlockUnlock(this.$q, {
        username: this.account,
        title: t('imageUploadButton.smartlockTitle'),
        passwordMessage: t('imageUploadButton.smartlockMessage'),
        prompt: { outlined: true, label: t('imageUploadButton.password') }
      })
    }
  }
}
</script>
