<template>
  <q-page class="flex q-pa-md flex-center">
    <h1 class="sr-only">{{ $t('blocks.heading') }}</h1>
    <q-card flat bordered class="blocks-card">
      <q-card-section class="row items-center q-gutter-sm">
        <div class="text-h5"><q-icon name="view_list" color="primary" /> {{ $t('blocks.heading') }}</div>
        <q-space />
        <q-btn
          dense
          flat
          :icon="autoRefresh ? 'pause_circle' : 'play_circle'"
          :color="autoRefresh ? 'orange' : 'green'"
          :label="autoRefresh ? $t('blocks.pause') : $t('blocks.resume')"
          :title="autoRefresh ? $t('blocks.pauseAutoRefresh') : $t('blocks.resumeAutoRefresh')"
          @click="toggleAutoRefresh"
        />
        <q-btn dense flat icon="refresh" :label="$t('blocks.refresh')" :loading="refreshing" @click="loadBlocks()" />
      </q-card-section>
      <q-separator />

      <q-banner v-if="error" dense class="state-banner state-banner--error">
        <q-icon name="error" class="q-mr-sm" />
        {{ $t('blocks.loadError', { error }) }}
        <template v-slot:action>
          <q-btn flat dense color="red" :label="$t('blocks.retry')" @click="loadBlocks({ initial: true })" />
        </template>
      </q-banner>

      <q-linear-progress v-if="refreshing && blocks.length > 0" indeterminate color="primary" />

      <div v-if="staleAt" class="q-px-md q-pb-sm">
        <data-notice
          variant="stale"
          :message="offline ? $t('blocks.offlineNotice') : $t('blocks.refreshFailedNotice')"
          :updated-at="staleAt"
          :action-label="$t('blocks.retry')"
          @action="loadBlocks({ initial: true })"
        />
      </div>

      <q-list separator v-if="blocks.length > 0">
        <q-item v-for="block in blocks" :key="block.number">
          <q-item-section avatar>
            <q-icon name="tag" color="primary" />
          </q-item-section>
          <q-item-section>
            <q-item-label>
              <router-link :to="blockLink(block.number)" class="text-primary text-bold">{{ $t('blocks.blockNumber', { number: tidyNumber(block.number) }) }}</router-link>
              <span class="text-faint text-caption q-ml-sm">{{ blockAge(block.timestamp) }}</span>
            </q-item-label>
            <q-item-label caption>
              <span :title="block.timestamp">{{ blockTime(block.timestamp) }}</span>
              <template v-if="block.witness"> · {{ $t('blocks.witness') }} <router-link :to="accountLink(block.witness)">{{ block.witness }}</router-link></template>
            </q-item-label>
          </q-item-section>
          <q-item-section side>
            <div class="text-caption">{{ $t('blocks.txCount', { count: block.transactionCount }) }}</div>
          </q-item-section>
        </q-item>
      </q-list>

      <div v-else-if="loading" class="q-pa-md">
        <q-item v-for="n in 10" :key="n">
          <q-item-section avatar>
            <q-skeleton type="QAvatar" />
          </q-item-section>
          <q-item-section>
            <q-skeleton type="text" width="55%" />
            <q-skeleton type="text" width="35%" />
          </q-item-section>
          <q-item-section side>
            <q-skeleton type="text" width="40px" />
          </q-item-section>
        </q-item>
      </div>

      <q-card-section v-else-if="!error" class="text-center text-faint">
        {{ $t('blocks.empty') }}
      </q-card-section>

      <q-card-actions v-if="blocks.length > 0" class="text-caption text-faint">
        {{ rangeLabel }} · {{ autoRefresh ? $t('blocks.autoRefreshOn') : $t('blocks.autoRefreshPaused') }}
      </q-card-actions>
    </q-card>
  </q-page>
</template>

<script>
import { t } from 'src/i18n'
import dayjs from 'src/utils/dayjs'
import { setPageMeta } from 'src/utils/pageMeta'
import { pollWhileVisible } from 'src/services/polling'
import { fetchGlobalProps } from 'src/services/chain/chainData'
import DataNotice from 'components/ui/DataNotice.vue'
import { loadSnapshot, saveSnapshot } from 'src/services/snapshots'

const BLOCK_COUNT = 10
const REFRESH_INTERVAL_MS = 8000
const SNAPSHOT_KEY = 'blocks:latest'

