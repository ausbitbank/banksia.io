<template>
  <section class="sff" aria-labelledby="sff-title">
    <header class="sff-head">
      <div>
        <div class="home-eyebrow">
          <q-icon name="bolt" size="14px" aria-hidden="true" />
          {{ $t('shortFormFeed.eyebrow') }}
        </div>
        <h1 id="sff-title" class="page-title">{{ $t('shortFormFeed.title') }}</h1>
        <p class="sff-sub">{{ $t('shortFormFeed.sub') }}</p>
      </div>
      <div class="sff-head__actions">
        <q-btn flat dense no-caps icon="tune" :label="$t('shortFormFeed.filters')" @click="settingsOpen = true" />
        <q-btn flat dense no-caps icon="refresh" :label="$t('shortFormFeed.refresh')" :loading="loading" @click="refresh" />
      </div>
    </header>

    <div class="sff-toolbar">
      <q-btn-toggle
        v-model="mode"
        no-caps
        unelevated
        dense
        toggle-color="primary"
        :options="modeOptions"
        :aria-label="$t('shortFormFeed.feedModeAria')"
        @update:model-value="onModeChange"
      />
      <div class="sff-toolbar__right">
        <q-btn-toggle
          v-if="mode === 'discover'"
          v-model="sort"
          no-caps
          unelevated
          dense
          toggle-color="primary"
          :options="sortOptions"
          :aria-label="$t('shortFormFeed.sortAria')"
        />
        <q-btn-dropdown flat dense no-caps icon="filter_alt" :label="$t('shortFormFeed.formats')">
          <q-list dense class="sff-format-menu">
            <q-item v-for="profile in formats" :key="profile.id" tag="label" clickable>
              <q-item-section side top>
                <q-checkbox
                  :model-value="prefs.formats"
                  :val="profile.id"
                  @update:model-value="onFormatsChange"
                />
              </q-item-section>
              <q-item-section>
                <q-item-label>{{ profile.label }}</q-item-label>
                <q-item-label caption>{{ profile.app }}</q-item-label>
              </q-item-section>
            </q-item>
          </q-list>
        </q-btn-dropdown>
      </div>
    </div>

    <div v-if="mode === 'following' && !loggedInUser" class="sff-note">
      <q-icon name="lock" size="18px" aria-hidden="true" />
      <span>{{ $t('shortFormFeed.loginNote') }}</span>
      <q-btn flat dense no-caps color="primary" :label="$t('shortFormFeed.browseDiscover')" @click="onModeChange('discover')" />
    </div>
    <div v-else-if="mode === 'following' && followsLoaded && !follows.length" class="sff-note">
      <q-icon name="person_add" size="18px" aria-hidden="true" />
      <span>{{ $t('shortFormFeed.followPrompt') }}</span>
      <q-btn flat dense no-caps color="primary" :label="$t('shortFormFeed.browseDiscover')" @click="onModeChange('discover')" />
    </div>

    <data-notice
      v-if="error"
      variant="error"
      :message="error"
      :action-label="$t('shortFormFeed.retry')"
      @action="loadPool(true)"
    />

    <div v-if="loading && !items.length" class="sff-loading" aria-hidden="true">
      <q-skeleton v-for="n in 4" :key="n" type="rect" height="150px" class="sff-loading__row" />
    </div>

    <template v-else>
      <infinite-scroll
        v-if="items.length"
        :can-load="canLoadMore"
        :loading="loadingMore"
        :disabled="loading"
        @load="loadMore"
      >
        <ol v-if="followingItems.length" class="sff-list">
          <li v-for="item in followingItems" :key="item._key" class="sff-list__item">
            <short-form-card
              :post="item"
              :format="formatFor(item)"
              :username="loggedInUser"
              :reason="item._reason"
              @open="openPost"
              @voted="onVoted"
              @reblog="onReblogged"
              @mute-author="onMuteAuthor"
              @mute-app="onMuteApp"
              @hide="onHide"
            />
          </li>
        </ol>

        <section v-if="showCircle" class="sff-circle" aria-labelledby="sff-circle-title">
          <h2 id="sff-circle-title" class="sff-circle__title">{{ $t('shortFormFeed.circleTitle') }}</h2>
          <p class="sff-circle__sub">{{ $t('shortFormFeed.circleSub') }}</p>
          <ol class="sff-list">
            <li v-for="item in circleItems" :key="item._key" class="sff-list__item">
              <short-form-card
                :post="item"
                :format="formatFor(item)"
                :username="loggedInUser"
                :reason="item._reason"
                @open="openPost"
                @voted="onVoted"
                @reblog="onReblogged"
                @mute-author="onMuteAuthor"
                @mute-app="onMuteApp"
                @hide="onHide"
              />
            </li>
          </ol>
        </section>

        <template #done>
          <p class="sff-end">{{ doneMessage }}</p>
        </template>
      </infinite-scroll>

      <div v-else-if="!error" class="sff-empty">
        <q-icon name="forum" size="28px" aria-hidden="true" />
        <p>{{ emptyMessage }}</p>
        <div class="sff-empty__actions">
          <q-btn v-if="!poolDone" flat no-caps color="primary" :label="$t('shortFormFeed.loadMore')" @click="loadPool(false)" />
          <q-btn v-if="mode === 'following'" flat no-caps color="primary" :label="$t('shortFormFeed.browseDiscover')" @click="onModeChange('discover')" />
        </div>
      </div>
    </template>

    <div v-if="hiddenEntries.length" class="sff-hidden-link">
      <q-btn
        flat
        dense
        no-caps
        icon="visibility_off"
        :label="$t('shortFormFeed.hiddenReview', { count: hiddenEntries.length })"
        @click="hiddenOpen = true"
      />
    </div>

    <q-dialog v-model="settingsOpen">
      <q-card class="sff-dialog">
        <q-card-section class="sff-dialog__head">
          <div>
            <div class="text-h6">{{ $t('shortFormFeed.filtersTitle') }}</div>
            <p class="sff-dialog__hint">{{ $t('shortFormFeed.filtersHint') }}</p>
          </div>
          <q-btn flat dense round icon="close" :aria-label="$t('shortFormFeed.closeFiltersAria')" v-close-popup />
        </q-card-section>
        <q-card-section class="sff-dialog__body">
          <q-toggle
            v-model="prefs.hideSeen"
            :label="$t('shortFormFeed.hideSeen')"
            @update:model-value="savePrefs"
          />
          <q-toggle
            v-model="prefs.hideGameApps"
            :label="$t('shortFormFeed.hideGameApps')"
            @update:model-value="savePrefs"
          />

          <div class="sff-field">
            <div class="sff-field__label">{{ $t('shortFormFeed.formats') }}</div>
            <div class="sff-chips">
              <q-chip
                v-for="profile in formats"
                :key="profile.id"
                clickable
                :selected="prefs.formats.includes(profile.id)"
                @click="toggleFormat(profile.id)"
              >
                <q-icon :name="profile.icon" size="14px" class="q-mr-xs" />
                {{ profile.label }}
              </q-chip>
            </div>
            <div class="sff-field__hint">{{ $t('shortFormFeed.formatsHint') }}</div>
          </div>

          <div class="sff-field">
            <div class="sff-field__label">{{ $t('shortFormFeed.mutedAuthors') }}</div>
            <div v-if="!prefs.mutedAuthors.length" class="sff-field__hint">{{ $t('shortFormFeed.mutedAuthorsEmpty') }}</div>
            <div v-else class="sff-chips">
              <q-chip v-for="name in prefs.mutedAuthors" :key="name" removable @remove="removeMutedAuthor(name)">
                @{{ name }}
              </q-chip>
            </div>
          </div>

          <div class="sff-field">
            <div class="sff-field__label">{{ $t('shortFormFeed.mutedApps') }}</div>
            <div v-if="!prefs.mutedApps.length" class="sff-field__hint">{{ $t('shortFormFeed.noneYet') }}</div>
            <div v-else class="sff-chips">
              <q-chip v-for="name in prefs.mutedApps" :key="name" removable @remove="removeMutedApp(name)">
                {{ appLabel(name) }}
              </q-chip>
            </div>
          </div>

          <div class="sff-field">
            <div class="sff-field__label">{{ $t('shortFormFeed.mutedWords') }}</div>
            <div class="sff-keyword">
              <q-input
                v-model="keywordDraft"
                dense
                outlined
                :placeholder="$t('shortFormFeed.keywordPlaceholder')"
                :aria-label="$t('shortFormFeed.keywordAria')"
                @keyup.enter="addKeywordFromDraft"
              />
              <q-btn
                unelevated
                no-caps
                color="primary"
                :label="$t('common.add')"
                :disable="!keywordDraft.trim()"
                @click="addKeywordFromDraft"
              />
            </div>
            <div v-if="prefs.mutedKeywords.length" class="sff-chips q-mt-sm">
              <q-chip v-for="word in prefs.mutedKeywords" :key="word" removable @remove="removeMutedKeyword(word)">
                {{ word }}
              </q-chip>
            </div>
          </div>

          <div class="sff-dialog__actions">
            <q-btn flat no-caps :label="$t('shortFormFeed.resetFilters')" @click="resetFilters" />
            <q-btn unelevated no-caps color="primary" :label="$t('shortFormFeed.done')" v-close-popup />
          </div>
        </q-card-section>
      </q-card>
    </q-dialog>

    <q-dialog v-model="hiddenOpen">
      <q-card class="sff-dialog">
        <q-card-section class="sff-dialog__head">
          <div>
            <div class="text-h6">{{ $t('shortFormFeed.hiddenTitle') }}</div>
            <p class="sff-dialog__hint">{{ $t('shortFormFeed.hiddenHint', { count: hiddenEntries.length }) }}</p>
          </div>
          <q-btn flat dense round icon="close" :aria-label="$t('shortFormFeed.closeHiddenAria')" v-close-popup />
        </q-card-section>
        <q-card-section class="sff-dialog__body sff-hidden-list">
          <div v-if="!hiddenEntries.length" class="sff-field__hint">{{ $t('shortFormFeed.nothingHidden') }}</div>
          <article
            v-for="entry in visibleHiddenEntries"
            :key="entry.post._key + ':' + entry.reason"
            class="sff-hidden-item"
          >
            <div class="sff-hidden-item__head">
              <span>@{{ entry.post.author }}</span>
              <span class="sff-hidden-item__reason">{{ hiddenReasonLabel(entry.reason) }}</span>
            </div>
            <p class="sff-hidden-item__body">{{ hiddenPreview(entry.post) || $t('shortFormFeed.mediaPost') }}</p>
            <div class="sff-hidden-item__actions">
              <q-btn v-if="canRestore(entry)" flat dense no-caps size="sm" :label="$t('shortFormFeed.restore')" @click="restoreHidden(entry)" />
              <q-btn v-if="entry.reason === 'muted-keyword'" flat dense no-caps size="sm" :label="$t('shortFormFeed.editFilters')" @click="openFiltersFromHidden" />
            </div>
          </article>
          <p v-if="hiddenEntries.length > visibleHiddenEntries.length" class="sff-field__hint">
            {{ $t('shortFormFeed.hiddenLimitNote') }}
          </p>
        </q-card-section>
      </q-card>
    </q-dialog>
  </section>
