<template>
  <q-card flat bordered class="home-card home-panel">
    <q-card-section class="home-panel__head">
      <div>
        <div class="home-eyebrow">{{ $t('homeWitnessCard.eyebrow') }}</div>
        <h2 class="home-panel__title">{{ $t('homeWitnessCard.title') }}</h2>
      </div>
      <div class="home-panel__actions">
        <q-btn
          flat
          dense
          round
          icon="refresh"
          :aria-label="$t('homeWitnessCard.refreshAria')"
          :title="$t('homeWitnessCard.refreshAria')"
          :loading="loading || refreshing"
          @click="loadWitnesses({ force: true })"
        />
        <router-link to="/witnesses" class="home-panel__link">{{ $t('homeWitnessCard.viewAll') }}</router-link>
      </div>
    </q-card-section>

    <div v-if="staleAt" class="home-panel__notice">
      <data-notice
        variant="stale"
        :message="offline ? $t('homeWitnessCard.offlineStale') : $t('homeWitnessCard.refreshFailed')"
        :updated-at="updatedAt || staleAt"
        :action-label="$t('homeWitnessCard.retry')"
        @action="loadWitnesses({ force: true })"
      />
    </div>

    <q-card-section v-if="loading" class="home-panel__body">
      <div v-for="i in skeletonRows" :key="i" class="home-witness-skeleton">
        <q-skeleton type="circle" size="28px" />
        <div class="home-witness-skeleton__body">
          <q-skeleton type="text" width="55%" />
          <q-skeleton type="text" width="35%" />
        </div>
      </div>
    </q-card-section>

    <q-card-section v-else-if="error" class="home-panel__state">
      <q-icon name="error_outline" size="22px" color="orange" aria-hidden="true" />
      <span>{{ error }}</span>
      <q-btn flat dense no-caps color="primary" icon="refresh" :label="$t('homeWitnessCard.retry')" @click="loadWitnesses({ force: true })" />
    </q-card-section>

    <q-card-section v-else class="home-panel__body home-witness-list">
      <div
        v-for="row in rows"
        :key="row.owner"
        class="home-witness"
        :class="{ 'home-witness--pinned': row.pinned, 'home-witness--mine': row.highlighted }"
      >
        <span class="home-witness__rank">{{ row.rank }}</span>
        <router-link :to="'/@' + row.owner" class="home-witness__avatar" :aria-label="$t('homeWitnessCard.viewProfileAria', { user: row.owner })">
          <q-avatar size="28px">
            <q-img :src="avatarUrl(row.owner)" :alt="$t('homeWitnessCard.avatarAlt', { user: row.owner })" />
          </q-avatar>
        </router-link>
        <div class="home-witness__body">
          <router-link :to="'/@' + row.owner" class="home-witness__name">
            @{{ row.owner }}
            <span v-if="row.owner === signedInName" class="home-witness__tag">{{ $t('homeWitnessCard.you') }}</span>
          </router-link>
          <div class="home-witness__meta">
            <span>{{ row.hp }}</span>
            <span aria-hidden="true">·</span>
            <span>v{{ row.version }}</span>
          </div>
        </div>
        <q-icon
          v-if="showHealth"
          :name="row.warning ? 'warning' : 'check_circle'"
          :color="row.warning ? 'orange' : 'green'"
          size="18px"
          :title="row.warning || (row.missed ? $t('homeWitnessCard.totalMissed', { count: row.missed }) : $t('homeWitnessCard.healthyTitle'))"
          :aria-label="row.warning || $t('homeWitnessCard.healthyAria')"
        />
      </div>
    </q-card-section>

    <q-card-section class="home-panel__footer">
      <span v-if="hardforkVersion">{{ $t('homeWitnessCard.networkVersion', { version: hardforkVersion }) }}</span>
      <span v-else-if="hardforkUnavailable">{{ $t('homeWitnessCard.networkVersionUnavailable') }}</span>
      <span v-else>{{ $t('homeWitnessCard.networkVersionUnknown') }}</span>
      <router-link to="/witnesses">{{ $t('homeWitnessCard.manageVotes') }}</router-link>
    </q-card-section>
  </q-card>
