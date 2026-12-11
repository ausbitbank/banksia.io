<template>
  <q-card flat bordered class="recovery-hero" :class="'recovery-hero--' + level">
    <div class="recovery-hero__body">
      <div class="recovery-hero__intro">
        <div class="recovery-hero__eyebrow">
          Recovery console <span aria-hidden="true">·</span> {{ modeLabel }}
        </div>
        <h2 class="recovery-hero__title">
          <q-icon :name="levelIcon" size="22px" aria-hidden="true" />
          {{ levelLabel }}
        </h2>
        <p class="recovery-hero__summary">{{ summary }}</p>
        <p v-if="recoveryMode" class="recovery-hero__mode">
          <q-icon name="health_and_safety" size="13px" aria-hidden="true" />
          Recovery mode is active. Auto-send is paused until you exit it in Harden.
        </p>
      </div>

      <div class="recovery-hero__next">
        <div class="recovery-hero__next-label">Next action</div>
        <strong class="recovery-hero__next-title">{{ nextAction?.title || 'Nothing to do right now' }}</strong>
        <p class="recovery-hero__next-detail">{{ nextAction?.detail }}</p>
        <div class="recovery-hero__next-actions">
          <q-btn
            v-if="nextAction?.label"
            no-caps
            unelevated
            color="primary"
            icon="arrow_forward"
            :label="nextAction.label"
            @click="$emit('action')"
          />
          <q-btn
            flat
            dense
            no-caps
            color="primary"
            icon="tune"
            label="Safety controls"
            @click="$emit('tab', 'harden')"
          />
        </div>
      </div>
    </div>
  </q-card>
</template>

<script>
import { recoveryModeLabel } from 'src/services/recovery/recoveryConsole'

export default {
  name: 'RecoveryConsoleHero',
  props: {
    mode: { type: String, default: 'checkup' },
    level: { type: String, default: 'low' },
    levelLabel: { type: String, default: 'No recovery warnings' },
    nextAction: { type: Object, default: null },
    findingCount: { type: Number, default: 0 },
    recoveryMode: { type: Boolean, default: false }
  },
  emits: ['action', 'tab'],
  computed: {
    modeLabel () {
      return recoveryModeLabel(this.mode)
    },
    levelIcon () {
      if (this.level === 'urgent') return 'gpp_bad'
      if (this.level === 'review') return 'warning'
      return 'verified_user'
    },
    summary () {
      if (this.mode === 'trustee') {
        return 'You are reviewing this account as its recovery account. Verify the packet, then file or cancel the request with active authority.'
      }
      const count = Number(this.findingCount) || 0
      if (this.mode === 'incident') {
        return count
          ? count + ' public signal' + (count === 1 ? '' : 's') + ' need review. Handle the step on the right first; everything else is grouped in the tabs.'
          : 'An incident is in progress. Handle the step on the right first; everything else is grouped in the tabs.'
      }
      if (count) {
        return count + ' public signal' + (count === 1 ? '' : 's') + ', none currently urgent. Review them when convenient; this is not proof the owner key is safe.'
      }
      return 'No urgent public signal was found. That is not proof the owner key is still in your hands; review readiness below.'
    }
  }
}
</script>

<style scoped>
.recovery-hero {
  overflow: hidden;
  margin-bottom: var(--space-3);
  border-radius: var(--radius-card);
  border: 1px solid var(--border-subtle);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.recovery-hero--urgent {
  border-color: color-mix(in srgb, var(--c-negative) 38%, transparent);
  background: color-mix(in srgb, var(--c-negative) 5%, transparent);
}

.recovery-hero--review {
  border-color: color-mix(in srgb, var(--c-warning) 34%, transparent);
  background: color-mix(in srgb, var(--c-warning) 5%, transparent);
}

.recovery-hero__body {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(280px, 0.9fr);
  gap: var(--space-3);
  padding: 0.85rem 0.95rem;
}

.recovery-hero__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.recovery-hero__title {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin: 0.2rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-md);
  font-weight: 600;
  line-height: 1.3;
}

.recovery-hero--urgent .recovery-hero__title > .q-icon { color: var(--c-negative); }
.recovery-hero--review .recovery-hero__title > .q-icon { color: var(--c-warning); }
.recovery-hero--low .recovery-hero__title > .q-icon { color: var(--c-positive); }

.recovery-hero__summary {
  margin: 0.3rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
  max-width: 68ch;
}

.recovery-hero__mode {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  margin: 0.45rem 0 0;
  padding: 0.25rem 0.45rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 34%, transparent);
  border-radius: var(--radius-sm);
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
}

.recovery-hero__next {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
  padding: 0.6rem 0.7rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-surface-1) 70%, transparent);
}

.recovery-hero__next-label {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.recovery-hero__next-title {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  line-height: 1.35;
}

.recovery-hero__next-detail {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.recovery-hero__next-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin-top: 0.4rem;
}

@media (max-width: 1023px) {
  .recovery-hero__body {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 599px) {
  .recovery-hero__body {
    padding: 0.7rem;
  }

  .recovery-hero__next-actions {
    align-items: stretch;
    flex-direction: column;
  }
}
</style>