</template>

<script>
import { defineAsyncComponent } from 'vue'
import { fetchFollowingNames } from 'src/services/chain/chainData'
import { fetchShortFormPoolPage } from 'src/services/shortForm/shortFormFeed'
import { getShortFormat, shortFormatList, shortPreview } from 'src/services/shortForm/shortForm'
import {
  SHORT_FORM_APPS,
  buildShortFormCircle,
  buildShortFormFeed,
  shortFormPostKey
} from 'src/services/shortForm/shortFormRank'
import {
  addKeyword as addKeywordPref,
  hidePost as hidePostPref,
  loadShortFormPrefs,
  markSeen,
  muteApp as muteAppPref,
  muteAuthor as muteAuthorPref,
  normalizeShortFormPrefs,
  removeKeyword as removeKeywordPref,
  resetShortFormPrefs,
  saveShortFormPrefs,
  shortFormPrefsKey,
  toggleFormat as toggleFormatPref,
  unhidePost,
  unmuteApp,
  unmuteAuthor
} from 'src/services/shortForm/shortFormPrefs'
import DataNotice from 'components/ui/DataNotice.vue'
import InfiniteScroll from 'components/ui/InfiniteScroll.vue'

const ShortFormCard = defineAsyncComponent(() => import('components/shortForm/ShortFormCard.vue'))
const POOL_LIMIT = 40
const DISPLAY_STEP = 40
const INITIAL_DISPLAY = 60
const HIDDEN_PREVIEW_LIMIT = 60
const SCROLL_PREFIX = 'shorts:feed:scroll:'

