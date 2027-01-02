<template>
  <q-page class="block-page">
    <div class="block-wrap">
      <div class="block-nav">
        <q-btn flat dense no-caps icon="arrow_back" :label="$t('blockPage.allBlocks')" to="/blocks" />
        <q-space />
        <q-btn
          flat
          dense
          round
          icon="navigate_before"
          :aria-label="$t('blockPage.previousBlock')"
          :title="$t('blockPage.previousBlock')"
          :disable="blockNumber <= 1"
          @click="goTo(blockNumber - 1)"
        />
        <q-btn flat dense round icon="refresh" :aria-label="$t('blockPage.refreshBlock')" :title="$t('blockPage.refreshBlock')" :loading="loading" @click="loadBlock(blockNumber)" />
        <q-btn flat dense round icon="navigate_next" :aria-label="$t('blockPage.nextBlock')" :title="$t('blockPage.nextBlock')" :disable="isHead" @click="goTo(blockNumber + 1)" />
        <share-menu :title="$t('blockPage.shareTitle', { block: blockNumber })" :path="'/b/' + blockNumber" />
        <q-btn flat dense no-caps icon="last_page" :label="$t('blockPage.latest')" :loading="loadingLatest" @click="goLatest" />
      </div>

      <q-card v-if="loading" flat bordered class="block-hero block-hero--loading">
        <q-card-section>
          <q-skeleton type="text" width="220px" />
          <q-skeleton type="text" width="320px" />
          <div class="block-metrics q-mt-md">
            <q-skeleton v-for="i in 8" :key="i" type="rect" height="64px" />
          </div>
        </q-card-section>
      </q-card>

      <q-card v-else-if="loadError || !block" flat bordered class="block-state">
        <q-icon name="error_outline" size="2.4em" color="orange" aria-hidden="true" />
        <h1 class="block-state__title">{{ loadError || $t('blockPage.notFound') }}</h1>
        <p class="block-state__text">{{ $t('blockPage.notFoundBody') }}</p>
        <div class="row q-gutter-sm justify-center">
          <q-btn outline no-caps color="primary" icon="refresh" :label="$t('common.retry')" @click="loadBlock(blockNumber)" />
          <q-btn flat no-caps color="primary" icon="arrow_back" :label="$t('blockPage.backToBlocks')" to="/blocks" />
        </div>
      </q-card>

      <template v-else>
        <q-card flat bordered class="block-hero">
          <q-card-section>
            <div class="block-hero__top">
              <div class="block-hero__title-wrap">
                <div class="block-hero__eyebrow">
                  <q-badge v-if="isHead" color="green" text-color="black">{{ $t('blockPage.headBlockBadge') }}</q-badge>
                  <q-badge v-else-if="isIrreversible" color="blue-grey-9">{{ $t('blockPage.irreversibleBadge') }}</q-badge>
                  <span>{{ $t('blockPage.hiveBlock') }}</span>
                </div>
                <h1 class="block-hero__title">{{ $t('blockPage.blockTitle', { number: tidyNumber(blockNumber) }) }}</h1>
                <div class="block-hero__subtitle">
                  <q-avatar size="22px">
                    <q-img :src="avatarUrl(block.witness)" :alt="$t('blockPage.witnessAvatarAlt', { witness: block.witness })" />
                  </q-avatar>
                  {{ $t('blockPage.producedBy') }} <router-link :to="'/@' + block.witness">@{{ block.witness }}</router-link>
                  <span class="block-hero__dot">·</span>
                  <span :title="block.timestamp">{{ formattedTimestamp }}</span>
                  <span class="block-hero__dot">·</span>
                  <span>{{ relativeTimestamp }}</span>
                </div>
              </div>
              <div class="block-hero__actions">
                <q-btn
                  outline
                  no-caps
                  color="primary"
                  icon="content_copy"
                  :label="$t('blockPage.copyId')"
                  @click="copy(block.block_id, $t('blockPage.blockIdCopied'))"
                />
                <q-btn
                  flat
                  no-caps
                  icon="open_in_new"
                  label="HiveHub"
                  type="a"
                  :href="'https://hivehub.dev/b/' + blockNumber"
                  target="_blank"
                  rel="noopener noreferrer"
                />
              </div>
            </div>

            <div class="block-metrics">
              <div class="block-metric">
                <span class="block-metric__label">{{ $t('blockPage.transactions') }}</span>
                <span class="block-metric__value">{{ transactions.length }}</span>
              </div>
              <div class="block-metric">
                <span class="block-metric__label">{{ $t('blockPage.operations') }}</span>
                <span class="block-metric__value">{{ operationCount }}</span>
              </div>
              <div class="block-metric">
                <span class="block-metric__label">{{ $t('blockPage.virtualOps') }}</span>
                <span class="block-metric__value">{{ virtualOps.length }}</span>
              </div>
              <div class="block-metric">
                <span class="block-metric__label">{{ $t('blockPage.size') }}</span>
                <span class="block-metric__value">{{ blockSize }} KB</span>
              </div>
              <div class="block-metric block-metric--wide">
                <span class="block-metric__label">{{ $t('blockPage.blockId') }}</span>
                <span class="block-metric__value block-metric__mono">{{ block.block_id }}</span>
                <q-btn flat dense round size="sm" icon="content_copy" :aria-label="$t('blockPage.copyBlockIdAria')" @click="copy(block.block_id, $t('blockPage.blockIdCopied'))" />
              </div>
              <div class="block-metric block-metric--wide">
                <span class="block-metric__label">{{ $t('blockPage.previousBlock') }}</span>
                <router-link :to="'/b/' + (blockNumber - 1)" class="block-metric__mono">{{ block.previous }}</router-link>
              </div>
              <div class="block-metric block-metric--wide">
                <span class="block-metric__label">{{ $t('blockPage.merkleRoot') }}</span>
                <span class="block-metric__value block-metric__mono">{{ block.transaction_merkle_root }}</span>
              </div>
              <div class="block-metric block-metric--wide">
                <span class="block-metric__label">{{ $t('blockPage.signingKey') }}</span>
                <span class="block-metric__value block-metric__mono">{{ block.signing_key }}</span>
              </div>
            </div>
          </q-card-section>
        </q-card>

        <q-card flat bordered class="block-body">
          <q-tabs
            v-model="tab"
            dense
            align="left"
            active-color="primary"
            indicator-color="primary"
            class="block-tabs"
            mobile-arrows
            :aria-label="$t('blockPage.blockContentAria')"
          >
            <q-tab name="transactions" :label="$t('blockPage.transactionsTab', { count: transactions.length })" />
            <q-tab name="virtual" :label="$t('blockPage.virtualOpsTab', { count: virtualOps.length })" />
            <q-tab name="raw" :label="$t('blockPage.rawJsonTab')" />
          </q-tabs>

          <q-tab-panels v-model="tab" animated class="block-panels">
            <q-tab-panel name="transactions">
              <div v-if="transactions.length === 0" class="block-empty">
                {{ $t('blockPage.noTransactions') }}
              </div>
              <block-transaction
                v-for="(transaction, index) in transactions"
                :key="transaction.transaction_id || index"
                :transaction="transaction"
                :index="index"
              />
            </q-tab-panel>

            <q-tab-panel name="virtual">
              <div v-if="virtualOps.length === 0" class="block-empty">
                {{ $t('blockPage.noVirtualOperations') }}
              </div>
              <q-card v-else flat bordered class="block-virtual-card">
                <div class="block-virtual-card__body">
                  <block-operation
                    v-for="(operation, index) in virtualOps"
                    :key="operation.virtual_op + '-' + index"
                    :operation="operation"
                    virtual
                  />
                </div>
              </q-card>
            </q-tab-panel>

            <q-tab-panel name="raw">
              <div class="block-raw">
                <div class="block-raw__head">
                  <div>
                    <div class="block-raw__title">{{ $t('blockPage.rawJsonTitle') }}</div>
                    <div class="block-raw__hint">{{ $t('blockPage.rawJsonHint') }}</div>
                  </div>
                  <q-btn flat dense no-caps icon="content_copy" :label="$t('blockPage.copyJson')" @click="copyJson" />
                </div>
                <json-viewer :data="block" :deep="1" :showLength="true" />
              </div>
            </q-tab-panel>
          </q-tab-panels>
        </q-card>

        <div class="block-footer-nav">
          <q-btn outline no-caps color="primary" icon="navigate_before" :label="$t('blockPage.blockTitle', { number: tidyNumber(blockNumber - 1) })" :disable="blockNumber <= 1" @click="goTo(blockNumber - 1)" />
          <q-btn outline no-caps color="primary" icon-right="navigate_next" :label="$t('blockPage.blockTitle', { number: tidyNumber(blockNumber + 1) })" :disable="isHead" @click="goTo(blockNumber + 1)" />
        </div>
      </template>
    </div>
  </q-page>