</template>

<style scoped>
.home-witness-list {
  padding-top: 0.2rem;
  padding-bottom: 0.2rem;
}

.home-witness {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.48rem 0;
  border-top: 1px solid var(--border-subtle);
}

.home-witness:first-child {
  border-top: 0;
}

.home-witness__rank {
  flex: none;
  width: 1.1rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
  text-align: center;
}

.home-witness__avatar {
  display: inline-flex;
  flex: none;
}

.home-witness__body {
  flex: 1;
  min-width: 0;
}

.home-witness__name {
  display: block;
  min-height: 24px;
  line-height: 24px;
  overflow: hidden;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.home-witness__name:hover {
  color: var(--c-link-hover);
}

.home-witness__tag {
  margin-left: 0.3rem;
  padding: 0.02rem 0.35rem;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-link) 16%, transparent);
  color: var(--c-link-hover);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  vertical-align: middle;
}

.home-witness--pinned {
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-link) 6%, transparent);
}

.home-witness--mine {
  box-shadow: inset 2px 0 0 var(--c-link);
}

.home-witness__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin-top: 0.05rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.home-witness-skeleton {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.45rem 0;
}

.home-witness-skeleton__body {
  flex: 1;
}
</style>

<script>
import dayjs from 'src/utils/dayjs'
import { formatCompactNumber, witnessVotesHp } from 'src/services/home/home'
import { fetchGlobalProps, fetchWitnessesByVote } from 'src/services/chain/chainData'
import DataNotice from 'components/ui/DataNotice.vue'
import { loadSnapshot, saveSnapshot } from 'src/services/snapshots'
import { getHomeSnapshot, whenHomeSnapshot } from 'src/services/home/homeSnapshot'
import { hiveAvatarUrl } from 'src/utils/avatar'

// The card fetches the full ranked list so `limit`/`pinMine` can select from it;
// the cached response is shared with the witnesses page.
const WITNESS_LIST_SIZE = 200

// Keyed by the original page, kept so switching the limit never serves a
// snapshot with a different set of rows.
const SNAPSHOT_KEY = 'home:witnesses'