function readScroll (key) {
  try {
    const value = sessionStorage.getItem(key)
    return value === null ? null : Number(value)
  } catch {
    return null
  }
}

function writeScroll (key, value) {
  try {
    sessionStorage.setItem(key, String(value))
  } catch {
    // Scroll restoration is a nicety; storage can be unavailable.
  }
}

function clearScroll (key) {
  try {
    sessionStorage.removeItem(key)
  } catch {
    // Ignore.
  }
}

export default {
  name: 'ShortFormFeed',
  components: { DataNotice, InfiniteScroll, ShortFormCard },
  data () {
    return {
      formats: shortFormatList(),
      mode: 'discover',
      sort: 'best',
      prefs: normalizeShortFormPrefs({}),
      follows: [],
      followsLoaded: false,
      followsFor: '',
      pool: [],
      cursors: {},
      poolDone: false,
      displayLimit: INITIAL_DISPLAY,
      loading: true,
      loadingMore: false,
      error: '',
      settingsOpen: false,
      hiddenOpen: false,
      keywordDraft: ''
    }
  },
  computed: {
    loggedInUser () {
      return this.$hiveStore.user.username
    },
    modeOptions () {
      return [
        { label: this.$t('shortFormFeed.modeFollowing'), value: 'following' },
        { label: this.$t('shortFormFeed.modeDiscover'), value: 'discover' }
      ]
    },
    sortOptions () {
      return [
        { label: this.$t('shortFormFeed.sortBest'), value: 'best' },
        { label: this.$t('shortFormFeed.sortNewest'), value: 'new' }
      ]
    },
    selectedFormats () {
      return this.prefs.formats.length ? this.prefs.formats : this.formats.map(profile => profile.id)
    },
    poolForFormats () {
      const selected = new Set(this.selectedFormats)
      return this.pool.filter(post => selected.has(post._format))
    },
    feedResult () {
      return buildShortFormFeed(this.poolForFormats, {
        mode: this.mode,
        sort: this.sort,
        follows: this.follows,
        prefs: this.prefs,
        now: Date.now(),
        limit: this.displayLimit
      })
    },
    followingItems () {
      return this.feedResult.items
    },
    circleResult () {
      if (this.mode !== 'following' || this.followingItems.length >= 4) {
        return { items: [], hidden: [] }
      }
      return buildShortFormCircle(this.poolForFormats, {
        follows: this.follows,
        prefs: this.prefs,
        exclude: new Set(this.followingItems.map(item => item._key)),
        now: Date.now(),
        limit: 6
      })
    },
    circleItems () {
      return this.circleResult.items
    },
    showCircle () {
      return this.mode === 'following' && this.followingItems.length < 4 && this.circleItems.length > 0
    },
    items () {
      return this.followingItems.concat(this.circleItems)
    },
    canLoadMore () {
      return !this.poolDone || this.displayLimit < this.poolForFormats.length
    },
    hiddenEntries () {
      const seen = new Set()
      return this.feedResult.hidden
        .concat(this.circleResult.hidden)
        .filter(entry => {
          const key = (entry.post && entry.post._key ? entry.post._key : '') + ':' + entry.reason
          if (seen.has(key)) return false
          seen.add(key)
          return true
        })
    },
    visibleHiddenEntries () {
      return this.hiddenEntries.slice(0, HIDDEN_PREVIEW_LIMIT)
    },
    emptyMessage () {
      if (this.mode === 'following' && !this.loggedInUser) {
        return this.$t('shortFormFeed.emptyLogin')
      }
      if (this.mode === 'following' && !this.followsLoaded) {
        return this.$t('shortFormFeed.emptyLoadingFollows')
      }
      if (this.mode === 'following' && this.followsLoaded && !this.follows.length) {
        return this.$t('shortFormFeed.emptyNoFollows')
      }
      if (this.mode === 'following') {
        return this.$t('shortFormFeed.emptyNoRecent')
      }
      return this.$t('shortFormFeed.emptyNoMatches')
    },
    doneMessage () {
      if (this.mode === 'following' && this.followsLoaded && !this.follows.length) {
        return this.$t('shortFormFeed.doneNoFollows')
      }
      return this.$t('shortFormFeed.doneAllCaughtUp')
    }
  },
  watch: {
    loggedInUser: {
      immediate: true,
      handler (value) {
        this.loadPrefs(value)
        this.loadFollows(value)
      }
    }
  },
  mounted () {
    this.loadPool(true)
  },
  beforeUnmount () {
    this.saveScroll()
  },
  methods: {
    scrollKey () {
      return SCROLL_PREFIX + this.mode
    },
    saveScroll () {
      if (typeof window === 'undefined') return
      writeScroll(this.scrollKey(), window.scrollY || window.pageYOffset || 0)
    },
    restoreScroll () {
      if (typeof window === 'undefined') return
      const key = this.scrollKey()
      const value = readScroll(key)
      if (value === null || !Number.isFinite(value) || value <= 0) return
      clearScroll(key)
      window.scrollTo({ top: value, behavior: 'auto' })
    },
    loadPrefs (account) {
      const stored = loadShortFormPrefs(account || '')
      if (!account) {
        this.prefs = normalizeShortFormPrefs({ ...stored, mode: 'discover' })
        this.mode = 'discover'
        return
      }
      this.prefs = stored
      this.mode = stored.mode
    },
    savePrefs () {
      this.prefs = saveShortFormPrefs({ ...this.prefs, mode: this.mode }, this.loggedInUser || '')
    },
    async loadFollows (account) {
      const name = account || ''
      this.followsFor = name
      if (!name) {
        this.follows = []
        this.followsLoaded = true
        return
      }
      this.followsLoaded = false
      try {
        const names = await fetchFollowingNames(name)
        if (this.followsFor === name) this.follows = Array.isArray(names) ? names : []
      } catch {
        if (this.followsFor === name) this.follows = []
      } finally {
        if (this.followsFor === name) this.followsLoaded = true
      }
    },
    refresh () {
      this.loadFollows(this.loggedInUser || '')
      this.loadPool(true)
    },
    async loadPool (reset) {
      if (!reset && (this.loadingMore || this.poolDone)) return
      if (reset) {
        this.loading = true
        this.error = ''
        this.pool = []
        this.cursors = {}
        this.poolDone = false
        this.displayLimit = INITIAL_DISPLAY
      } else {
        this.loadingMore = true
      }
      try {
        const page = await fetchShortFormPoolPage({
          limit: POOL_LIMIT,
          sort: 'new',
          observer: this.loggedInUser || '',
          cursors: reset ? {} : this.cursors
        })
        const existing = new Set((reset ? [] : this.pool).map(post => shortFormPostKey(post)))
        const fresh = page.items.filter(post => {
          const key = shortFormPostKey(post)
          return key && !existing.has(key)
        })
        this.pool = (reset ? [] : this.pool).concat(fresh)
        this.cursors = page.cursors
        this.poolDone = page.done
        if (page.errors.length) {
          const labels = page.errors.map(entry => {
            const format = getShortFormat(entry.format)
            return format ? format.label : entry.format
          })
          if (!this.pool.length) {
            this.error = this.$t('shortFormFeed.loadFormatsError', { formats: labels.join(', ') })
          } else {
            this.$q.notify({ type: 'warning', message: this.$t('shortFormFeed.someFormatsFailed', { formats: labels.join(', ') }) })
          }
        }
      } catch (error) {
        this.error = error?.message || this.$t('shortFormFeed.poolLoadError')
      } finally {
        this.loading = false
        this.loadingMore = false
        if (reset) this.$nextTick(() => this.restoreScroll())
      }
    },
    async loadMore () {
      const hadMore = this.displayLimit < this.poolForFormats.length
      this.displayLimit += DISPLAY_STEP
      if (hadMore) return
      await this.loadPool(false)
    },
    onModeChange (value) {
      this.mode = value
      this.prefs = normalizeShortFormPrefs({ ...this.prefs, mode: value })
      this.savePrefs()
    },
    onFormatsChange (value) {
      this.prefs = normalizeShortFormPrefs({ ...this.prefs, formats: value })
      this.savePrefs()
    },
    formatFor (item) {
      return getShortFormat(item && item._format)
    },
    appLabel (id) {
      const known = SHORT_FORM_APPS[id]
      if (known) return known.label
      return String(id || '').replace(/[._-]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase())
    },
    openPost (item) {
      this.saveScroll()
      this.prefs = markSeen(this.prefs, item)
      this.savePrefs()
      const format = this.formatFor(item)
      if (!format) return
      this.$router.push({
        name: 'short-form-post',
        params: { formatId: format.id, author: item.author, permlink: item.permlink }
      })
    },
    updatePoolPost (post, mutate) {
      const key = shortFormPostKey(post)
      const index = this.pool.findIndex(item => shortFormPostKey(item) === key)
      if (index < 0) return
      const next = { ...this.pool[index] }
      mutate(next)
      this.pool.splice(index, 1, next)
    },
    onVoted ({ post, weight }) {
      this.updatePoolPost(post, next => {
        const value = Number(weight) || 0
        const stats = next.stats || (next.stats = {})
        const votes = Array.isArray(next.active_votes) ? next.active_votes.slice() : []
        const voter = String(this.loggedInUser || '').toLowerCase()
        const index = votes.findIndex(vote => String(vote && vote.voter || '').toLowerCase() === voter)
        const hadVote = index >= 0 || Boolean(next._voted)
        if (value === 0) {
          if (index >= 0) votes.splice(index, 1)
          if (Number.isFinite(Number(stats.total_votes)) && hadVote) {
            stats.total_votes = Math.max(0, Number(stats.total_votes) - 1)
          }
          next._voted = false
        } else {
          if (Number.isFinite(Number(stats.total_votes)) && !hadVote) {
            stats.total_votes = Number(stats.total_votes) + 1
          }
          next._voted = true
          const entry = {
            voter: this.loggedInUser,
            weight: Math.round(value * 100),
            percent: Math.round(value * 100),
            rshares: Math.round(value * 100)
          }
          if (index >= 0) votes.splice(index, 1, entry)
          else votes.push(entry)
        }
        next.active_votes = votes
      })
    },
    onReblogged ({ author, permlink }) {
      this.updatePoolPost({ author, permlink }, next => {
        const list = Array.isArray(next.reblogged_by) ? next.reblogged_by.slice() : []
        const voter = String(this.loggedInUser || '').toLowerCase()
        if (!list.some(name => String(name).toLowerCase() === voter)) list.push(this.loggedInUser)
        next.reblogged_by = list
      })
    },
    notifyUndo (message, undo) {
      this.$q.notify({
        type: 'positive',
        message,
        actions: [{ label: this.$t('shortFormFeed.undo'), color: 'white', handler: undo }]
      })
    },
    onMuteAuthor (author) {
      this.prefs = muteAuthorPref(this.prefs, author)
      this.savePrefs()
      this.notifyUndo(this.$t('shortFormFeed.mutedAuthorNotice', { author }), () => {
        this.prefs = unmuteAuthor(this.prefs, author)
        this.savePrefs()
      })
    },
    onMuteApp (appId) {
      this.prefs = muteAppPref(this.prefs, appId)
      this.savePrefs()
      this.notifyUndo(this.$t('shortFormFeed.mutedAppNotice', { app: this.appLabel(appId) }), () => {
        this.prefs = unmuteApp(this.prefs, appId)
        this.savePrefs()
      })
    },
    onHide (post) {
      this.prefs = hidePostPref(this.prefs, post)
      this.savePrefs()
      this.notifyUndo(this.$t('shortFormFeed.postHidden'), () => {
        this.prefs = unhidePost(this.prefs, post)
        this.savePrefs()
      })
    },
    toggleFormat (formatId) {
      this.prefs = toggleFormatPref(this.prefs, formatId)
      this.savePrefs()
    },
    addKeywordFromDraft () {
      const value = this.keywordDraft.trim()
      if (!value) return
      this.prefs = addKeywordPref(this.prefs, value)
      this.keywordDraft = ''
      this.savePrefs()
    },
    removeMutedKeyword (keyword) {
      this.prefs = removeKeywordPref(this.prefs, keyword)
      this.savePrefs()
    },
    removeMutedAuthor (author) {
      this.prefs = unmuteAuthor(this.prefs, author)
      this.savePrefs()
    },
    removeMutedApp (appId) {
      this.prefs = unmuteApp(this.prefs, appId)
      this.savePrefs()
    },
    resetFilters () {
      this.prefs = resetShortFormPrefs(undefined, shortFormPrefsKey(this.loggedInUser || ''))
      this.mode = this.loggedInUser ? this.prefs.mode : 'discover'
      this.keywordDraft = ''
      if (!this.loggedInUser) this.prefs = normalizeShortFormPrefs({ ...this.prefs, mode: 'discover' })
      this.savePrefs()
    },
    hiddenReasonLabel (reason) {
      const keys = {
        hidden: 'shortFormFeed.reasonHidden',
        'muted-author': 'shortFormFeed.reasonMutedAuthor',
        'muted-app': 'shortFormFeed.reasonMutedApp',
        'muted-keyword': 'shortFormFeed.reasonMutedKeyword',
        seen: 'shortFormFeed.reasonSeen',
        duplicate: 'shortFormFeed.reasonDuplicate',
        'game-app': 'shortFormFeed.reasonGameApp'
      }
      return this.$t(keys[reason] || 'shortFormFeed.reasonFiltered')
    },
    hiddenPreview (post) {
      return shortPreview(post && post.body, 120)
    },
    canRestore (entry) {
      return ['hidden', 'muted-author', 'muted-app', 'seen', 'game-app'].includes(entry.reason)
    },
    restoreHidden (entry) {
      const post = entry.post
      if (entry.reason === 'hidden') this.prefs = unhidePost(this.prefs, post)
      else if (entry.reason === 'muted-author') this.prefs = unmuteAuthor(this.prefs, post.author)
      else if (entry.reason === 'muted-app') this.prefs = unmuteApp(this.prefs, (post._app && post._app.id) || '')
      else if (entry.reason === 'seen') this.prefs = normalizeShortFormPrefs({ ...this.prefs, hideSeen: false })
      else if (entry.reason === 'game-app') this.prefs = normalizeShortFormPrefs({ ...this.prefs, hideGameApps: false })
      else return
      this.savePrefs()
    },
    openFiltersFromHidden () {
      this.hiddenOpen = false
      this.settingsOpen = true
    }
  }
}
</script>

