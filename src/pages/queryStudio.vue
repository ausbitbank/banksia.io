<template>
  <q-page class="query-studio">
    <div class="qs-shell">
      <header class="qs-hero">
        <p class="qs-eyebrow">{{ $t('queryStudio.eyebrow') }}</p>
        <h1 class="qs-title">{{ $t('queryStudio.title') }}</h1>
        <p class="qs-intro">{{ $t('queryStudio.intro') }}</p>
      </header>

      <section class="qs-panel" aria-labelledby="qs-examples-title">
        <h2 id="qs-examples-title" class="qs-panel-title">{{ $t('queryStudio.examplesTitle') }}</h2>
        <div class="qs-examples">
          <q-btn
            v-for="example in QUERY_EXAMPLES"
            :key="example.syntax"
            class="qs-example"
            flat
            no-caps
            :aria-label="$t('queryStudio.loadExampleAria', { syntax: example.syntax })"
            @click="loadExample(example)"
          >
            <span class="qs-example__label">{{ example.label }}</span>
            <code class="qs-example__syntax">{{ example.syntax }}</code>
          </q-btn>
        </div>
      </section>

      <div class="qs-workspace">
        <section class="qs-panel qs-builder" aria-labelledby="qs-builder-title">
          <h2 id="qs-builder-title" class="qs-panel-title">{{ $t('queryStudio.builderTitle') }}</h2>
          <div class="qs-form-grid">
            <div class="qs-field qs-field--wide">
              <q-select
                :model-value="form.entity"
                :options="entityOptions"
                :label="$t('queryStudio.entityLabel')"
                outlined
                dense
                emit-value
                map-options
                @update:model-value="onEntityChange"
              />
            </div>

            <template v-if="form.entity === 'posts'">
              <div class="qs-field">
                <q-input
                  :model-value="form.author"
                  :label="$t('queryStudio.authorLabel')"
                  :placeholder="$t('queryStudio.placeholderExample', { example: 'ausbitbank' })"
                  outlined
                  dense
                  clearable
                  @update:model-value="setField('author', $event)"
                />
              </div>
              <div class="qs-field">
                <q-input
                  :model-value="form.permlink"
                  :label="$t('queryStudio.permlinkLabel')"
                  :placeholder="$t('queryStudio.permlinkPlaceholder')"
                  outlined
                  dense
                  clearable
                  @update:model-value="setField('permlink', $event)"
                />
              </div>
              <div class="qs-field">
                <q-input
                  :model-value="form.tag"
                  :label="$t('queryStudio.tagLabel')"
                  :placeholder="$t('queryStudio.placeholderExample', { example: 'hive' })"
                  outlined
                  dense
                  clearable
                  @update:model-value="setField('tag', $event)"
                />
              </div>
              <div class="qs-field">
                <q-input
                  :model-value="form.community"
                  :label="$t('queryStudio.communityLabel')"
                  :placeholder="$t('queryStudio.placeholderExample', { example: 'hive-123456' })"
                  outlined
                  dense
                  clearable
                  @update:model-value="setField('community', $event)"
                />
              </div>
              <div v-if="postSortOptions.length" class="qs-field">
                <q-select
                  :model-value="form.postSort"
                  :options="postSortOptions"
                  :label="$t('queryStudio.sortLabel')"
                  outlined
                  dense
                  emit-value
                  map-options
                  @update:model-value="setField('postSort', $event)"
                />
              </div>
              <p class="qs-field-hint qs-field--wide">
                {{ $t('queryStudio.postsHint') }}
              </p>
            </template>

            <template v-else-if="form.entity === 'account'">
              <div class="qs-field qs-field--wide">
                <q-input
                  :model-value="form.accountName"
                  :label="$t('queryStudio.accountNameLabel')"
                  :placeholder="$t('queryStudio.placeholderExample', { example: 'ausbitbank' })"
                  outlined
                  dense
                  clearable
                  @update:model-value="setField('accountName', $event)"
                />
              </div>
            </template>

            <template v-else-if="form.entity === 'accounts'">
              <div class="qs-field qs-field--wide">
                <q-input
                  :model-value="form.accountQuery"
                  :label="$t('queryStudio.accountPrefixLabel')"
                  :placeholder="$t('queryStudio.placeholderExample', { example: 'aus' })"
                  outlined
                  dense
                  clearable
                  @update:model-value="setField('accountQuery', $event)"
                />
              </div>
              <p class="qs-field-hint qs-field--wide">
                {{ $t('queryStudio.accountsHint') }}
              </p>
            </template>

            <template v-else-if="form.entity === 'communities'">
              <div class="qs-field">
                <q-input
                  :model-value="form.communitiesQuery"
                  :label="$t('queryStudio.searchTextLabel')"
                  :placeholder="$t('queryStudio.searchTextPlaceholder')"
                  outlined
                  dense
                  clearable
                  @update:model-value="setField('communitiesQuery', $event)"
                />
              </div>
              <div class="qs-field">
                <q-select
                  :model-value="form.communitiesSort"
                  :options="communitySortOptions"
                  :label="$t('queryStudio.sortLabel')"
                  outlined
                  dense
                  emit-value
                  map-options
                  @update:model-value="setField('communitiesSort', $event)"
                />
              </div>
            </template>

            <template v-else-if="form.entity === 'community'">
              <div class="qs-field qs-field--wide">
                <q-input
                  :model-value="form.communityName"
                  :label="$t('queryStudio.communityNameLabel')"
                  :placeholder="$t('queryStudio.placeholderExample', { example: 'hive-123456' })"
                  outlined
                  dense
                  clearable
                  @update:model-value="setField('communityName', $event)"
                />
              </div>
            </template>

            <template v-else-if="form.entity === 'proposals'">
              <div class="qs-field">
                <q-select
                  :model-value="form.proposalStatus"
                  :options="proposalStatusOptions"
                  :label="$t('queryStudio.statusLabel')"
                  outlined
                  dense
                  emit-value
                  map-options
                  @update:model-value="setField('proposalStatus', $event)"
                />
              </div>
              <div class="qs-field">
                <q-select
                  :model-value="form.proposalSort"
                  :options="proposalSortOptions"
                  :label="$t('queryStudio.sortLabel')"
                  outlined
                  dense
                  emit-value
                  map-options
                  @update:model-value="setField('proposalSort', $event)"
                />
              </div>
            </template>

            <template v-else-if="form.entity === 'witnesses'">
              <p class="qs-field-hint qs-field--wide">
                {{ $t('queryStudio.witnessesHint') }}
              </p>
            </template>

            <template v-else-if="form.entity === 'network'">
              <p class="qs-field-hint qs-field--wide">
                {{ $t('queryStudio.networkHint') }}
              </p>
            </template>

            <template v-else-if="form.entity === 'block'">
              <div class="qs-field qs-field--wide">
                <q-input
                  :model-value="form.blockNumber"
                  :label="$t('queryStudio.blockNumberLabel')"
                  :placeholder="$t('queryStudio.placeholderExample', { example: '100000000' })"
                  type="number"
                  inputmode="numeric"
                  min="1"
                  step="1"
                  outlined
                  dense
                  clearable
                  @update:model-value="setField('blockNumber', $event)"
                />
              </div>
            </template>

            <div class="qs-field">
              <q-input
                :model-value="form.limit"
                :label="$t('queryStudio.limitLabel')"
                type="number"
                inputmode="numeric"
                min="1"
                max="50"
                step="1"
                outlined
                dense
                @update:model-value="setField('limit', $event)"
              />
            </div>
            <div class="qs-field">
              <q-input
                :model-value="form.cursor"
                :label="$t('queryStudio.cursorLabel')"
                :placeholder="$t('queryStudio.cursorPlaceholder')"
                outlined
                dense
                clearable
                input-class="qs-mono-input"
                @update:model-value="setField('cursor', $event)"
              />
            </div>
          </div>

          <p v-if="formError" class="qs-alert qs-alert--error" role="alert">
            <q-icon name="error_outline" size="18px" aria-hidden="true" />
            <span>{{ formError }}</span>
          </p>
        </section>

        <div class="qs-right">
          <section class="qs-panel" aria-labelledby="qs-syntax-title">
            <h2 id="qs-syntax-title" class="qs-panel-title">{{ $t('queryStudio.syntaxTitle') }}</h2>
            <q-input
              :model-value="syntaxDraft"
              type="textarea"
              :label="$t('queryStudio.queryLabel')"
              autogrow
              outlined
              dense
              input-class="qs-syntax-input"
              :error="Boolean(syntaxError)"
              :aria-label="$t('queryStudio.querySyntaxAria')"
              @update:model-value="onSyntaxInput"
            />
            <p v-if="syntaxError" class="qs-alert qs-alert--error" role="alert">
              <q-icon name="error_outline" size="18px" aria-hidden="true" />
              <span>{{ syntaxError }}</span>
            </p>
            <p class="qs-field-hint">
              {{ $t('queryStudio.syntaxHintBefore') }}<code class="qs-code qs-code--inline">from &lt;entity&gt; [where key=value ...] [sort=field desc] [limit N] [cursor token]</code>{{ $t('queryStudio.syntaxHintAfter') }}
            </p>

            <div class="qs-preview" aria-live="polite">
              <span class="qs-label">{{ $t('queryStudio.normalizedPreview') }}</span>
              <code v-if="normalizedPreview" class="qs-code">{{ normalizedPreview }}</code>
              <span v-else class="qs-muted">{{ $t('queryStudio.normalizedPreviewEmpty') }}</span>
            </div>

            <div class="qs-actions qs-run-row">
              <q-btn
                color="primary"
                no-caps
                icon="play_arrow"
                :label="$t('queryStudio.runQuery')"
                :loading="busy"
                :disable="!activeQuery || busy"
                @click="runQuery()"
              />
              <span class="qs-muted">{{ $t('queryStudio.readOnlyNote') }}</span>
            </div>

            <div class="qs-share">
              <q-input
                :model-value="shareUrl"
                :label="$t('queryStudio.shareUrlLabel')"
                outlined
                dense
                readonly
                class="qs-share__input"
                input-class="qs-mono-input"
                :aria-label="$t('queryStudio.shareUrlAria')"
              />
              <q-btn
                outline
                no-caps
                color="primary"
                icon="link"
                :label="$t('queryStudio.copyShareUrl')"
                :disable="!shareUrl"
                @click="copyText(shareUrl, $t('queryStudio.shareUrlLabel'))"
              />
            </div>
            <p class="qs-field-hint">
              {{ $t('queryStudio.shareUrlHint') }}
            </p>
            <p v-if="shareNotice" class="qs-alert qs-alert--warning" role="status">
              <q-icon name="info" size="18px" aria-hidden="true" />
              <span>{{ shareNotice }}</span>
            </p>
            <p v-if="copyNote" class="qs-alert qs-alert--info" role="status" aria-live="polite">
              <q-icon name="check_circle_outline" size="18px" aria-hidden="true" />
              <span>{{ copyNote }}</span>
            </p>
            <p v-if="actionError" class="qs-alert qs-alert--error" role="alert">
              <q-icon name="error_outline" size="18px" aria-hidden="true" />
              <span>{{ actionError }}</span>
            </p>
          </section>

          <section class="qs-panel qs-results" aria-labelledby="qs-results-title">
            <div class="qs-results__head">
              <h2 id="qs-results-title" class="qs-panel-title">{{ $t('queryStudio.resultsTitle') }}</h2>
              <div v-if="result" class="qs-meta">
                <span class="qs-meta__item">{{ $t('queryStudio.rowCount', { count: rowCount }) }}</span>
                <span class="qs-badge" :class="sourceMeta.className">
                  <q-icon :name="sourceMeta.icon" size="14px" aria-hidden="true" />
                  {{ sourceMeta.label }}
                </span>
                <span v-if="sourceMeta.detail" class="qs-meta__item">{{ sourceMeta.detail }}</span>
                <span v-if="fetchedLabel" class="qs-meta__item">{{ $t('queryStudio.fetchedAt', { time: fetchedLabel }) }}</span>
                <code v-if="result.etag" class="qs-etag" :title="$t('queryStudio.etagTitle', { etag: result.etag })">{{ result.etag }}</code>
              </div>
            </div>

            <p v-if="isStale" class="qs-alert qs-alert--warning" role="status">
              <q-icon name="history" size="18px" aria-hidden="true" />
              <span>{{ $t('queryStudio.staleWarning') }}</span>
            </p>
            <p v-if="result && result.degraded" class="qs-alert qs-alert--warning" role="alert">
              <q-icon name="warning_amber" size="18px" aria-hidden="true" />
              <span>{{ result.warning || $t('queryStudio.fallbackWarning') }}</span>
            </p>

            <div v-if="busy" class="qs-loading" role="status" aria-live="polite">
              <q-spinner color="primary" size="22px" aria-hidden="true" />
              <span>{{ $t('queryStudio.runningQuery') }}</span>
            </div>

            <div v-else-if="runError" class="qs-state" role="alert">
              <q-icon name="cloud_off" size="30px" aria-hidden="true" />
              <p class="qs-state__text">{{ runError }}</p>
              <q-btn
                v-if="activeQuery"
                flat
                no-caps
                color="primary"
                icon="refresh"
                :label="$t('common.retry')"
                @click="runQuery()"
              />
            </div>

            <div v-else-if="!result" class="qs-state">
              <q-icon name="travel_explore" size="30px" aria-hidden="true" />
              <p class="qs-state__text">{{ $t('queryStudio.emptyState') }}</p>
            </div>

            <div v-else-if="!hasRows" class="qs-state" role="status">
              <q-icon name="search_off" size="30px" aria-hidden="true" />
              <p class="qs-state__text">{{ $t('queryStudio.noRows') }}</p>
            </div>

            <template v-else>
              <div class="qs-actions qs-export" role="group" :aria-label="$t('queryStudio.exportResultsAria')">
                <q-btn
                  flat
                  no-caps
                  color="primary"
                  icon="content_copy"
                  :label="$t('queryStudio.copyJson')"
                  @click="copyText(exportJson, 'JSON')"
                />
                <q-btn
                  flat
                  no-caps
                  color="primary"
                  icon="download"
                  :label="$t('queryStudio.downloadJson')"
                  @click="downloadJson"
                />
                <q-btn
                  flat
                  no-caps
                  color="primary"
                  icon="content_copy"
                  :label="$t('queryStudio.copyCsv')"
                  @click="copyText(exportCsv, 'CSV')"
                />
                <q-btn
                  flat
                  no-caps
                  color="primary"
                  icon="download"
                  :label="$t('queryStudio.downloadCsv')"
                  @click="downloadCsv"
                />
              </div>

              <div class="qs-table-wrap" tabindex="0" role="region" :aria-label="$t('queryStudio.queryResultsAria')">
                <table class="qs-table">
                  <caption class="qs-sr-only">
                    {{ $t('queryStudio.resultsFor') }} <code>{{ lastRunSyntax }}</code>
                  </caption>
                  <thead>
                    <tr>
                      <th v-for="column in resultColumns" :key="column" scope="col">{{ column }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(row, rowIndex) in result.rows" :key="rowIndex">
                      <td v-for="column in resultColumns" :key="column">{{ formatCell(row[column]) }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div v-if="result.cursor" class="qs-actions qs-next">
                <q-btn
                  outline
                  no-caps
                  color="primary"
                  icon="chevron_right"
                  :label="$t('queryStudio.nextPage')"
                  :disable="busy"
                  @click="nextPage"
                />
                <span class="qs-muted">{{ $t('queryStudio.nextPageHint') }}</span>
              </div>
              <p v-if="lastRunSyntax" class="qs-run-label">
                {{ $t('queryStudio.lastRun') }} <code class="qs-code qs-code--inline">{{ lastRunSyntax }}</code>
              </p>
            </template>
          </section>
        </div>
      </div>

      <footer class="qs-foot">
        <p class="qs-field-hint">{{ $t('queryStudio.footerNote') }}</p>
      </footer>
    </div>
  </q-page>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { formatDate, t } from 'src/i18n'
import { setPageMeta } from 'src/utils/pageMeta'
import {
  QUERY_EXAMPLES,
  buildQueryShareParams,
  executeQuery,
  normalizeQuery,
  parseQueryShareParams,
  stringifyQuery,
  toCsv,
  toJson,
  validateQuery
} from 'src/services/query/queryStudio'

const entityOptions = computed(() => [
  { label: t('queryStudio.entityPosts'), value: 'posts' },
  { label: t('queryStudio.entityAccount'), value: 'account' },
  { label: t('queryStudio.entityAccountLookup'), value: 'accounts' },
  { label: t('queryStudio.entityCommunities'), value: 'communities' },
  { label: t('queryStudio.entityCommunity'), value: 'community' },
  { label: t('queryStudio.entityProposals'), value: 'proposals' },
  { label: t('queryStudio.entityWitnesses'), value: 'witnesses' },
  { label: t('queryStudio.entityNetwork'), value: 'network' },
  { label: t('queryStudio.entityBlock'), value: 'block' }
])

function rankedPostSortOptions () {
  return [
    { label: t('queryStudio.sortTrending'), value: 'trending' },
    { label: t('queryStudio.sortCreated'), value: 'created' },
    { label: t('queryStudio.sortHot'), value: 'hot' },
    { label: t('queryStudio.sortPromoted'), value: 'promoted' }
  ]
}

function accountPostSortOptions () {
  return [
    { label: t('queryStudio.sortBlog'), value: 'blog' },
    { label: t('queryStudio.sortFeed'), value: 'feed' },
    { label: t('queryStudio.sortComments'), value: 'comments' },
    { label: t('queryStudio.sortReblogs'), value: 'reblogs' },
    { label: t('queryStudio.sortPosts'), value: 'posts' },
    { label: t('queryStudio.sortReplies'), value: 'replies' }
  ]
}

const communitySortOptions = computed(() => [
  { label: t('queryStudio.sortRank'), value: 'rank' },
  { label: t('queryStudio.sortNew'), value: 'new' },
  { label: t('queryStudio.sortSubscribers'), value: 'subs' }
])

const proposalStatusOptions = computed(() => [
  { label: t('queryStudio.statusAll'), value: 'all' },
  { label: t('queryStudio.statusActive'), value: 'active' },
  { label: t('queryStudio.statusInactive'), value: 'inactive' },
  { label: t('queryStudio.statusExpired'), value: 'expired' }
])

const proposalSortOptions = computed(() => [
  { label: t('queryStudio.proposalSortTotalVotes'), value: 'total_votes' },
  { label: t('queryStudio.proposalSortStartDate'), value: 'start_date' },
  { label: t('queryStudio.proposalSortEndDate'), value: 'end_date' },
  { label: t('queryStudio.proposalSortCreator'), value: 'creator' }
])

const DEFAULT_SYNTAX = 'from posts sort=created desc limit 5'

const form = reactive({
  entity: 'posts',
  author: '',
  permlink: '',
  tag: '',
  community: '',
  postSort: 'created',
  accountName: '',
  accountQuery: '',
  communitiesQuery: '',
  communitiesSort: 'rank',
  communityName: '',
  proposalStatus: 'all',
  proposalSort: 'total_votes',
  blockNumber: '',
  limit: '5',
  cursor: ''
})

const syntaxDraft = ref(DEFAULT_SYNTAX)
const syntaxError = ref('')
const formError = ref('')
const activeQuery = ref(normalizeQuery(DEFAULT_SYNTAX))
const result = ref(null)
const lastRunQuery = ref(null)
const lastRunKey = ref('')
const lastRunSyntax = ref('')
const busy = ref(false)
const runError = ref('')
const shareNotice = ref('')
const copyNote = ref('')
const actionError = ref('')
let copyTimer = null
let runSequence = 0

function trimOrUndefined (value) {
  const text = String(value ?? '').trim()
  return text === '' ? undefined : text
}

function postSortOptionsFor (author, permlink) {
  if (trimOrUndefined(permlink)) return []
  return trimOrUndefined(author) ? accountPostSortOptions() : rankedPostSortOptions()
}

const postSortOptions = computed(() => postSortOptionsFor(form.author, form.permlink))

function ensurePostSort () {
  if (trimOrUndefined(form.permlink)) return
  const options = postSortOptionsFor(form.author, form.permlink)
  if (!options.some(option => option.value === form.postSort)) {
    form.postSort = trimOrUndefined(form.author) ? 'blog' : 'created'
  }
}

function formQueryInput () {
  const entity = form.entity
  const filters = {}
  if (entity === 'posts') {
    const author = trimOrUndefined(form.author)
    const permlink = trimOrUndefined(form.permlink)
    const tag = trimOrUndefined(form.tag)
    const community = trimOrUndefined(form.community)
    if (author !== undefined) filters.author = author
    if (permlink !== undefined) filters.permlink = permlink
    if (tag !== undefined) filters.tag = tag
    if (community !== undefined) filters.community = community
    if (permlink === undefined) filters.sort = form.postSort
  } else if (entity === 'account') {
    const name = trimOrUndefined(form.accountName)
    if (name !== undefined) filters.name = name
  } else if (entity === 'accounts') {
    const query = trimOrUndefined(form.accountQuery)
    if (query !== undefined) filters.query = query
  } else if (entity === 'communities') {
    const query = trimOrUndefined(form.communitiesQuery)
    if (query !== undefined) filters.query = query
    filters.sort = form.communitiesSort
  } else if (entity === 'community') {
    const name = trimOrUndefined(form.communityName)
    if (name !== undefined) filters.name = name
  } else if (entity === 'proposals') {
    filters.status = form.proposalStatus
    filters.sort = form.proposalSort
  } else if (entity === 'witnesses') {
    filters.sort = 'votes'
  } else if (entity === 'block') {
    const number = trimOrUndefined(form.blockNumber)
    if (number !== undefined) filters.number = number
  }
  const cursor = trimOrUndefined(form.cursor)
  const input = {
    entity,
    filters,
    limit: trimOrUndefined(form.limit) ?? ''
  }
  if (cursor !== undefined) input.cursor = cursor
  return input
}

function applyQueryToForm (query) {
  const filters = query.filters
  form.entity = query.entity
  form.limit = String(query.limit)
  form.cursor = query.cursor || ''
  if (query.entity === 'posts') {
    form.author = filters.author || ''
    form.permlink = filters.permlink || ''
    form.tag = filters.tag || ''
    form.community = filters.community || ''
    if (filters.permlink) {
      form.postSort = trimOrUndefined(filters.author) ? 'blog' : 'created'
    } else if (filters.author) {
      form.postSort = filters.sort || 'blog'
    } else {
      form.postSort = filters.sort || 'created'
    }
  } else if (query.entity === 'account') {
    form.accountName = filters.name || ''
  } else if (query.entity === 'accounts') {
    form.accountQuery = filters.query || ''
  } else if (query.entity === 'communities') {
    form.communitiesQuery = filters.query || ''
    form.communitiesSort = filters.sort || 'rank'
  } else if (query.entity === 'community') {
    form.communityName = filters.name || ''
  } else if (query.entity === 'proposals') {
    form.proposalStatus = filters.status || 'all'
    form.proposalSort = filters.sort || 'total_votes'
  } else if (query.entity === 'block') {
    form.blockNumber = String(filters.number ?? '')
  }
}

function syncFromForm () {
  try {
    const query = normalizeQuery(formQueryInput())
    formError.value = ''
    syntaxError.value = ''
    runError.value = ''
    activeQuery.value = query
    syntaxDraft.value = stringifyQuery(query)
    return query
  } catch (error) {
    activeQuery.value = null
    formError.value = error instanceof Error ? error.message : t('queryStudio.invalidQuery')
    return null
  }
}

function setField (key, value) {
  form[key] = value ?? ''
  if (key !== 'cursor') form.cursor = ''
  if (key === 'author' || key === 'permlink') ensurePostSort()
  shareNotice.value = ''
  syncFromForm()
}

function onEntityChange (value) {
  form.entity = value
  form.cursor = ''
  shareNotice.value = ''
  if (value === 'posts') ensurePostSort()
  syncFromForm()
}

function onSyntaxInput (value) {
  const text = value ?? ''
  syntaxDraft.value = text
  shareNotice.value = ''
  const validation = validateQuery(text)
  if (!validation.ok) {
    syntaxError.value = validation.errors[0] || t('queryStudio.invalidQuerySyntax')
    activeQuery.value = null
    return
  }
  syntaxError.value = ''
  formError.value = ''
  runError.value = ''
  activeQuery.value = validation.query
  applyQueryToForm(validation.query)
}

function loadExample (example) {
  syntaxDraft.value = example.syntax
  onSyntaxInput(example.syntax)
}

const normalizedPreview = computed(() => {
  if (!activeQuery.value) return ''
  return stringifyQuery(activeQuery.value)
})

const queryKey = query => JSON.stringify(query)

const isStale = computed(() => {
  if (!result.value) return false
  if (!activeQuery.value) return true
  return queryKey(activeQuery.value) !== lastRunKey.value
})

const rowCount = computed(() => result.value?.rows?.length || 0)
const hasRows = computed(() => rowCount.value > 0)

const resultColumns = computed(() => {
  const rows = result.value?.rows
  if (!Array.isArray(rows) || rows.length === 0) return []
  const columns = []
  const seen = new Set()
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue
    for (const key of Object.keys(row)) {
      if (!seen.has(key)) {
        seen.add(key)
        columns.push(key)
      }
    }
  }
  return columns
})

const sourceMeta = computed(() => {
  const source = result.value?.source
  if (source === 'cache') {
    return {
      label: t('queryStudio.sourceCacheHit'),
      detail: t('queryStudio.sourceCacheHitDetail'),
      className: 'qs-badge--cache',
      icon: 'bolt'
    }
  }
  if (source === 'fallback') {
    return {
      label: t('queryStudio.sourceFallback'),
      detail: t('queryStudio.sourceFallbackDetail'),
      className: 'qs-badge--fallback',
      icon: 'warning_amber'
    }
  }
  if (source === 'network') {
    return {
      label: t('queryStudio.sourceNetwork'),
      detail: t('queryStudio.sourceNetworkDetail'),
      className: 'qs-badge--network',
      icon: 'public'
    }
  }
  return {
    label: source || t('queryStudio.sourceUnknown'),
    detail: '',
    className: '',
    icon: 'help_outline'
  }
})

function formatTimestamp (value) {
  if (typeof value !== 'string' || !value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : formatDate(date)
}

const fetchedLabel = computed(() => formatTimestamp(result.value?.fetchedAt))

function formatCell (value) {
  if (value === null || value === undefined) return '—'
  if (Array.isArray(value)) return value.length ? value.join(', ') : '—'
  if (typeof value === 'object') return JSON.stringify(value)
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (value === '') return '—'
  return String(value)
}

const shareUrl = computed(() => {
  if (!activeQuery.value) return ''
  const queryString = new URLSearchParams(buildQueryShareParams(activeQuery.value)).toString()
  if (typeof window === 'undefined' || !window.location) {
    return `/developers/query?${queryString}`
  }
  const origin = window.location.origin && window.location.origin !== 'null' ? window.location.origin : ''
  return `${origin}/developers/query?${queryString}`
})

const exportJson = computed(() => {
  if (!hasRows.value) return ''
  return toJson(result.value)
})

const exportCsv = computed(() => {
  if (!hasRows.value) return ''
  return toCsv(result.value)
})

async function runQuery (overrideQuery = null) {
  if (busy.value) return
  const input = overrideQuery || activeQuery.value
  if (!input) return
  let query
  try {
    query = normalizeQuery(input)
  } catch (error) {
    activeQuery.value = null
    syntaxError.value = error instanceof Error ? error.message : t('queryStudio.invalidQuery')
    return
  }
  const sequence = ++runSequence
  const key = queryKey(query)
  const querySyntax = stringifyQuery(query)
  busy.value = true
  runError.value = ''
  actionError.value = ''
  copyNote.value = ''
  result.value = null
  lastRunQuery.value = query
  lastRunKey.value = key
  lastRunSyntax.value = querySyntax
  try {
    const response = await executeQuery(query)
    if (sequence !== runSequence) return
    result.value = response
  } catch (error) {
    if (sequence !== runSequence) return
    runError.value = error instanceof Error ? error.message : t('queryStudio.queryFailed')
  } finally {
    if (sequence === runSequence) busy.value = false
  }
}

async function nextPage () {
  if (busy.value || !result.value?.cursor || !lastRunQuery.value) return
  let nextQuery
  try {
    nextQuery = normalizeQuery({ ...lastRunQuery.value, cursor: result.value.cursor })
  } catch (error) {
    runError.value = error instanceof Error ? error.message : t('queryStudio.nextPageCursorInvalid')
    return
  }
  applyQueryToForm(nextQuery)
  syntaxDraft.value = stringifyQuery(nextQuery)
  syntaxError.value = ''
  formError.value = ''
  activeQuery.value = nextQuery
  await runQuery(nextQuery)
}

async function copyText (text, label) {
  actionError.value = ''
  if (!text) return
  if (typeof navigator === 'undefined' || !navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
    actionError.value = t('queryStudio.clipboardUnavailable')
    return
  }
  try {
    await navigator.clipboard.writeText(text)
    copyNote.value = t('queryStudio.copiedToClipboard', { label })
    clearTimeout(copyTimer)
    copyTimer = setTimeout(() => {
      copyNote.value = ''
      copyTimer = null
    }, 2500)
  } catch {
    actionError.value = t('queryStudio.clipboardWriteFailed')
  }
}

function exportFilename (extension) {
  const entity = lastRunQuery.value?.entity || activeQuery.value?.entity || 'query'
  return `hive-query-${entity}.${extension}`
}

function downloadText (filename, mime, text) {
  actionError.value = ''
  if (!text) return
  if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    actionError.value = t('queryStudio.downloadsUnavailable')
    return
  }
  try {
    const blob = new Blob([text], { type: mime })
    const href = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = href
    anchor.download = filename
    anchor.rel = 'noopener'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    setTimeout(() => URL.revokeObjectURL(href), 0)
  } catch {
    actionError.value = t('queryStudio.downloadFailed')
  }
}

function downloadJson () {
  downloadText(exportFilename('json'), 'application/json;charset=utf-8', exportJson.value)
}

function downloadCsv () {
  downloadText(exportFilename('csv'), 'text/csv;charset=utf-8', exportCsv.value)
}

onMounted(() => {
  setPageMeta({
    title: t('queryStudio.pageTitle'),
    description: t('queryStudio.pageDescription'),
    url: '/developers/query'
  })
  if (typeof window === 'undefined' || !window.location?.search) return
  try {
    const shared = parseQueryShareParams(window.location.search)
    activeQuery.value = shared
    applyQueryToForm(shared)
    syntaxDraft.value = stringifyQuery(shared)
    syntaxError.value = ''
    formError.value = ''
  } catch {
    shareNotice.value = t('queryStudio.shareNoticeInvalid')
  }
})

onBeforeUnmount(() => {
  runSequence += 1
  clearTimeout(copyTimer)
})
</script>

<style scoped>
.query-studio {
  background: var(--c-bg);
  color: var(--c-text);
  min-height: 100%;
}

.qs-shell {
  max-width: 1180px;
  margin: 0 auto;
  padding: 28px clamp(16px, 4vw, 40px) 56px;
  display: flex;
  flex-direction: column;
  gap: var(--space-5, 1.5rem);
}

.qs-hero {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.qs-eyebrow {
  margin: 0;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--c-accent-soft);
}

.qs-title {
  margin: 0;
  font-family: var(--font-display, var(--font-title, inherit));
  font-size: var(--font-page-title, clamp(2rem, 4vw, 2.8rem));
  line-height: 1.1;
  color: var(--c-text-strong);
}

.qs-intro {
  margin: 0;
  max-width: 74ch;
  color: var(--c-text-muted);
  line-height: 1.6;
}

.qs-panel {
  background: var(--c-card);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  box-shadow: var(--c-shadow-card);
  padding: clamp(16px, 2.5vw, 24px);
  min-width: 0;
}

.qs-panel-title {
  margin: 0 0 12px;
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--c-text-strong);
}