</template>

<script>
import { copyToClipboard } from 'quasar'
import dayjs from 'src/utils/dayjs'
import { defineAsyncComponent } from 'vue'
const jsonViewer = defineAsyncComponent(() => import('components/JsonViewer.vue'))
import BlockTransaction from 'components/BlockTransaction.vue'
import BlockOperation from 'components/BlockOperation.vue'
import { setPageMeta } from 'src/utils/pageMeta'
import { fetchGlobalProps } from 'src/services/chain/chainData'
import ShareMenu from 'components/ui/ShareMenu.vue'
import { hiveAvatarUrl } from 'src/utils/avatar'
import { formatNumber } from 'src/i18n'

export default {
  name: 'blockViewPage',
  components: {
    jsonViewer,
    BlockTransaction,
    BlockOperation,
    ShareMenu
  },
  data () {
    return {
      blockNumber: parseInt(this.$route.params.blockNum),
      block: null,
      virtualOps: [],
      headBlock: null,
      lib: null,
      loading: true,
      loadingLatest: false,
      loadError: null,
      tab: 'transactions'
    }
  },
  computed: {
    transactions () {
      return this.block?.transactions || []
    },
    operationCount () {
      return this.transactions.reduce((total, tx) => total + (tx.operations?.length || 0), 0)
    },
    blockSize () {
      if (!this.block) return '0'
      try {
        return (new TextEncoder().encode(JSON.stringify(this.block)).length / 1024).toFixed(1)
      } catch {
        return '—'
      }
    },
    isHead () {
      return this.headBlock !== null && this.blockNumber >= this.headBlock
    },
    isIrreversible () {
      return this.lib !== null && this.blockNumber <= this.lib
    },
    formattedTimestamp () {
      if (!this.block?.timestamp) return ''
      return dayjs.utc(this.block.timestamp).format('D MMM YYYY, HH:mm:ss') + ' UTC'
    },
    relativeTimestamp () {
      if (!this.block?.timestamp) return ''
      return dayjs.utc(this.block.timestamp).fromNow()
    }
  },
  watch: {
    '$route.params.blockNum' () {
      this.blockNumber = parseInt(this.$route.params.blockNum)
      this.loadBlock(this.blockNumber)
    }
  },
  mounted () {
    this.loadBlock(this.blockNumber)
  },
  methods: {
    async loadBlock (blockNumber) {
      if (!Number.isInteger(blockNumber) || blockNumber < 0) {
        this.loadError = this.$t('blockPage.invalidBlockNumber')
        this.loading = false
        this.block = null
        setPageMeta({
          title: this.$t('blockPage.invalidBlockNumber'),
          description: this.$t('blockPage.invalidBlockNumberDescription'),
          noindex: true
        })
        return
      }

      this.loading = true
      this.loadError = null
      this.blockNumber = blockNumber

      try {
        const [block, virtualOps, globalProps] = await Promise.all([
          this.$hive.api.getBlockAsync(blockNumber),
          this.$hive.api.getOpsInBlockAsync(blockNumber, true).catch(() => []),
          fetchGlobalProps({ force: true }).catch(() => null)
        ])

        if (!block) throw new Error('Block not found')

        this.block = block
        this.virtualOps = Array.isArray(virtualOps) ? virtualOps : []
        if (globalProps) {
          this.headBlock = Number(globalProps.head_block_number) || null
          this.lib = Number(globalProps.last_irreversible_block_num) || null
        }

        setPageMeta({
          title: this.$t('blockPage.shareTitle', { block: blockNumber }),
          description: this.$t('blockPage.pageDescription', { block: blockNumber }),
          url: '/b/' + blockNumber
        })
        this.scrollToHash()
      } catch (error) {
        if (error?.message !== 'Block not found') {
          console.error('Failed to load block', error)
        }
        this.block = null
        this.virtualOps = []
        this.loadError = this.$t('blockPage.loadFailed', { block: blockNumber })
        setPageMeta({
          title: this.$t('blockPage.notFoundPageTitle', { block: blockNumber }),
          description: this.$t('blockPage.notFoundPageDescription', { block: blockNumber }),
          noindex: true
        })
      } finally {
        this.loading = false
      }
    },
    goTo (blockNumber) {
      if (!Number.isInteger(blockNumber) || blockNumber < 0) return
      this.$router.push('/b/' + blockNumber)
    },
    scrollToHash () {
      const hash = this.$route && this.$route.hash
      if (!hash || hash.length < 2) return
      this.$nextTick(() => {
        const target = document.getElementById(hash.slice(1))
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' })
      })
    },
    async goLatest () {
      this.loadingLatest = true
      try {
        const props = await fetchGlobalProps({ force: true })
        const head = Number(props?.head_block_number)
        if (Number.isInteger(head) && head > 0) {
          this.$router.push('/b/' + (head - 1))
        }
      } catch {
        this.$q.notify({ type: 'negative', message: this.$t('blockPage.latestLoadFailed') })
      } finally {
        this.loadingLatest = false
      }
    },
    tidyNumber (value) {
      const number = Number(value)
      if (!Number.isFinite(number)) return '—'
      return formatNumber(number)
    },
    avatarUrl (user) {
      return hiveAvatarUrl(user)
    },
    copy (value, message) {
      if (!value) return
      copyToClipboard(String(value))
      this.$q.notify({ type: 'positive', message })
    },
    copyJson () {
      if (!this.block) return
      copyToClipboard(JSON.stringify(this.block, null, 2))
      this.$q.notify({ type: 'positive', message: this.$t('blockPage.rawJsonCopied') })
    }
  }
}
</script>