<style scoped>
.sff {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  width: 100%;
  max-width: 820px;
  margin: 0 auto;
}

.sff-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.sff-sub {
  max-width: 74ch;
  margin: 0.35rem 0 0;
  color: var(--c-text-subtle);
  font-size: 0.9rem;
}

.sff-head__actions {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-wrap: wrap;
}

.sff-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
  padding: var(--space-2);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-overlay-weak);
}

.sff-toolbar__right {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.sff-format-menu {
  min-width: 220px;
}

.sff-note {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  padding: var(--space-3);
  border: 1px dashed var(--border-subtle);
  border-radius: var(--radius-card);
  color: var(--c-text-subtle);
  font-size: 0.86rem;
}

.sff-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}

.sff-circle {
  margin-top: var(--space-4);
  padding-top: var(--space-3);
  border-top: 1px solid var(--border-subtle);
}

.sff-circle__title {
  margin: 0;
  color: var(--c-text);
  font-size: 1rem;
}

.sff-circle__sub {
  margin: 0.2rem 0 var(--space-3);
  color: var(--c-text-faint);
  font-size: 0.8rem;
}

.sff-loading {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.sff-loading__row {
  border-radius: var(--radius-card);
}

.sff-end {
  margin: var(--space-3) 0 0;
  color: var(--c-text-faint);
  font-size: 0.8rem;
  text-align: center;
}

.sff-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-6) var(--space-4);
  border: 1px dashed var(--border-subtle);
  border-radius: var(--radius-card);
  color: var(--c-text-faint);
  text-align: center;
}