.qs-examples {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.qs-example {
  background: var(--c-surface-1);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
  padding: 8px 12px;
  color: var(--c-text);
  text-transform: none;
}

.qs-example :deep(.q-btn__content) {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  text-align: left;
}

.qs-example__label {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--c-text-strong);
}

.qs-example__syntax {
  font-family: var(--font-mono, monospace);
  font-size: 0.75rem;
  color: var(--c-text-muted);
  overflow-wrap: anywhere;
}

.qs-workspace {
  display: grid;
  grid-template-columns: minmax(260px, 0.85fr) minmax(0, 1.35fr);
  gap: var(--space-4, 1rem);
  align-items: start;
}

.qs-right {
  display: flex;
  flex-direction: column;
  gap: var(--space-4, 1rem);
  min-width: 0;
}

.qs-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.qs-field {
  min-width: 0;
}

.qs-field--wide {
  grid-column: 1 / -1;
}

.qs-field-hint {
  margin: 6px 0 0;
  font-size: 0.82rem;
  line-height: 1.5;
  color: var(--c-text-muted);
}

.qs-label {
  display: block;
  font-size: 0.75rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--c-text-muted);
  margin-bottom: 6px;
}

.qs-code {
  display: block;
  background: var(--c-code-bg);
  color: var(--c-code-text);
  border: 1px solid var(--c-code-border);
  border-radius: var(--radius-sm);
  padding: 10px 12px;
  font-family: var(--font-mono, monospace);
  font-size: 0.82rem;
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.qs-code--inline {
  display: inline;
  padding: 2px 5px;
  font-size: 0.8rem;
}

.qs-muted {
  font-size: 0.82rem;
  color: var(--c-text-muted);
}

.qs-preview {
  margin-top: 12px;
}

.qs-run-row {
  margin-top: 12px;
}

.qs-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.qs-share {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  margin-top: 14px;
}

.qs-share__input {
  flex: 1 1 auto;
  min-width: 0;
}

:deep(.qs-mono-input),
:deep(.qs-syntax-input) {
  font-family: var(--font-mono, monospace);
  font-size: 0.85rem;
}

.qs-alert {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  margin: 10px 0 0;
  padding: 10px 12px;
  border: 1px solid var(--c-border-strong);
  border-radius: var(--radius-sm);
  font-size: 0.85rem;
  line-height: 1.5;
}

.qs-alert--error {
  color: var(--c-negative);
  background: var(--c-negative-soft);
  border-color: var(--c-negative);
}

.qs-alert--warning {
  color: var(--c-warning);
  background: var(--c-warning-soft);
  border-color: var(--c-warning);
}

.qs-alert--info {
  color: var(--c-positive);
  background: var(--c-positive-soft);
  border-color: var(--c-positive);
}

.qs-results__head {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
}

.qs-results__head .qs-panel-title {
  margin: 0;
}

.qs-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 10px;
  align-items: center;
  font-size: 0.82rem;
  color: var(--c-text-muted);
}

