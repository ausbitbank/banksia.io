<template>
  <q-card flat bordered class="home-card recovery-timeline">
    <q-card-section>
      <div class="recovery-timeline__head">
        <div>
          <div class="recovery-card__eyebrow">Authority timeline</div>
          <h2 class="recovery-card__title">Recent key and recovery changes</h2>
        </div>
        <span class="recovery-timeline__count">{{ events.length }} event{{ events.length === 1 ? '' : 's' }}</span>
      </div>

      <p v-if="!events.length" class="recovery-timeline__empty">
        No authority, recovery or witness-signing change was found in the recent history window.
      </p>

      <ol v-else class="recovery-timeline__list">
        <li v-for="event in events" :key="event.id" class="recovery-timeline__item">
          <span class="recovery-timeline__dot" :class="'recovery-timeline__dot--' + event.kind" aria-hidden="true">
            <q-icon :name="iconFor(event)" size="14px" />
          </span>
          <div class="recovery-timeline__body">
            <div class="recovery-timeline__top">
              <span class="recovery-timeline__summary">{{ event.summary }}</span>
              <time class="recovery-timeline__time" :datetime="event.timestamp">{{ timeLabel(event.timestampMs) }}</time>
            </div>
            <ul v-if="event.details && event.details.length" class="recovery-timeline__details">
              <li v-for="(line, index) in event.details" :key="index">{{ line }}</li>
            </ul>
            <router-link v-if="event.txId" :to="'/tx/' + event.txId" class="recovery-timeline__link">
              View transaction
            </router-link>
            <span v-else class="recovery-timeline__virtual">Virtual operation</span>
          </div>
        </li>
      </ol>

      <p class="recovery-timeline__note">
        The timeline is rebuilt from public account history. A missing event can mean it is older than the loaded window, not that it never happened.
      </p>
    </q-card-section>
  </q-card>
</template>

<script>
import moment from 'src/utils/time'

export default {
  name: 'AuthorityTimeline',
  props: {
    events: { type: Array, default: () => [] }
  },
  methods: {
    timeLabel (value) {
      if (!value) return 'unknown time'
      return moment.utc(value).fromNow()
    },
    iconFor (event) {
      if (event.kind === 'authority') return 'vpn_key'
      if (event.kind === 'recovery-request' || event.kind === 'recovered') return 'support_agent'
      if (event.kind === 'recovery-account-change' || event.kind === 'recovery-account') return 'swap_horiz'
      if (event.kind === 'witness') return 'gavel'
      if (event.kind === 'created') return 'person_add'
      if (event.kind === 'voting-rights') return 'how_to_vote'
      if (event.kind === 'withdraw-route' || event.kind === 'withdraw-route-removed') return 'swap_horiz'
      return 'history'
    }
  }
}
</script>

<style scoped>
.recovery-timeline {
  overflow: hidden;
  border-radius: var(--radius-card);
}

.recovery-card__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.recovery-card__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  line-height: 1.3;
}

.recovery-timeline__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.recovery-timeline__count {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.recovery-timeline__empty {
  margin: 0.5rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.recovery-timeline__list {
  margin: 0.7rem 0 0;
  padding: 0;
  list-style: none;
}

.recovery-timeline__item {
  display: flex;
  gap: 0.55rem;
  min-width: 0;
  padding: 0.4rem 0 0.55rem;
}

.recovery-timeline__item + .recovery-timeline__item {
  border-top: 1px solid var(--border-subtle);
}

.recovery-timeline__dot {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  margin-top: 0.05rem;
  border: 1px solid var(--border-subtle);
  border-radius: 50%;
  color: var(--c-text-subtle);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.recovery-timeline__dot--authority { color: var(--c-warning); }
.recovery-timeline__dot--recovered { color: var(--c-positive); }
.recovery-timeline__dot--recovery-request { color: var(--c-negative); }
.recovery-timeline__dot--recovery-account-change,
.recovery-timeline__dot--recovery-account { color: var(--c-link); }
.recovery-timeline__dot--witness { color: var(--c-link-hover); }

.recovery-timeline__body {
  min-width: 0;
}

.recovery-timeline__top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.recovery-timeline__summary {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
  line-height: 1.35;
}

.recovery-timeline__time {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.recovery-timeline__details {
  margin: 0.2rem 0 0;
  padding-left: 1rem;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.recovery-timeline__link {
  display: inline-block;
  margin-top: 0.2rem;
  color: var(--c-link);
  font-size: var(--fs-2xs);
  font-weight: 600;
  text-decoration: none;
}

.recovery-timeline__link:hover {
  text-decoration: underline;
}

.recovery-timeline__virtual {
  display: inline-block;
  margin-top: 0.2rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.recovery-timeline__note {
  margin: 0.7rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}
</style>
