<template>
  <q-page class="rev-page">
    <div class="rev-wrap">
      <div class="rev-nav">
        <q-btn flat dense no-caps icon="arrow_back" :label="$t('revisionsPage.backTo', { noun: contentNoun })" :to="postLink" />
        <q-space />
        <q-btn
          flat
          dense
          no-caps
          icon="refresh"
          :label="$t('revisionsPage.refresh')"
          :loading="loading"
          :disable="loading"
          @click="load(true)"
        />
      </div>

      <div v-if="error" class="rev-state rev-state--error" role="alert">
        <q-icon name="error_outline" size="36px" aria-hidden="true" />
        <h1>{{ error.title }}</h1>
        <p>{{ error.message }}</p>
        <div class="rev-state__actions">
          <q-btn unelevated no-caps color="primary" :label="$t('revisionsPage.backTo', { noun: contentNoun })" :to="postLink" />
          <q-btn outline no-caps color="primary" icon="refresh" :label="$t('common.retry')" @click="load(true)" />
        </div>
      </div>

      <template v-else>
        <header class="rev-head">
          <p class="rev-kicker">{{ $t('revisionsPage.kicker') }}</p>
          <h1 class="rev-title">
            {{ $t('revisionsPage.title') }} <span class="rev-title__of">{{ $t('revisionsPage.titleOf') }}</span>
            {{ post ? postTitle : '@' + author + '/' + permlink }}
          </h1>
          <p class="rev-sub">
            {{ $t('revisionsPage.sub', { noun: contentNoun }) }}
          </p>

          <div v-if="history && history.versions.length" class="rev-summary" role="status">
            <span class="rev-summary__item">
              <q-icon name="history" size="15px" aria-hidden="true" />
              {{ versionCountLabel }}
            </span>
            <span class="rev-summary__dot" aria-hidden="true">·</span>
            <span class="rev-summary__item">{{ editsCountLabel }}</span>
            <span class="rev-summary__dot" aria-hidden="true">·</span>
            <span class="rev-summary__item">{{ $t('revisionsPage.latest') }} <time :datetime="latestTimestamp">{{ latestLabel }}</time></span>
            <span class="rev-chip" :class="'rev-chip--' + summaryState.tone">
              <q-icon :name="summaryState.icon" size="15px" aria-hidden="true" />
              {{ summaryState.text }}
            </span>
          </div>
          <p v-if="history && history.truncated" class="rev-truncated">
            {{ $t('revisionsPage.truncated') }}
          </p>
          <p v-if="refreshError" class="rev-refresh-error" role="alert">{{ refreshError }}</p>
        </header>

        <div
          v-if="loading && !history"
          class="rev-skeleton"
          role="status"
          aria-busy="true"
          :aria-label="$t('revisionsPage.loadingAria')"
        >
          <div class="rev-skeleton__top">
            <q-skeleton type="text" width="58%" />
            <q-skeleton type="text" width="36%" />
          </div>
          <div v-for="n in 4" :key="n" class="rev-skeleton__card">
            <q-skeleton type="text" width="20%" />
            <q-skeleton type="text" width="74%" />
            <q-skeleton type="text" width="46%" />
          </div>
        </div>

        <div v-else-if="history && !history.versions.length" class="rev-state">
          <q-icon name="history" size="38px" aria-hidden="true" />
          <h2>{{ $t('revisionsPage.noEditsTitle', { noun: contentNoun }) }}</h2>
          <p v-if="history.totalOperations > 0">
            {{ $t('revisionsPage.noEditsActivity', { noun: contentNoun }) }}
          </p>
          <p v-else>
            {{ $t('revisionsPage.noEditsLag', { noun: contentNoun }) }}
          </p>
          <div class="rev-state__actions">
            <q-btn unelevated no-caps color="primary" :label="$t('revisionsPage.readCurrent', { noun: contentNoun })" :to="postLink" />
            <q-btn
              outline
              no-caps
              color="primary"
              icon="refresh"
              :label="$t('revisionsPage.refresh')"
              :loading="loading"
              @click="load(true)"
            />
          </div>
        </div>

        <ol v-else-if="history" class="rev-list">
          <li v-for="item in timeline" :key="item.version" class="rev-item">
            <article class="rev-card" :class="{ 'rev-card--latest': item.isLatest && verified }">
              <div class="rev-card__head">
                <div class="rev-card__heading">
                  <span class="rev-version">v{{ item.version }}</span>
                  <h2 class="rev-card__title">{{ revisionHeading(item) }}</h2>
                </div>
                <div class="rev-chips">
                  <span v-if="item.isLatest && verified" class="rev-chip rev-chip--verified">
                    <q-icon name="verified" size="15px" aria-hidden="true" />
                    {{ $t('revisionsPage.matchesCurrent', { noun: contentNoun }) }}
                  </span>
                  <span v-else-if="item.isLatest" class="rev-chip rev-chip--neutral">{{ $t('revisionsPage.latestIndexed') }}</span>
                </div>
              </div>

              <p class="rev-card__meta">
                <time :datetime="item.timestamp">{{ formatTimestamp(item.timestamp) }}</time>
                <span class="rev-card__sep" aria-hidden="true">·</span>
                {{ $t('revisionsPage.block') }}
                <router-link :to="blockLink(item.block)" class="rev-link">{{ formatBlock(item.block) }}</router-link>
                <span v-if="item.isFirst" class="rev-fact">{{ $t('revisionsPage.originalVersion') }}</span>
                <span v-else-if="item.titleChanged" class="rev-fact">{{ $t('revisionsPage.factTitleChanged') }}</span>
                <span v-else-if="item.metadataChanged" class="rev-fact">{{ $t('revisionsPage.factMetadataChanged') }}</span>
                <span v-else-if="!item.bodyChanged" class="rev-fact">{{ $t('revisionsPage.factNoTextChange') }}</span>
              </p>

              <p v-if="item.editReason" class="rev-reason">
                <span>{{ $t('revisionsPage.editorNote') }}</span> {{ item.editReason }}
              </p>

              <div class="rev-card__actions">
                <router-link :to="versionLink(item.version)" class="rev-view">
                  <span>{{ item.isFirst ? $t('revisionsPage.readOriginal') : $t('revisionsPage.readVersion') }}</span>
                  <q-icon name="open_in_new" size="16px" aria-hidden="true" />
                </router-link>

                <template v-if="!item.isFirst">
                  <button
                    type="button"
                    class="rev-toggle"
                    :aria-expanded="isExpanded(item.version) ? 'true' : 'false'"
                    :aria-controls="diffId(item.version)"
                    @click="toggleDiff(item.version)"
                  >
                    <q-icon
                      :name="isExpanded(item.version) ? 'expand_less' : 'expand_more'"
                      size="17px"
                      aria-hidden="true"
                    />
                    {{ isExpanded(item.version) ? $t('revisionsPage.hideChanges') : $t('revisionsPage.showChanges') }}
                  </button>
                  <span v-if="itemDiff(item.version)" class="rev-diff-summary" aria-hidden="true">
                    <span class="rev-diff-summary__add">+{{ itemDiff(item.version).added }}</span>
                    <span class="rev-diff-summary__del">−{{ itemDiff(item.version).removed }}</span>
                  </span>
                </template>
              </div>

              <div
                v-if="!item.isFirst && isExpanded(item.version)"
                :id="diffId(item.version)"
                class="rev-diff"
              >
                <div
                  v-if="itemDiff(item.version)"
                  class="rev-diff__lines"
                  role="group"
                  :aria-label="$t('revisionsPage.diffAria')"
                >
                  <template v-for="(line, lineIndex) in itemDiff(item.version).lines" :key="lineIndex">
                    <div v-if="line.op === 'gap'" class="rev-diff__gap">
                      {{ $t('revisionsPage.unchangedLines', { count: line.count }) }}
                    </div>
                    <div v-else class="rev-diff__line" :class="'rev-diff__line--' + line.op">
                      <span class="rev-diff__mark" aria-hidden="true">{{ diffMark(line.op) }}</span>
                      <code class="rev-diff__text">{{ line.text }}</code>
                      <span v-if="line.op !== 'equal'" class="sr-only">
                        {{ line.op === 'add' ? $t('revisionsPage.addedLine') : $t('revisionsPage.removedLine') }}
                      </span>
                    </div>
                  </template>
                </div>
                <p v-else class="rev-diff__error">
                  {{ $t('revisionsPage.diffUnavailable') }}
                  <router-link :to="versionLink(item.version)" class="rev-link">{{ $t('revisionsPage.readVersion') }}</router-link>.
                </p>
              </div>
            </article>
          </li>
        </ol>
      </template>
    </div>
  </q-page>