export default {
  name: 'blocksPage',
  components: { DataNotice },
  data () {
    return {
      blocks: [],
      loading: true,
      refreshing: false,
      autoRefresh: true,
      error: null,
      staleAt: null,
      refreshPoller: null
    }
  },
  computed: {
    offline () {
      return this.$online ? !this.$online.online : (typeof navigator !== 'undefined' && navigator.onLine === false)
    },
    rangeLabel () {
      if (this.blocks.length === 0) return ''
      const newest = this.blocks[0].number
      const oldest = this.blocks[this.blocks.length - 1].number
      return t('blocks.rangeLabel', {
        oldest: this.tidyNumber(oldest),
        newest: this.tidyNumber(newest)
      })
    }
  },
  methods: {
    blockLink (number) { return '/b/' + number },
    accountLink (account) { return '/@' + account },
    tidyNumber (x) {
      return String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    },
    blockAge (timestamp) {
      if (!timestamp) return ''
      return dayjs.utc(timestamp).fromNow()
    },
    blockTime (timestamp) {
      if (!timestamp) return t('blocks.unknownTime')
      return dayjs(timestamp).format('YYYY-MM-DD HH:mm:ss')
    },
    async loadBlocks ({ initial = false } = {}) {
      if (this.refreshing) return
      this.refreshing = true
      if (initial || this.blocks.length === 0) this.loading = true

      try {
        const props = await fetchGlobalProps({ force: true })
        const head = parseInt(props?.head_block_number, 10)
        if (!Number.isFinite(head) || head <= 0) throw new Error(t('blocks.invalidChainHead'))

        const numbers = []
        for (let i = 0; i < BLOCK_COUNT && head - i > 0; i++) {
          numbers.push(head - i)
        }

        // A poll only needs blocks newer than the ones already on screen;
        // re-reading the whole window every 8 seconds multiplies node load.
        const byNumber = new Map(this.blocks.map(block => [block.number, block]))
        const missing = numbers.filter(number => !byNumber.has(number))

        const loaded = await Promise.all(missing.map(async number => {
          try {
            const block = await this.$hive.api.getBlockAsync(number)
            if (!block) return null
            return {
              number,
              timestamp: block.timestamp || null,
              witness: block.witness || null,
              transactionCount: Array.isArray(block.transactions) ? block.transactions.length : 0
            }
          } catch {
            return null
          }
        }))

        for (const block of loaded) {
          if (block) byNumber.set(block.number, block)
        }
        const blocks = numbers.map(number => byNumber.get(number)).filter(Boolean)
        if (blocks.length === 0) throw new Error(t('blocks.noBlocksReturned'))

        this.blocks = blocks
        this.error = null
        this.staleAt = null
        if (loaded.some(Boolean)) saveSnapshot(SNAPSHOT_KEY, { blocks })
      } catch (error) {
        if (this.blocks.length) {
          this.error = error?.message || t('blocks.unknownError')
          this.staleAt = this.staleAt || Date.now()
        } else if (this.restoreSnapshot()) {
          this.error = null
        } else {
          this.error = error?.message || t('blocks.unknownError')
        }
      } finally {
        this.loading = false
        this.refreshing = false
      }
    },
    restoreSnapshot () {
      const snapshot = loadSnapshot(SNAPSHOT_KEY)
      const blocks = snapshot?.data?.blocks
      if (!Array.isArray(blocks) || !blocks.length) return false
      this.blocks = blocks
      this.staleAt = snapshot.savedAt
      return true
    },
    startAutoRefresh () {
      this.stopAutoRefresh()
      this.refreshPoller = pollWhileVisible(() => { this.loadBlocks() }, REFRESH_INTERVAL_MS, { immediate: false })
      this.refreshPoller.start()
    },
    stopAutoRefresh () {
      if (this.refreshPoller) {
        this.refreshPoller.stop()
        this.refreshPoller = null
      }
    },
    toggleAutoRefresh () {
      this.autoRefresh = !this.autoRefresh
      if (this.autoRefresh) {
        this.startAutoRefresh()
      } else {
        this.stopAutoRefresh()
      }
    }
  },
  mounted () {
    setPageMeta({
      title: t('blocks.heading'),
      description: t('blocks.metaDescription'),
      url: '/blocks'
    })
    this.loadBlocks({ initial: true })
    this.startAutoRefresh()
  },
  beforeUnmount () {
    this.stopAutoRefresh()
  }
}
</script>

<style scoped>
.blocks-card {
  width: 100%;
  max-width: 760px;
}
</style>
