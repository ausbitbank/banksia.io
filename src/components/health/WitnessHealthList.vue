<template>
  <q-card flat bordered class="health-witness-card">
    <ul class="health-witness-list">
      <li v-for="row in rows" :key="row.owner" class="health-witness" :class="'health-witness--' + row.status">
        <span class="health-witness__rank">{{ row.rank ? '#' + row.rank : '—' }}</span>
        <router-link :to="'/@' + row.owner" class="health-witness__avatar" :aria-label="$t('witnessHealthList.viewProfileAria', { account: row.owner })">
          <q-avatar size="30px">
            <q-img :src="avatarUrl(row.owner)" :alt="$t('witnessHealthList.avatarAlt', { account: row.owner })" />
          </q-avatar>
        </router-link>
        <div class="health-witness__body">
          <div class="health-witness__title">
            <router-link :to="'/@' + row.owner">{{ row.owner }}</router-link>
            <q-badge v-if="row.scheduled" color="green-9" text-color="white" class="health-witness__badge">{{ $t('witnessHealthList.scheduled') }}</q-badge>
            <q-badge v-else-if="row.rank && row.rank <= 21" color="green-9" text-color="white" class="health-witness__badge">{{ $t('witnessHealthList.top21') }}</q-badge>
            <q-badge :color="row.status === 'critical' ? 'red-9' : (row.status === 'warning' ? 'orange-9' : 'green-9')" :text-color="row.status === 'warning' ? 'black' : 'white'" class="health-witness__badge">
              v{{ row.running_version || '?' }}
            </q-badge>
          </div>
          <div class="health-witness__meta">
            <span>{{ row.votesHp }}</span>
            <span>{{ $t('witnessHealthList.missed', { count: row.missed }) }}</span>
            <span>{{ $t('witnessHealthList.feed', { age: row.feedAge }) }}</span>
          </div>
          <ul v-if="row.primaryWarnings.length" class="health-witness__warnings">
            <li v-for="warning in row.primaryWarnings" :key="warning.id">{{ warning.label }}</li>
          </ul>
        </div>
        <q-icon
          :name="row.status === 'critical' ? 'error' : (row.status === 'warning' ? 'warning' : 'check_circle')"
          :color="row.status === 'critical' ? 'red' : (row.status === 'warning' ? 'orange' : 'green')"
          size="18px"
          :aria-label="row.status === 'ok' ? $t('witnessHealthList.healthyAria') : $t('witnessHealthList.warningsAria', { status: row.status })"
        />
      </li>
    </ul>

    <div v-if="!rows.length" class="net-state">
      <q-icon name="emoji_people" size="2em" color="grey" aria-hidden="true" />
      <div>{{ $t('witnessHealthList.noData') }}</div>
    </div>
  </q-card>
</template>

<style scoped>
.health-witness-card {
  overflow: hidden;
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.health-witness-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.health-witness {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  padding: 0.55rem 0.8rem;
  border-top: 1px solid var(--border-subtle);
}

.health-witness:first-child {
  border-top: 0;
}

.health-witness--critical {
  box-shadow: inset 3px 0 0 color-mix(in srgb, var(--c-negative) 80%, transparent);
}

.health-witness--warning {
  box-shadow: inset 3px 0 0 color-mix(in srgb, var(--c-warning) 65%, transparent);
}

.health-witness__rank {
  flex: none;
  width: 2rem;
  padding-top: 0.3rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
  text-align: right;
}

.health-witness__avatar {
  display: inline-flex;
  flex: none;
  padding-top: 0.05rem;
}

.health-witness__body {
  flex: 1;
  min-width: 0;
}

.health-witness__title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.health-witness__title a {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.health-witness__title a:hover {
  color: var(--c-link-hover);
}

.health-witness__badge {
  font-size: var(--fs-2xs);
}

.health-witness__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.2rem 0.65rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.health-witness__warnings {
  display: flex;
  flex-wrap: wrap;
  gap: 0.2rem 0.5rem;
  margin: 0.18rem 0 0;
  padding: 0;
  list-style: none;
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
}

.health-witness__warnings li::before {
  content: '! ';
  font-weight: 700;
}
</style>

<script>
import { hiveAvatarUrl } from 'src/utils/avatar'
export default {
  name: 'WitnessHealthList',
  props: {
    rows: { type: Array, default: () => [] },
    globalProps: { type: Object, default: null }
  },
  methods: {
    avatarUrl (user) {
      return hiveAvatarUrl(user)
    }
  }
}
</script>