</template>

<script>
import { formatNumber, t } from 'src/i18n'
import dayjs from 'src/utils/dayjs'
import { setPageMeta, stripHtml as stripHtmlForMeta, BASE_URL } from 'src/utils/pageMeta'
import { fetchPostContent } from 'src/services/chain/chainData'
import {
  fetchRevisionHistory,
  buildRevisions,
  computeRevisionDiff,
  revisionHistoryErrorMessage
} from 'src/services/hive/revisions'

export default {
  name: 'revisions-view',
  data () {
    return {
      author: this.$route.params.author || '',
      permlink: this.$route.params.permlink || '',
      post: null,
      isComment: false,
      history: null,
      loading: false,
      error: null,
      refreshError: '',
      expanded: {},
      diffs: {},
      requestToken: 0
    }
  },
  computed: {
    contentNoun () {
      return this.isComment ? t('revisionsPage.comment') : t('revisionsPage.post')
    },
    postTitle () {
      return stripHtmlForMeta((this.post && this.post.title) || '', 120) || this.permlink || t('revisionsPage.postFallback')
    },
    postLink () {
      return { name: 'post', params: { author: this.author, permlink: this.permlink } }
    },
    timeline () {
      const versions = (this.history && this.history.versions) || []
      return versions.map((version, index) => ({
        ...version,
        isFirst: index === 0,
        isLatest: index === versions.length - 1
      })).reverse()
    },
    verified () {
      const verification = this.history && this.history.verification
      return Boolean(verification && verification.checked && verification.matches)
    },
    summaryState () {
      const verification = (this.history && this.history.verification) || {}
      if (verification.checked && verification.matches) {
        return { icon: 'verified', text: t('revisionsPage.verifiedAgainst', { noun: this.contentNoun }), tone: 'verified' }
      }
      if (verification.checked && !verification.matches) {
        return { icon: 'warning_amber', text: t('revisionsPage.historyIncomplete'), tone: 'warn' }
      }
      return { icon: 'info', text: t('revisionsPage.notChecked', { noun: this.contentNoun }), tone: 'neutral' }
    },
    versionCountLabel () {
      const count = (this.history && this.history.versions && this.history.versions.length) || 0
      return t('revisionsPage.revisionsCount', { count })
    },
    editsCountLabel () {
      const count = (this.history && this.history.versions && this.history.versions.length) || 0
      const edits = Math.max(0, count - 1)
      return t('revisionsPage.editsCount', { count: edits })
    },
    latestTimestamp () {
      const versions = (this.history && this.history.versions) || []
      return versions.length ? versions[versions.length - 1].timestamp : ''
    },
    latestLabel () {
      return this.latestTimestamp ? this.formatTimestamp(this.latestTimestamp) : '—'
    }
  },
  watch: {
    '$route.path' () {
      this.init()
    }
  },
  mounted () {
    this.init()
  },
  methods: {
    init () {
      this.author = this.$route.params.author || ''
      this.permlink = this.$route.params.permlink || ''
      this.post = null
      this.isComment = false
      this.history = null
      this.loading = false
      this.error = null
      this.refreshError = ''
      this.expanded = {}
      this.diffs = {}
      const token = ++this.requestToken
      this.updateMeta(`@${this.author}/${this.permlink}`)
      this.load(false, token)
    },
    updateMeta (title) {
      setPageMeta({
        title: title
          ? t('revisionsPage.metaTitleWithSubject', { title })
          : (this.isComment ? t('revisionsPage.metaCommentTitle') : t('revisionsPage.metaPostTitle')),
        description: t('revisionsPage.metaDescription', { author: this.author, permlink: this.permlink }),
        url: `${BASE_URL}/@${this.author}/${this.permlink}/revisions`,
        noindex: true
      })
    },
    async load (force = false, token = ++this.requestToken) {
      if (!this.author || !this.permlink) {
        this.error = {
          title: t('revisionsPage.contentUnavailableTitle'),
          message: t('revisionsPage.missingAuthorMessage')
        }
        this.loading = false
        return
      }
      this.loading = true
      this.refreshError = ''
      try {
        const [postResult, historyResult] = await Promise.allSettled([
          fetchPostContent(this.author, this.permlink, { force }),
          fetchRevisionHistory(this.author, this.permlink, { force })
        ])
        if (token !== this.requestToken) return
        if (postResult.status === 'rejected') {
          this.history = null
          this.error = {
            title: t('revisionsPage.contentUnavailableTitle'),
            message: t('revisionsPage.contentLoadFailed')
          }
          return
        }
        const post = postResult.value
        this.post = post
        this.isComment = Boolean(post && post.parent_author)
        this.updateMeta(stripHtmlForMeta((post && post.title) || '', 120) || `@${this.author}/${this.permlink}`)
        if (historyResult.status === 'rejected') {
          this.handleLoadError(historyResult.reason)
          return
        }
        const raw = historyResult.value
        const history = {
          ...buildRevisions(raw.operations, {
            expectedBody: post.body,
            expectedTitle: post.title,
            totalOperations: raw.totalOperations,
            truncated: raw.truncated,
            author: this.author,
            permlink: this.permlink
          }),
          fetchedAt: raw.fetchedAt
        }
        this.applyHistory(history)
      } catch (error) {
        if (token !== this.requestToken) return
        this.handleLoadError(error)
      } finally {
        if (token === this.requestToken) this.loading = false
      }
    },
    handleLoadError (error) {
      const message = revisionHistoryErrorMessage(error)
      if (this.history) {
        this.refreshError = message
        return
      }
      this.error = { title: t('revisionsPage.historyUnavailable'), message }
    },
    applyHistory (history) {
      this.error = null
      this.refreshError = ''
      this.history = history
      this.expanded = {}
      this.diffs = {}
      const versions = history.versions || []
      const latest = versions[versions.length - 1]
      if (latest && latest.version > 1) {
        this.expanded = { [latest.version]: true }
        this.ensureDiff(latest.version)
      }
    },
    ensureDiff (version) {
      if (this.diffs[version]) return
      const versions = (this.history && this.history.versions) || []
      const index = versions.findIndex(item => item.version === version)
      if (index <= 0) return
      this.diffs = {
        ...this.diffs,
        [version]: computeRevisionDiff(versions[index - 1].body, versions[index].body)
      }
    },
    itemDiff (version) {
      return this.diffs[version] || null
    },
    isExpanded (version) {
      return Boolean(this.expanded[version])
    },
    toggleDiff (version) {
      if (!this.expanded[version]) this.ensureDiff(version)
      this.expanded = { ...this.expanded, [version]: !this.expanded[version] }
    },
    revisionHeading (item) {
      if (item.isFirst) return t('revisionsPage.originalVersion')
      if (item.titleChanged) return item.title ? t('revisionsPage.headingTitleChanged') : t('revisionsPage.headingTitleRemoved')
      if (item.bodyChanged) return t('revisionsPage.headingContentEdited')
      if (item.metadataChanged) return t('revisionsPage.headingMetadataChanged')
      return t('revisionsPage.headingRevisionRecorded')
    },
    diffId (version) {
      return `revision-diff-${version}`
    },
    diffMark (op) {
      if (op === 'add') return '+'
      if (op === 'remove') return '−'
      return ' '
    },
    blockLink (block) {
      return { name: 'block-short', params: { blockNum: String(block) } }
    },
    versionLink (version) {
      return {
        name: 'post-revision',
        params: { author: this.author, permlink: this.permlink, version: String(version) }
      }
    },
    formatBlock (block) {
      const value = Number(block)
      return Number.isFinite(value) ? formatNumber(value) : String(block || '')
    },
    formatTimestamp (timestamp) {
      if (!timestamp) return ''
      return dayjs.utc(timestamp).format('D MMM YYYY, HH:mm') + ' UTC'
    }
  }
}
</script>

