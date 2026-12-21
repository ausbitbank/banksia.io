<template>
  <section v-if="isUnlocked" class="banksia-tiers" aria-live="polite">
    <p class="banksia-tiers__announce" role="status">
      {{ isOwnerPreview ? 'Owner preview — all membership sections.' : unlockedAnnounce }}
    </p>
    <div
      v-for="section in sections"
      :key="section.id"
      class="banksia-tier-section"
      :class="{ 'banksia-tier-section--locked': section.locked }"
    >
      <template v-if="!section.locked">
        <h2 v-if="section.title" class="banksia-tier-section__title">{{ section.title }}</h2>
        <render :input="section.plaintext" class="postbody banksia-tier-section__body" />
      </template>
      <div v-else class="banksia-tier-locked">
        <p class="banksia-tier-locked__eyebrow">{{ tierLabel(section.tier) }} section</p>
        <h2 class="banksia-tier-locked__title">{{ section.title || 'This section needs a higher level' }}</h2>
        <p class="banksia-tier-locked__copy">
          {{ lockedCopy(section) }}
        </p>
        <div class="banksia-tier-locked__actions">
          <a
            v-if="apexBase && sectionPlan(section.tier)"
            class="banksia-tier-locked__button"
            :href="apexBase + subscribePath(section.tier)"
          >
            Unlock with {{ sectionPlan(section.tier).title || tierLabel(section.tier) }}
          </a>
          <router-link
            v-else-if="sectionPlan(section.tier)"
            class="banksia-tier-locked__button"
            :to="subscribePath(section.tier)"
          >
            Unlock with {{ sectionPlan(section.tier).title || tierLabel(section.tier) }}
          </router-link>
          <a v-else-if="apexBase" class="banksia-tier-locked__button" :href="apexBase + dashboardPath">
            Ask @{{ blog }} for access
          </a>
          <router-link v-else class="banksia-tier-locked__button" :to="dashboardPath">
            Ask @{{ blog }} for access
          </router-link>
        </div>
      </div>
    </div>
  </section>

  <section v-else-if="owner" class="banksia-locked banksia-owner" aria-labelledby="banksia-tier-owner-title">
    <p class="banksia-locked__eyebrow">Owner preview</p>
    <h2 id="banksia-tier-owner-title" class="banksia-locked__title">Membership sections</h2>
    <p class="banksia-locked__lede">{{ ownerMessage }}</p>
    <div class="banksia-locked__actions">
      <a v-if="apexBase" :href="apexBase + dashboardPath" class="banksia-locked__button banksia-locked__button--primary">Open vault dashboard</a>
      <router-link v-else :to="dashboardPath" class="banksia-locked__button banksia-locked__button--primary">Open vault dashboard</router-link>
      <a v-if="apexBase && editPath" :href="apexBase + editPath" class="banksia-locked__button banksia-locked__button--link">Edit this post</a>
      <router-link v-else-if="editPath" :to="editPath" class="banksia-locked__button banksia-locked__button--link">Edit this post</router-link>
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
import Render from 'components/Render.vue'
import VaultPaywall from './VaultPaywall.vue'

function normalizeTier (value) {
  return String(value || '').trim() || 'member'
}

export default {
  name: 'VaultTieredSections',
  components: { Render, VaultPaywall },
  props: {
    metadata: { type: Object, default: null },
    sections: { type: Array, default: () => [] },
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
    permlink: { type: String, default: '' }
  },
  emits: ['subscribe', 'use-device', 'restore', 'retry', 'unlock-reader'],
  computed: {
    isUnlocked () {
      return Boolean(this.state && this.state.status === 'unlocked' && this.sections.length)
    },
    isOwnerPreview () {
      return Boolean(this.isUnlocked && this.state.reader && this.state.reader.label === 'Owner preview')
    },
    unlockedAnnounce () {
      const locked = this.sections.filter(section => section.locked).length
      if (!locked) return 'All membership sections unlocked.'
      return 'Unlocked sections are shown below; higher-level sections stay locked.'
    },
    ownerMessage () {
      return (this.state && this.state.message) ||
        'Unlock your vault in the dashboard to preview every membership section of your own post.'
    },
    dashboardPath () {
      return '/settings/blog/vault?account=' + encodeURIComponent(this.blog)
    },
    apexBase () {
      return String(this.apexUrl || '').replace(/\/+$/, '')
    },
    editPath () {
      if (!this.blog || !this.permlink) return ''
      return '/compose?edit=@' + encodeURIComponent(this.blog) + '/' + encodeURIComponent(this.permlink)
    }
  },
  methods: {
    tierLabel (tier) {
      const name = normalizeTier(tier)
      const match = this.plans.find(plan => normalizeTier(plan.id || plan.tier || plan.plan) === name)
      return (match && (match.title || match.plan)) || (name === 'member' ? 'Member' : name)
    },
    sectionPlan (tier) {
      const name = normalizeTier(tier)
      return this.plans.find(plan => normalizeTier(plan.id || plan.tier || plan.plan) === name) || null
    },
    subscribePath (tier) {
      const match = this.sectionPlan(tier)
      const product = match && (match.product || (match.author && match.permlink ? match.author + '/' + match.permlink : ''))
      if (!product) return '/subscribe?blog=' + encodeURIComponent(this.blog)
      return '/subscribe?blog=' + encodeURIComponent(this.blog) + '&product=' + encodeURIComponent(product)
    },
    lockedCopy (section) {
      if (section.reason === 'expired') return 'Your access to this level has expired. Renew it to read this section.'
      if (section.reason === 'wrong-key' || section.reason === 'wrong-tier') {
        return 'This device does not hold the key for this section. Ask the creator to re-issue access or use another device.'
      }
      return 'Your current membership does not include this section. Choose the matching level to unlock it.'
    }
  }
}
</script>

<style scoped>
.banksia-tiers {
  margin: 1.4rem 0;
}

.banksia-tiers__announce {
  margin: 0 0 1rem;
  padding: 0.45rem 0.7rem;
  border: 1px solid color-mix(in srgb, var(--c-primary) 34%, transparent);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-primary) 9%, transparent);
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.banksia-tier-section {
  margin: 1.4rem 0;
}

.banksia-tier-section__title {
  margin: 0 0 0.7rem;
  font-size: var(--fs-lg);
}

.banksia-tier-locked {
  padding: 1.1rem 1.2rem;
  border: 1px solid color-mix(in srgb, var(--c-primary) 30%, var(--c-border));
  border-radius: var(--radius-lg);
  background:
    linear-gradient(135deg, color-mix(in srgb, var(--c-primary) 10%, transparent), transparent 65%),
    var(--c-surface);
}

.banksia-tier-locked__eyebrow {
  margin: 0 0 0.35rem;
  color: var(--c-primary);
  font-size: var(--fs-xs);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.banksia-tier-locked__title {
  margin: 0 0 0.5rem;
  font-size: var(--fs-lg);
}

.banksia-tier-locked__copy {
  margin: 0 0 0.9rem;
  color: var(--c-text-muted);
}

.banksia-tier-locked__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.banksia-tier-locked__button {
  display: inline-flex;
  align-items: center;
  padding: 0.55rem 0.9rem;
  border-radius: var(--radius-md);
  background: var(--c-primary);
  color: var(--c-on-primary);
  font-weight: 600;
  text-decoration: none;
}

.banksia-tier-section--locked {
  position: relative;
}
</style>