export default {
  name: 'homeWitnessCard',
  components: { DataNotice },
  props: {
    // How many witnesses to list (the signed-in user's own witness is shown in
    // addition to these when `pinMine` is set).
    limit: { type: Number, default: 6 },
    // Keep your own witness at the top even when it is outside the limit.
    pinMine: { type: Boolean, default: false },
    // Outline one account's row (e.g. the user's witness on the dashboard).
    highlight: { type: String, default: '' },
    // Show the signing/price-feed health icon per row.
    showHealth: { type: Boolean, default: true }
  },
  data () {
    return {
      witnesses: [],
      globalProps: null,
      hardforkVersion: '',
      hardforkUnavailable: false,
      loading: true,
      refreshing: false,
      error: '',
      staleAt: null,
      updatedAt: null,
      witnessRequest: 0
    }
  },
  computed: {
    offline () {
      return this.$online ? !this.$online.online : (typeof navigator !== 'undefined' && navigator.onLine === false)
    },
    signedInUser () {
      return this.$hiveStore.user.username || ''
    },
    signedInName () {
      return String(this.signedInUser || '').replace(/^@/, '').trim().toLowerCase()
    },
    skeletonRows () {
      return Math.max(1, Math.min(this.limit, 12))
    },
    rows () {
      const mineName = this.signedInName
      const highlightName = this.highlightedName()
      const mapped = this.witnesses.map((witness, index) => {
        const disabled = witness.signing_key === 'STM1111111111111111111111111111111114T1Anm'
        const stalePricefeed = dayjs.utc(witness.last_hbd_exchange_update).isBefore(dayjs.utc().subtract(24, 'hours'))
        const missed = Number(witness.total_missed) || 0
        const warning = disabled
          ? this.$t('homeWitnessCard.signingKeyDisabled')
          : stalePricefeed
            ? this.$t('homeWitnessCard.stalePricefeed')
            : ''

        return {
          rank: index + 1,
          owner: witness.owner,
          version: witness.running_version,
          hp: formatCompactNumber(witnessVotesHp(witness.votes, this.globalProps)) + ' HP',
          missed,
          warning,
          pinned: false,
          highlighted: Boolean(highlightName) && witness.owner === highlightName
        }
      })

      const pinned = this.pinMine && mineName ? mapped.find(row => row.owner === mineName) : null
      const rest = mapped.filter(row => row !== pinned)
      const size = Math.max(1, Math.min(rest.length, Number(this.limit) || 6))
      if (pinned) pinned.pinned = true
      return pinned ? [pinned, ...rest.slice(0, size)] : rest.slice(0, size)
    }
  },
  created () {
    const snapshot = getHomeSnapshot()
    if (snapshot?.witnesses?.length) {
      this.applySnapshot(snapshot)
      return
    }
    whenHomeSnapshot({ timeoutMs: 400 }).then(snapshot => {
      if (snapshot?.witnesses?.length && !this.witnesses.length) this.applySnapshot(snapshot)
    })
  },
  mounted () {
    this.loadWitnesses()
  },
  beforeUnmount () {
    this.witnessRequest += 1
  },
  methods: {
    applySnapshot (snapshot) {
      this.witnesses = snapshot.witnesses
      this.globalProps = snapshot.globalProps || null
      this.hardforkVersion = snapshot.hardforkVersion || ''
      this.hardforkUnavailable = !this.hardforkVersion
      this.updatedAt = Number(snapshot.generatedAt) || Date.now()
      this.loading = false
    },
    highlightedName () {
      return String(this.highlight || this.signedInUser || '').replace(/^@/, '').trim().toLowerCase()
    },
    avatarUrl (user) {
      return hiveAvatarUrl(user)
    },
    async loadWitnesses ({ force = false } = {}) {
      const token = ++this.witnessRequest
      this.loading = this.witnesses.length === 0
      this.refreshing = true
      this.error = ''
      try {
        const hardforkRequest = this.$hive?.api?.getHardforkVersionAsync
          ? this.$hive.api.getHardforkVersionAsync().catch(() => null)
          : Promise.resolve(null)
        const [witnesses, props, hardfork] = await Promise.all([
          fetchWitnessesByVote(WITNESS_LIST_SIZE, { force }),
          fetchGlobalProps({ force }),
          hardforkRequest
        ])
        if (token !== this.witnessRequest) return
        this.witnesses = Array.isArray(witnesses) ? witnesses : []
        this.globalProps = props
        this.hardforkUnavailable = hardfork === null || hardfork === undefined
        this.hardforkVersion = this.hardforkUnavailable ? '' : String(hardfork || '')
        this.updatedAt = Date.now()
        this.staleAt = null
        saveSnapshot(SNAPSHOT_KEY, {
          witnesses: this.witnesses,
          globalProps: this.globalProps,
          hardforkVersion: this.hardforkVersion
        })
      } catch (error) {
        if (token !== this.witnessRequest) return
        console.error('Failed to load home witnesses', error)
        if (this.witnesses.length) {
          this.staleAt = Date.now()
        } else if (!this.restoreSnapshot()) {
          this.error = this.$t('homeWitnessCard.loadFailed')
        }
      } finally {
        if (token === this.witnessRequest) {
          this.loading = false
          this.refreshing = false
        }
      }
    },
    restoreSnapshot () {
      const snapshot = loadSnapshot(SNAPSHOT_KEY)
      const data = snapshot?.data
      if (!Array.isArray(data?.witnesses) || !data.witnesses.length) return false
      this.witnesses = data.witnesses
      this.globalProps = data.globalProps || null
      this.hardforkVersion = data.hardforkVersion || ''
      this.hardforkUnavailable = !this.hardforkVersion
      this.updatedAt = snapshot.savedAt
      this.staleAt = snapshot.savedAt
      this.error = ''
      return true
    }
  }
}
</script>