<style scoped>
.rev-page {
  padding: var(--space-4) 0 var(--space-8);
}

.rev-wrap {
  width: min(920px, calc(100% - 32px));
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.rev-nav {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.rev-head {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.rev-kicker {
  margin: 0;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  font-size: var(--fs-2xs);
  font-weight: 600;
  color: var(--c-text-muted);
}

.rev-title {
  margin: 0;
  font-size: clamp(1.65rem, 4vw, 2.3rem);
  line-height: 1.15;
  color: var(--c-text);
  overflow-wrap: anywhere;
}

.rev-title__of {
  color: var(--c-text-muted);
  font-weight: 400;
}

.rev-sub {
  margin: 0;
  max-width: 68ch;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.6;
}

.rev-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  margin-top: var(--space-1);
  font-size: var(--fs-xs);
  color: var(--c-text-muted);
}

.rev-summary__item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.rev-summary__dot {
  color: var(--c-text-faint);
}

.rev-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border: 1px solid var(--border-subtle);
  border-radius: 999px;
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.4;
  white-space: nowrap;
}

.rev-chip--verified {
  color: var(--c-positive);
  border-color: color-mix(in srgb, var(--c-positive) 38%, transparent);
  background: color-mix(in srgb, var(--c-positive) 10%, transparent);
}

.rev-chip--warn {
  color: var(--c-warning);
  border-color: color-mix(in srgb, var(--c-warning) 40%, transparent);
  background: color-mix(in srgb, var(--c-warning) 10%, transparent);
}

.rev-truncated {
  margin: 0;
  color: var(--c-warning);
  font-size: var(--fs-xs);
}

.rev-refresh-error {
  margin: 0;
  color: var(--c-negative);
  font-size: var(--fs-xs);
}

.rev-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.rev-item {
  min-width: 0;
}

.rev-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  padding: var(--space-4);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.rev-card--latest {
  border-left: 3px solid var(--c-primary);
}

.rev-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.rev-card__heading {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}

.rev-version {
  display: inline-block;
  padding: 1px 6px;
  border: 1px solid color-mix(in srgb, var(--c-primary) 35%, transparent);
  border-radius: 6px;
  background: color-mix(in srgb, var(--c-primary) 9%, transparent);
  color: var(--c-primary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--fs-2xs);
  font-weight: 700;
  line-height: 1.5;
}

.rev-card__title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-lg);
  font-weight: 600;
  line-height: 1.3;
}

