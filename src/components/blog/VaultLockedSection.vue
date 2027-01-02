<template>
  <section v-if="isUnlocked" class="banksia-unlocked" aria-live="polite">
    <p class="banksia-unlocked__announce" role="status">
      {{ isOwnerPreview ? $t('vaultLockedSection.ownerPreviewAnnounce') : $t('vaultLockedSection.unlockedAnnounce') }}
    </p>

    <div class="banksia-unlocked__meta">
      <span class="banksia-unlocked__badge">{{ badgeLabel }}</span>
      <span v-if="watermark" class="banksia-unlocked__watermark">{{ watermark }}</span>
      <span
        v-if="accessNote"
        class="banksia-unlocked__access"
        :class="'banksia-unlocked__access--' + accessNote.tone"
      >
        {{ accessNote.text }}
      </span>
      <router-link v-if="!isOwnerPreview && !apexBase" to="/subscriptions" class="banksia-unlocked__manage">{{ $t('vaultLockedSection.manageMembership') }}</router-link>
      <a v-else-if="!isOwnerPreview" :href="apexBase + '/subscriptions'" class="banksia-unlocked__manage">{{ $t('vaultLockedSection.manageMembership') }}</a>
      <router-link v-else-if="!apexBase" :to="dashboardUrl" class="banksia-unlocked__manage">{{ $t('vaultLockedSection.vaultDashboard') }}</router-link>
      <a v-else :href="dashboardUrl" class="banksia-unlocked__manage">{{ $t('vaultLockedSection.vaultDashboard') }}</a>
    </div>

    <render :input="plaintext" class="postbody banksia-unlocked__body" />

    <p v-if="watermark" class="banksia-unlocked__watermark banksia-unlocked__watermark--foot">
      {{ watermark }}
    </p>
  </section>

  <section v-else-if="owner" class="banksia-locked banksia-owner" aria-labelledby="banksia-owner-title">
    <p class="banksia-locked__eyebrow">{{ $t('vaultLockedSection.ownerPreview') }}</p>
    <h2 id="banksia-owner-title" class="banksia-locked__title">{{ $t('vaultLockedSection.membersOnlyTitle') }}</h2>
    <p class="banksia-locked__lede">{{ ownerMessage }}</p>
    <div class="banksia-locked__actions">
      <a :href="dashboardUrl" class="banksia-locked__button banksia-locked__button--primary">{{ $t('vaultLockedSection.openVaultDashboard') }}</a>
      <a v-if="editUrl" :href="editUrl" class="banksia-locked__button banksia-locked__button--link">{{ $t('vaultLockedSection.editPost') }}</a>
    </div>
  </section>

  <VaultPaywall
    v-else
    :plan="plan"
    :plans="plans"
    :blog="blog"
    :metadata="metadata"
    :status="state.status"
    :message="state.message"
    :expires="state.expires"
    :reader-account="readerAccount"
    :apex-url="apexUrl"
    @subscribe="$emit('subscribe', $event)"
    @use-device="$emit('use-device')"
    @restore="$emit('restore')"
    @retry="$emit('retry')"
    @unlock-reader="$emit('unlock-reader')"
  />
</template>

<script>
import { t } from 'src/i18n'
import Render from 'components/Render.vue'
import VaultPaywall, { grantAccessLabel } from './VaultPaywall.vue'
import { watermarkLabel } from 'src/services/vault/vaultUnlock'

export default {
  name: 'VaultLockedSection',
  components: { Render, VaultPaywall },
  props: {
    metadata: { type: Object, default: null },
    plaintext: { type: String, default: '' },
    state: {
      type: Object,
      default: () => ({ status: 'locked', message: '' })
    },
    plan: { type: Object, default: null },
    plans: { type: Array, default: () => [] },
    blog: { type: String, default: '' },
    readerAccount: { type: String, default: '' },
    apexUrl: { type: String, default: '' },
    owner: { type: Boolean, default: false },
    permlink: { type: String, default: '' },
    // Injectable clock for tests; 0 means "use the current time".
    now: { type: Number, default: 0 }
  },
  emits: ['subscribe', 'use-device', 'restore', 'retry', 'unlock-reader'],
  computed: {
    isUnlocked () {
      return Boolean(this.state && this.state.status === 'unlocked' && this.plaintext)
    },
    isOwnerPreview () {
      return Boolean(this.isUnlocked && this.state.reader && this.state.reader.label === 'Owner preview')
    },
    badgeLabel () {
      return this.isOwnerPreview ? t('vaultLockedSection.ownerPreview') : t('vaultLockedSection.member')
    },
    dashboardUrl () {
      return this.apexBase + '/settings/blog/vault?account=' + encodeURIComponent(this.blog)
    },
    editUrl () {
      if (!this.blog || !this.permlink) return ''
      return this.apexBase + '/compose?edit=@' + encodeURIComponent(this.blog) + '/' + encodeURIComponent(this.permlink)
    },
    // Blog-host pages must send membership management and editing back to the
    // apex app; those routes do not exist on username.banksia.io.
    apexBase () {
      return String(this.apexUrl || '').replace(/\/+$/, '')
    },
    ownerMessage () {
      const message = this.state && this.state.message
      return message || t('vaultLockedSection.ownerMessage')
    },
    watermark () {
      if (!this.isUnlocked || this.isOwnerPreview) return ''
      const label = this.state.reader && this.state.reader.label
      if (label) return label
      return watermarkLabel(this.readerAccount, this.state.period)
    },
    accessNote () {
      if (!this.isUnlocked || this.isOwnerPreview) return null
      return grantAccessLabel(this.state.expires, this.now || Date.now())
    }
  }
}
</script>

<style scoped>
.banksia-unlocked {
  margin: 1.4rem 0;
}

.banksia-unlocked__announce {
  margin: 0 0 0.7rem;
  padding: 0.45rem 0.7rem;
  border: 1px solid color-mix(in srgb, var(--c-primary) 34%, transparent);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-primary) 9%, transparent);
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.banksia-unlocked__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-bottom: 0.9rem;
}

.banksia-unlocked__badge {
  display: inline-flex;
  align-items: center;
  padding: 0.16rem 0.55rem;
  border: 1px solid color-mix(in srgb, var(--c-primary) 40%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--c-primary) 10%, transparent);
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.banksia-unlocked__watermark {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.banksia-unlocked__access {
  padding: 0.12rem 0.5rem;
  border: 1px solid var(--c-border);
  border-radius: 999px;
  background: var(--c-surface-2);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.banksia-unlocked__access--soon {
  border-color: color-mix(in srgb, var(--c-warning) 55%, var(--c-border));
  color: var(--c-warning);
}

.banksia-unlocked__access--ended {
  border-color: color-mix(in srgb, var(--c-warning) 55%, var(--c-border));
  color: var(--c-warning);
}

.banksia-unlocked__manage {
  margin-left: auto;
  color: var(--c-link);
  font-size: var(--fs-xs);
}

.banksia-unlocked__watermark--foot {
  margin: 1.2rem 0 0;
  padding-top: 0.6rem;
  border-top: 1px solid var(--c-border);
}

.banksia-unlocked__body {
  min-width: 0;
  overflow-wrap: anywhere;
}

@media (max-width: 420px) {
  .banksia-unlocked__meta {
    gap: 0.35rem;
  }
}
</style>