.qs-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border: 1px solid var(--c-border-strong);
  border-radius: var(--radius-pill);
  background: var(--c-surface-1);
  color: var(--c-text-strong);
  font-size: 0.75rem;
  font-weight: 700;
}

.qs-badge--cache {
  color: var(--c-primary);
  background: var(--c-primary-soft);
  border-color: var(--c-primary);
}

.qs-badge--network {
  color: var(--c-positive);
  background: var(--c-positive-soft);
  border-color: var(--c-positive);
}

.qs-badge--fallback {
  color: var(--c-warning);
  background: var(--c-warning-soft);
  border-color: var(--c-warning);
}

.qs-etag {
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-mono, monospace);
  font-size: 0.72rem;
  color: var(--c-text-muted);
}

.qs-loading {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 22px 0;
  color: var(--c-text-muted);
  font-size: 0.9rem;
}

.qs-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 28px 12px;
  text-align: center;
  color: var(--c-text-muted);
}

.qs-state__text {
  margin: 0;
  max-width: 52ch;
  font-size: 0.9rem;
  line-height: 1.55;
}

.qs-export {
  margin-top: 12px;
}

.qs-table-wrap {
  margin-top: 12px;
  overflow-x: auto;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
  background: var(--c-surface);
}

.qs-table-wrap:focus-visible {
  outline: 2px solid var(--c-focus);
  outline-offset: 2px;
}

.qs-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.84rem;
}

.qs-table th {
  padding: 9px 12px;
  text-align: left;
  white-space: nowrap;
  font-weight: 700;
  color: var(--c-text-strong);
  background: var(--c-surface-2);
  border-bottom: 1px solid var(--c-border);
}

.qs-table td {
  padding: 8px 12px;
  vertical-align: top;
  max-width: 340px;
  color: var(--c-text);
  border-bottom: 1px solid var(--c-border-subtle);
  overflow-wrap: anywhere;
}

.qs-table tbody tr:last-child td {
  border-bottom: none;
}

.qs-table tbody tr:hover {
  background: var(--c-surface-1);
}

.qs-next {
  margin-top: 14px;
}

.qs-run-label {
  margin: 12px 0 0;
  font-size: 0.8rem;
  color: var(--c-text-muted);
}

.qs-foot {
  color: var(--c-text-muted);
}

.qs-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 900px) {
  .qs-workspace {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 560px) {
  .qs-form-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .qs-share {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