.rev-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.rev-card__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 8px;
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.rev-card__sep {
  color: var(--c-text-faint);
}

.rev-fact {
  display: inline-flex;
  padding: 1px 6px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--c-text) 5%, transparent);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}

.rev-link {
  color: var(--c-link);
  text-decoration: underline;
  text-underline-offset: 2px;
  overflow-wrap: anywhere;
}

.rev-link:hover {
  color: var(--c-link-hover);
}

.rev-link:focus-visible {
  outline: 2px solid var(--c-focus);
  outline-offset: 2px;
  border-radius: 2px;
}

.rev-reason {
  margin: 0;
  padding: 6px 9px;
  border-left: 2px solid color-mix(in srgb, var(--c-primary) 55%, transparent);
  border-radius: 0 6px 6px 0;
  background: color-mix(in srgb, var(--c-primary) 6%, transparent);
  color: var(--c-text);
  font-size: var(--fs-xs);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.rev-reason span {
  color: var(--c-text-muted);
  font-weight: 600;
}

.rev-card__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  margin-top: 2px;
}

.rev-view {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--c-link);
  font-size: var(--fs-sm);
  font-weight: 600;
  text-decoration: none;
  border-bottom: 1px solid transparent;
}

.rev-view:hover {
  color: var(--c-link-hover);
  border-bottom-color: currentColor;
}

