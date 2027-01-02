<template>
  <div class="account-operations">
    <q-card v-for="entry in visibleOperations" :key="entry[0]" flat bordered class="account-operation">
      <q-card-section class="account-operation__meta">
        <span class="account-operation__index">#{{ entry[0] }}</span>
        <time :datetime="entry[1].timestamp" :title="absoluteTime(entry[1].timestamp)">{{ timeLabel(entry[1].timestamp) }}</time>
        <q-space />
        <q-badge v-if="entry[1].virtual_op" color="blue-grey-9">{{ $t('accountOperations.virtual') }}</q-badge>
        <router-link :to="blockLink(entry[1])" class="account-operation__link">{{ $t('accountOperations.blockLink', { block: tidyNumber(entry[1].block) }) }}</router-link>
        <router-link v-if="transactionId(entry[1])" :to="'/tx/' + transactionId(entry[1])" class="account-operation__link">
          {{ $t('accountOperations.transactionLink', { tx: transactionId(entry[1]).slice(0, 8) }) }}
        </router-link>
      </q-card-section>
      <q-card-section class="account-operation__body">
        <block-operation :operation="{ op: entry[1].op }" :virtual="Boolean(entry[1].virtual_op)" />
      </q-card-section>
    </q-card>
  </div>
</template>

<style scoped>
.account-operations {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.account-operation {
  overflow: hidden;
  border-radius: var(--radius-sm);
}

.account-operation__meta {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  padding: 0.4rem 0.8rem;
  border-bottom: 1px solid var(--border-subtle);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.account-operation__index {
  color: var(--c-text-subtle);
  font-family: monospace;
}

.account-operation__link {
  color: var(--c-link);
  text-decoration: none;
}

.account-operation__link:hover {
  text-decoration: underline;
}

.account-operation__body {
  padding: 0.15rem 0.8rem 0.25rem;
}

.account-operation__body :deep(.block-op) {
  border-top: 0;
}
</style>

<script>
import dayjs from 'src/utils/dayjs'
import { formatNumber } from 'src/i18n'
import BlockOperation from 'components/BlockOperation.vue'
import { dedupeRcDelegations } from 'src/services/rcDelegation'

const EMPTY_TX = '0000000000000000000000000000000000000000'

export default {
  name: 'accountOperations',
  components: { BlockOperation },
  props: ['accountOperations'],
  computed: {
    // A post-fork history window carries the injected `delegate_rc` next to
    // the `rc` custom_json of the same transaction; show the delegation once.
    visibleOperations () {
      return dedupeRcDelegations(this.accountOperations)
    }
  },
  methods: {
    transactionId (entry) {
      return entry && entry.trx_id && entry.trx_id !== EMPTY_TX ? entry.trx_id : ''
    },
    blockLink (entry) {
      const tx = this.transactionId(entry)
      return '/b/' + entry.block + (tx ? '#' + tx : '')
    },
    timeLabel (timestamp) {
      return timestamp ? dayjs.utc(timestamp).fromNow() : ''
    },
    absoluteTime (timestamp) {
      return timestamp ? dayjs.utc(timestamp).format('D MMM YYYY, HH:mm') + ' UTC' : ''
    },
    tidyNumber (value) {
      const number = Number(value)
      return Number.isFinite(number) ? formatNumber(number) : ''
    }
  }
}
</script>