<style scoped>
.block-page {
  padding: var(--space-5) var(--space-4) var(--space-6);
}

.block-wrap {
  width: 100%;
  max-width: 1180px;
  margin: 0 auto;
}

.block-nav {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  margin-bottom: var(--space-3);
}

.block-hero {
  overflow: hidden;
}

.block-hero__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
}

.block-hero__eyebrow {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.block-hero__title {
  margin: 0.35rem 0 0.45rem;
  font-size: clamp(1.5rem, 3vw, 2.1rem);
  line-height: 1.15;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.block-hero__subtitle {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.block-hero__dot {
  color: var(--c-text-faint);
}

.block-hero__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.block-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-2);
  margin-top: var(--space-4);
}

.block-metric {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
}


.block-metric--wide {
  grid-column: span 2;
  flex-direction: row;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.block-metric--wide .block-metric__value {
  flex: 1 1 12rem;
}

.block-metric--wide .q-btn {
  margin-left: auto;
}

.block-metric__label {
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--c-text-subtle);
}

.block-metric__value {
  font-size: var(--fs-base);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.block-metric__mono {
  font-family: monospace;
  font-size: var(--fs-2xs);
  color: var(--c-text-soft);
  overflow-wrap: anywhere;
}

.block-body {
  margin-top: var(--space-4);
  overflow: hidden;
}

.block-tabs {
  border-bottom: 1px solid var(--border-subtle);
}

.block-panels {
  min-height: 12rem;
}

.block-empty,
.block-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: var(--space-6) var(--space-4);
  text-align: center;
  color: var(--c-text-muted);
}

.block-state__title {
  margin: var(--space-2) 0 0;
  font-size: var(--fs-lg);
}

.block-state__text {
  margin: var(--space-2) 0 var(--space-4);
  color: var(--c-text-subtle);
}

.block-virtual-card__body {
  padding: 0.2rem 0.9rem 0.7rem;
}

.block-raw__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}

.block-raw__title {
  font-size: var(--fs-base);
  font-weight: 600;
}

.block-raw__hint {
  font-size: var(--fs-xs);
  color: var(--c-text-subtle);
}

.block-footer-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin-top: var(--space-4);
}

@media (max-width: 800px) {
  .block-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .block-metric--wide {
    grid-column: span 2;
  }
}

@media (max-width: 599px) {
  .block-page {
    padding: var(--space-3) var(--space-2) var(--space-5);
  }

  .block-hero__top {
    gap: var(--space-2);
  }

  .block-hero__actions {
    width: 100%;
  }

  .block-hero__actions .q-btn {
    flex: 1;
  }

  .block-metrics {
    gap: 0.4rem;
  }

  .block-metric {
    padding: 0.4rem 0.5rem;
  }

  .block-metric--wide {
    align-items: flex-start;
  }

  .block-metric--wide .block-metric__label {
    flex-basis: 100%;
  }

  .block-metric--wide .block-metric__value {
    flex: 1 1 auto;
  }

  .block-metric__value {
    font-size: var(--fs-sm);
  }

  .block-footer-nav .q-btn {
    font-size: var(--fs-2xs);
  }
}
</style>