.rev-view:focus-visible {
  outline: 2px solid var(--c-focus);
  outline-offset: 2px;
  border-radius: 2px;
}

.rev-toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border: 1px solid var(--border-subtle);
  border-radius: 999px;
  background: transparent;
  color: var(--c-text-muted);
  font: inherit;
  font-size: var(--fs-xs);
  line-height: 1.4;
  cursor: pointer;
}

.rev-toggle:hover {
  color: var(--c-text);
  border-color: color-mix(in srgb, var(--c-link) 45%, transparent);
  background: color-mix(in srgb, var(--c-link) 7%, transparent);
}

.rev-toggle:focus-visible {
  outline: 2px solid var(--c-focus);
  outline-offset: 2px;
}

.rev-diff-summary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--fs-2xs);
}

.rev-diff-summary__add {
  color: var(--c-positive);
}

.rev-diff-summary__del {
  color: var(--c-negative);
}

.rev-diff {
  min-width: 0;
  padding-top: var(--space-2);
  border-top: 1px solid var(--border-subtle);
}

.rev-diff__lines {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.rev-diff__line {
  display: grid;
  grid-template-columns: 1.35rem minmax(0, 1fr);
  column-gap: 6px;
  align-items: start;
  min-height: 1.55em;
  padding: 1px 8px 1px 4px;
  border-radius: 2px;
}

.rev-diff__line--add {
  background: color-mix(in srgb, var(--c-positive) 12%, transparent);
}

.rev-diff__line--remove {
  background: color-mix(in srgb, var(--c-negative) 12%, transparent);
}

.rev-diff__mark {
  color: var(--c-text-faint);
  font-weight: 600;
  text-align: center;
  user-select: none;
}

.rev-diff__line--add .rev-diff__mark {
  color: var(--c-positive);
}

.rev-diff__line--remove .rev-diff__mark {
  color: var(--c-negative);
}

.rev-diff__text {
  font: inherit;
  color: var(--c-text);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.rev-diff__gap {
  margin: 4px 0;
  padding: 2px 8px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-align: center;
}

.rev-diff__error {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.rev-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-6) var(--space-4);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  text-align: center;
}

.rev-state > .q-icon {
  color: var(--c-text-muted);
}

.rev-state--error {
  border-color: color-mix(in srgb, var(--c-negative) 32%, transparent);
}

.rev-state--error > .q-icon {
  color: var(--c-negative);
}

.rev-state h1,
.rev-state h2 {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-xl);
  line-height: 1.25;
}

.rev-state p {
  margin: 0;
  max-width: 52ch;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.6;
}

.rev-state__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-top: var(--space-2);
}

.rev-skeleton {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.rev-skeleton__top,
.rev-skeleton__card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: var(--space-4);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

@media (max-width: 640px) {
  .rev-wrap {
    width: calc(100% - 24px);
  }

  .rev-card,
  .rev-skeleton__top,
  .rev-skeleton__card {
    padding: var(--space-3);
  }

  .rev-card__title {
    font-size: var(--fs-md);
  }

  .rev-diff__lines {
    font-size: var(--fs-2xs);
  }
}
</style>
