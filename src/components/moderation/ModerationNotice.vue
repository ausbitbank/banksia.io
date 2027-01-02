<template>
  <aside v-if="decision && decision.primary" class="mod-notice" :class="{ 'mod-notice--compact': compact }">
    <div class="mod-notice__row">
      <q-icon name="shield" size="14px" aria-hidden="true" />
      <span class="mod-notice__label">{{ decision.primary.label }}</span>
      <span v-if="decision.conflict" class="mod-notice__conflict">{{ $t('moderationNotice.conflictFollow') }}</span>
      <button
        type="button"
        class="mod-notice__link"
        :aria-expanded="expanded ? 'true' : 'false'"
        @click="expanded = !expanded"
      >
        {{ $t('moderationNotice.why') }}
      </button>
      <button
        v-if="canShowAnyway"
        type="button"
        class="mod-notice__action"
        @click="$emit('show')"
      >
        {{ $t('moderationNotice.showAnyway') }}
      </button>
    </div>

    <div v-if="showDisclosure" class="mod-notice__disclosure">
      <p>
        {{ $t('moderationNotice.disclosure') }}
      </p>
      <div class="mod-notice__actions">
        <button type="button" @click="$emit('dismiss-disclosure')">{{ $t('moderationNotice.gotIt') }}</button>
        <router-link to="/settings/moderation">{{ $t('moderationNotice.reviewSettings') }}</router-link>
      </div>
    </div>

    <div v-if="expanded" class="mod-notice__details">
      <p v-for="reason in decision.reasons" :key="reason.layer + '|' + reason.label" class="mod-notice__reason">
        <strong>{{ reason.label }}</strong>
        <span v-if="reason.detail"> {{ reason.detail }}</span>
        <span v-if="evidenceLabel(reason)" class="mod-notice__evidence">{{ evidenceLabel(reason) }}</span>
      </p>
      <div v-if="downvoters.length" class="mod-notice__voters">
        <span class="mod-notice__evidence">{{ $t('moderationNotice.downvotersLabel') }}</span>
        <button
          v-for="voter in downvoters"
          :key="'voter-' + voter.voter"
          type="button"
          class="mod-notice__voter"
          @click="$emit('ignore-voter', voter.voter)"
        >
          {{ voter.ignored ? $t('moderationNotice.unignore', { user: voter.voter }) : $t('moderationNotice.ignore', { user: voter.voter }) }}
        </button>
      </div>
      <div class="mod-notice__actions">
        <button v-if="canShowAnyway" type="button" @click="$emit('show')">{{ $t('moderationNotice.showThisItem') }}</button>
        <button v-if="decision.overrides.includes('always-show-author')" type="button" @click="$emit('show-author')">
          {{ $t('moderationNotice.alwaysShowAuthor', { author: decision.author }) }}
        </button>
        <button v-if="decision.overrides.includes('always-hide-author')" type="button" @click="$emit('hide-author')">
          {{ $t('moderationNotice.alwaysHideAuthor', { author: decision.author }) }}
        </button>
        <router-link v-if="decision.community" :to="'/c/' + decision.community + '#moderation-context'">{{ $t('moderationNotice.communityContext') }}</router-link>
        <router-link to="/settings/moderation">{{ $t('moderationNotice.manageModeration') }}</router-link>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.mod-notice {
  margin: 0.35rem 0;
  padding: 0.4rem 0.55rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 32%, var(--c-border));
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-warning) 7%, var(--c-surface-2));
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.mod-notice--compact {
  margin: 0.2rem 0 0;
  padding: 0.3rem 0.45rem;
}

.mod-notice__row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.mod-notice__label {
  color: var(--c-text);
  font-weight: 600;
}

.mod-notice__conflict {
  color: var(--c-warning);
}

.mod-notice__link,
.mod-notice__action,
.mod-notice__actions button {
  border: 0;
  background: none;
  color: var(--c-link);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  padding: 0;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.mod-notice__action {
  margin-left: auto;
}

.mod-notice__disclosure {
  margin-top: 0.35rem;
  padding-top: 0.35rem;
  border-top: 1px solid color-mix(in srgb, var(--c-warning) 20%, transparent);
}

.mod-notice__disclosure p {
  margin: 0 0 0.3rem;
}

.mod-notice__details {
  margin-top: 0.35rem;
  padding-top: 0.35rem;
  border-top: 1px solid color-mix(in srgb, var(--c-warning) 20%, transparent);
}

.mod-notice__reason {
  margin: 0.15rem 0;
}

.mod-notice__evidence {
  display: block;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.mod-notice__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  margin-top: 0.4rem;
}

.mod-notice__voters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 0.6rem;
  margin-top: 0.35rem;
}

.mod-notice__voter {
  border: 0;
  background: none;
  color: var(--c-link);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  padding: 0;
  text-decoration: underline;
  text-underline-offset: 2px;
}
</style>

<script>
import { t } from 'src/i18n'

export default {
  name: 'ModerationNotice',
  props: {
    decision: { type: Object, required: true },
    compact: { type: Boolean, default: false },
    showDisclosure: { type: Boolean, default: false }
  },
  emits: ['show', 'show-author', 'hide-author', 'ignore-voter', 'dismiss-disclosure'],
  data () {
    return {
      expanded: false
    }
  },
  computed: {
    canShowAnyway () {
      return this.decision.display === 'collapse' || this.decision.display === 'hide'
    },
    downvoters () {
      return Array.isArray(this.decision.downvoters) ? this.decision.downvoters : []
    }
  },
  methods: {
    evidenceLabel (reason) {
      const evidence = reason && reason.evidence
      if (!evidence) return ''
      if (Array.isArray(evidence.owners) && evidence.owners.length) {
        return t('moderationNotice.evidenceLists', { owners: evidence.owners.map(owner => '@' + owner).join(', ') })
      }
      if (Number.isFinite(Number(evidence.listErrors)) && Number(evidence.listErrors) > 0) {
        return t('moderationNotice.evidenceListErrors', { count: Number(evidence.listErrors) })
      }
      if (Number.isFinite(Number(evidence.listTruncated)) && Number(evidence.listTruncated) > 0) {
        return t('moderationNotice.evidenceListTruncated', { count: Number(evidence.listTruncated) })
      }
      if (Array.isArray(evidence.domains) && evidence.domains.length) {
        return t('moderationNotice.evidenceBlockedDomains', { count: evidence.domains.length, domains: evidence.domains.join(', ') })
      }
      if (evidence.sourceOwner) {
        return evidence.sourceAsOf
          ? t('moderationNotice.evidenceSourceAsOf', { owner: evidence.sourceOwner, asOf: evidence.sourceAsOf })
          : t('moderationNotice.evidenceSource', { owner: evidence.sourceOwner })
      }
      if (Number.isFinite(Number(evidence.reputation))) {
        return t('moderationNotice.evidenceReputation', { value: evidence.reputation })
      }
      if (Number.isFinite(Number(evidence.ignoredDownvotes)) && Number(evidence.ignoredDownvotes) > 0) {
        return t('moderationNotice.evidenceIgnoredDownvotes', { count: Number(evidence.ignoredDownvotes) })
      }
      if (Number.isFinite(Number(evidence.netRshares)) && Number(evidence.netRshares) < 0) {
        return t('moderationNotice.evidenceNegativeWeight')
      }
      return ''
    }
  }
}
</script>
