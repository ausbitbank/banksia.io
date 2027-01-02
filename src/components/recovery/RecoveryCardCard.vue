<template>
  <q-card id="recovery-card" flat bordered class="home-card recovery-card-print">
    <q-card-section>
      <div class="recovery-mini__head">
        <div>
          <div class="recovery-mini__eyebrow">{{ $t('recoveryCardCard.eyebrow') }}</div>
          <h2 class="recovery-mini__title">{{ $t('recoveryCardCard.title') }}</h2>
        </div>
        <q-badge color="grey-7" :label="$t('recoveryCardCard.publicData')" />
      </div>

      <p class="recovery-mini__hint">
        {{ $t('recoveryCardCard.intro') }}
      </p>

      <div v-if="!card" class="recovery-card-print__empty">
        {{ $t('recoveryCardCard.empty') }}
      </div>

      <template v-else>
        <div class="recovery-card-print__preview">
          <div class="recovery-card-print__ident">
            <span class="recovery-card-print__account">@{{ card.account }}</span>
            <code>{{ card.shortFingerprint }}</code>
          </div>
          <div class="recovery-card-print__facts">
            <span>{{ $t('recoveryCardCard.trustee') }}</span>
            <strong>{{ card.recoveryAccount ? '@' + card.recoveryAccount : $t('recoveryCardCard.notSet') }}</strong>
            <span>{{ $t('recoveryCardCard.lastOwnerUpdate') }}</span>
            <strong>{{ card.ownerUpdate || $t('recoveryCardCard.unknown') }}</strong>
          </div>
          <div class="recovery-card-print__qr">
            <img v-if="qrDataUrl" :src="qrDataUrl" :alt="$t('recoveryCardCard.qrAlt', { account: card.account })" width="120" height="120">
            <span v-else-if="qrError">{{ qrError }}</span>
            <span v-else>{{ $t('recoveryCardCard.renderingQr') }}</span>
            <small>{{ qrCaption }}</small>
          </div>
        </div>

        <div class="recovery-card-print__actions">
          <q-btn no-caps dense outline color="primary" icon="print" :label="$t('recoveryCardCard.print')" @click="print" />
          <q-btn no-caps dense outline color="primary" icon="download" :label="$t('recoveryCardCard.download')" @click="download" />
        </div>
        <p class="recovery-mini__hint">
          {{ $t('recoveryCardCard.qrHint') }}
        </p>
      </template>
    </q-card-section>
  </q-card>
</template>

<script>
import { exportFile } from 'quasar'
import {
  buildRecoveryCard,
  recoveryCardFilename,
  recoveryCardQrPayload,
  renderRecoveryCardHtml,
  renderRecoveryCardQr
} from 'src/services/recovery/recoveryCard'

export default {
  name: 'RecoveryCardCard',
  props: {
    account: { type: Object, default: null },
    fingerprint: { type: Object, default: null },
    trusteeRequestLink: { type: String, default: '' }
  },
  data () {
    return {
      qrSvg: '',
      qrError: ''
    }
  },
  computed: {
    card () {
      if (!this.account?.name || !this.fingerprint) return null
      try {
        return buildRecoveryCard({
          account: this.account,
          fingerprint: this.fingerprint,
          trusteeRequestLink: this.trusteeRequestLink
        })
      } catch {
        return null
      }
    },
    qrPayload () {
      return this.card ? recoveryCardQrPayload(this.card) : ''
    },
    qrDataUrl () {
      if (!this.qrSvg) return ''
      return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(this.qrSvg)
    },
    qrCaption () {
      return this.trusteeRequestLink
        ? this.$t('recoveryCardCard.qrCaptionTrustee')
        : this.$t('recoveryCardCard.qrCaptionConsole')
    }
  },
  watch: {
    qrPayload: {
      immediate: true,
      handler (value) {
        this.renderQr(value)
      }
    }
  },
  methods: {
    async renderQr (payload) {
      this.qrSvg = ''
      this.qrError = ''
      if (!payload) return
      const svg = await renderRecoveryCardQr(payload, { pixelSize: 5, border: 2 })
      if (!svg) {
        this.qrError = this.$t('recoveryCardCard.qrRenderFailed')
        return
      }
      this.qrSvg = svg
    },
    html () {
      if (!this.card) throw new Error(this.$t('recoveryCardCard.noCard'))
      return renderRecoveryCardHtml(this.card, { qrSvg: this.qrSvg })
    },
    print () {
      try {
        const html = this.html()
        const popup = typeof window !== 'undefined' ? window.open('', '_blank', 'noopener,noreferrer') : null
        if (!popup) {
          this.$q.notify({ type: 'negative', message: this.$t('recoveryCardCard.printBlocked') })
          return
        }
        popup.document.write(html)
        popup.document.close()
        popup.focus()
        setTimeout(() => {
          try { popup.print() } catch { /* The print dialog is best-effort. */ }
        }, 250)
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || this.$t('recoveryCardCard.printFailed') })
      }
    },
    download () {
      try {
        const status = exportFile(recoveryCardFilename(this.card), this.html(), 'text/html')
        if (status !== true) this.$q.notify({ type: 'negative', message: this.$t('recoveryCardCard.downloadFailed') })
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || this.$t('recoveryCardCard.buildFailed') })
      }
    }
  }
}
</script>

<style scoped>
.recovery-card-print {
  overflow: hidden;
  border-radius: var(--radius-card);
}

.recovery-card-print__empty {
  margin-top: 0.5rem;
  padding: 0.5rem 0.6rem;
  border: 1px dashed var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.recovery-card-print__preview {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-top: 0.6rem;
  padding: 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.recovery-card-print__ident {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.recovery-card-print__account {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.recovery-card-print__ident code {
  color: var(--c-text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--fs-2xs);
}

.recovery-card-print__facts {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 0.2rem 0.5rem;
  font-size: var(--fs-2xs);
}

.recovery-card-print__facts span {
  color: var(--c-text-faint);
}

.recovery-card-print__facts strong {
  overflow-wrap: anywhere;
  color: var(--c-text-muted);
  font-weight: 600;
}

.recovery-card-print__qr {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding-top: 0.45rem;
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.recovery-card-print__qr img {
  flex: none;
  width: 92px;
  height: 92px;
  padding: 3px;
  border-radius: var(--radius-sm);
  background: #fff;
}

.recovery-card-print__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.55rem;
}
</style>