.sff-empty__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  justify-content: center;
}

.sff-hidden-link {
  display: flex;
  justify-content: center;
}

.sff-dialog {
  width: min(560px, 94vw);
  max-width: 94vw;
  background: var(--c-dialog);
  color: var(--c-text);
}

.sff-dialog__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  border-bottom: 1px solid var(--border-subtle);
}

.sff-dialog__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  max-height: min(70vh, 620px);
  overflow-y: auto;
}

.sff-dialog__hint {
  margin: 0.2rem 0 0;
  color: var(--c-text-faint);
  font-size: 0.8rem;
}

.sff-dialog__actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding-top: var(--space-2);
  border-top: 1px solid var(--border-subtle);
}

.sff-field {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.sff-field__label {
  color: var(--c-text-soft);
  font-size: 0.82rem;
  font-weight: 700;
}

.sff-field__hint {
  color: var(--c-text-faint);
  font-size: 0.78rem;
}

.sff-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}

.sff-keyword {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.sff-keyword :deep(.q-field) {
  flex: 1;
}

.sff-hidden-list {
  gap: var(--space-2);
}

.sff-hidden-item {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: var(--space-2);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
}

.sff-hidden-item__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  color: var(--c-text);
  font-size: 0.82rem;
  font-weight: 700;
}

.sff-hidden-item__reason {
  color: var(--c-warning);
  font-size: 0.72rem;
  font-weight: 600;
}

.sff-hidden-item__body {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: 0.8rem;
  line-height: 1.45;
}

.sff-hidden-item__actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-1);
}
</style>
