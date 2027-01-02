<template>
  <q-page class="embed-builder">
    <div class="eb-shell">
      <header class="eb-head">
        <p class="eb-kicker">{{ $t('embedBuilder.eyebrow') }}</p>
        <h1 class="eb-title">{{ $t('embedBuilder.title') }}</h1>
        <p class="eb-lede">
          {{ $t('embedBuilder.intro') }}
        </p>
      </header>

      <div class="eb-grid">
        <q-card flat bordered class="eb-card">
          <q-card-section>
            <h2 class="eb-section-title">{{ $t('embedBuilder.chooseTitle') }}</h2>
            <p class="eb-note">
              {{ $t('embedBuilder.chooseNote') }}
            </p>

            <div class="eb-fields">
              <q-select
                v-model="embedType"
                outlined
                dense
                emit-value
                map-options
                :label="$t('embedBuilder.embedTypeLabel')"
                :options="typeOptions"
              />

              <template v-if="embedType === 'post'">
                <q-input
                  v-model="author"
                  outlined
                  dense
                  :label="$t('embedBuilder.authorAccount')"
                  placeholder="alice"
                  maxlength="16"
                  :hint="$t('embedBuilder.accountHint')"
                />
                <q-input
                  v-model="permlink"
                  outlined
                  dense
                  :label="$t('embedBuilder.postPermlink')"
                  placeholder="hello-world"
                  maxlength="255"
                  :hint="$t('embedBuilder.permlinkHint')"
                />
              </template>

              <q-input
                v-else-if="embedType === 'account'"
                v-model="account"
                outlined
                dense
                :label="$t('embedBuilder.accountName')"
                placeholder="alice"
                maxlength="16"
                :hint="$t('embedBuilder.accountHint')"
              />

              <q-input
                v-else-if="embedType === 'block'"
                v-model="blockNum"
                outlined
                dense
                :label="$t('embedBuilder.blockNumberLabel')"
                placeholder="100000000"
                inputmode="numeric"
                maxlength="10"
                :hint="$t('embedBuilder.blockHint')"
              />

              <p v-else class="eb-note">
                {{ $t('embedBuilder.marketNote') }}
              </p>

              <div class="eb-options">
                <q-select
                  v-model="theme"
                  outlined
                  dense
                  emit-value
                  map-options
                  :label="$t('embedBuilder.themeLabel')"
                  :options="themeOptions"
                />
                <q-checkbox v-model="compact" :label="$t('embedBuilder.compactCard')" class="eb-check" />
              </div>

              <p v-if="validationMessage" class="eb-error" role="alert">
                {{ validationMessage }}
              </p>
            </div>
          </q-card-section>
        </q-card>

        <q-card flat bordered class="eb-card">
          <q-card-section>
            <div class="eb-head-row">
              <h2 class="eb-section-title">{{ $t('embedBuilder.urlPreview') }}</h2>
              <q-btn
                no-caps
                flat
                dense
                color="primary"
                :icon="copiedKind === 'url' ? 'check' : 'content_copy'"
                :label="copiedKind === 'url' ? $t('embedBuilder.copied') : $t('embedBuilder.copyUrl')"
                :disable="!embedUrl"
                @click="copy('url')"
              />
            </div>
            <pre class="eb-pre"><code>{{ embedUrl || $t('embedBuilder.invalidUrlFallback') }}</code></pre>
          </q-card-section>

          <q-separator />

          <q-card-section>
            <div class="eb-head-row">
              <h2 class="eb-section-title">{{ $t('embedBuilder.iframeSnippet') }}</h2>
              <q-btn
                no-caps
                flat
                dense
                color="primary"
                :icon="copiedKind === 'iframe' ? 'check' : 'content_copy'"
                :label="copiedKind === 'iframe' ? $t('embedBuilder.copied') : $t('embedBuilder.copyIframe')"
                :disable="!iframeSnippet"
                @click="copy('iframe')"
              />
            </div>
            <pre class="eb-pre"><code>{{ iframeSnippet || $t('embedBuilder.noSnippet') }}</code></pre>
            <p class="eb-note">
              {{ $t('embedBuilder.iframeNote') }}
            </p>
          </q-card-section>

          <q-separator />

          <q-card-section>
            <div class="eb-head-row">
              <h2 class="eb-section-title">{{ $t('embedBuilder.oembedEndpoint') }}</h2>
              <q-btn
                no-caps
                flat
                dense
                color="primary"
                :icon="copiedKind === 'oembed' ? 'check' : 'content_copy'"
                :label="copiedKind === 'oembed' ? $t('embedBuilder.copied') : $t('embedBuilder.copyOembedUrl')"
                :disable="!oEmbedUrl"
                @click="copy('oembed')"
              />
            </div>
            <pre class="eb-pre"><code>{{ oEmbedUrl || (embedType === 'market' ? $t('embedBuilder.marketOembedOnly') : $t('embedBuilder.noOembedUrl')) }}</code></pre>
            <p class="eb-note">
              {{ $t('embedBuilder.oembedNoteBefore') }}
              <code>type: "rich"</code> {{ $t('embedBuilder.oembedNoteMiddle') }} <code>html</code> {{ $t('embedBuilder.oembedNoteAfter') }}
            </p>
          </q-card-section>
        </q-card>
      </div>

      <p v-if="copyMessage" class="eb-copy" role="status" aria-live="polite">{{ copyMessage }}</p>

      <section class="eb-card eb-docs" aria-labelledby="eb-docs-title">
        <h2 id="eb-docs-title" class="eb-section-title">{{ $t('embedBuilder.readOnlyTitle') }}</h2>
        <p class="eb-note">
          {{ $t('embedBuilder.readOnlyBody') }}
        </p>
        <ul class="eb-list">
          <li>{{ $t('embedBuilder.readOnlyItem1') }}</li>
          <li>{{ $t('embedBuilder.readOnlyItem2') }}</li>
          <li>{{ $t('embedBuilder.readOnlyItem3') }}</li>
          <li>{{ $t('embedBuilder.readOnlyItem4') }}</li>
          <li>{{ $t('embedBuilder.readOnlyItem5') }}</li>
        </ul>
        <h3 class="eb-subtitle">{{ $t('embedBuilder.endpoints') }}</h3>
        <ul class="eb-list">
          <li><code>GET /embed/v1/post/@author/permlink</code></li>
          <li><code>GET /embed/v1/account/:account</code></li>
          <li><code>GET /embed/v1/block/:blockNum</code></li>
          <li><code>GET /embed/v1/market</code></li>
          <li><code>GET /oembed?url=...</code></li>
        </ul>
        <p class="eb-note">
          {{ $t('embedBuilder.themeNoteBefore') }} <code>?theme=dark</code> {{ $t('embedBuilder.themeNoteAfterDark') }} <code>?compact=1</code>
          {{ $t('embedBuilder.themeNoteAfterCompact') }}
        </p>
      </section>
    </div>
  </q-page>
</template>

<script>
import { copyToClipboard } from 'quasar'
import { BASE_URL } from 'src/config/brand'
import { setPageMeta } from 'src/utils/pageMeta'
import { isValidAccountName } from 'src/services/hive/hiveNames'

const PERMLINK_RE = /^[a-z0-9][a-z0-9-]{0,254}$/
const BLOCK_RE = /^[1-9][0-9]{0,9}$/

function cleanAccount (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function validAccount (value) {
  const account = cleanAccount(value)
  return isValidAccountName(account) && !account.includes('--')
}

function cleanPermlink (value) {
  return String(value || '').trim().toLowerCase()
}

function validPermlink (value) {
  const permlink = cleanPermlink(value)
  return PERMLINK_RE.test(permlink) && !permlink.endsWith('-')
}

function cleanBlock (value) {
  return String(value || '').trim()
}

function validBlock (value) {
  const block = cleanBlock(value)
  if (!BLOCK_RE.test(block)) return false
  const number = Number(block)
  return Number.isSafeInteger(number) && number > 0 && number <= 0xffffffff
}

export default {
  name: 'EmbedBuilderPage',
  data () {
    return {
      origin: BASE_URL,
      embedType: 'post',
      author: 'hiveio',
      permlink: 'hive-5-celebrating-our-5th-anniversary-as-hive',
      account: 'hiveio',
      blockNum: '100000000',
      theme: 'light',
      compact: false,
      copiedKind: '',
      copyMessage: '',
      copyTimer: null
    }
  },
  computed: {
    typeOptions () {
      return [
        { label: this.$t('embedBuilder.typePost'), value: 'post' },
        { label: this.$t('embedBuilder.typeAccount'), value: 'account' },
        { label: this.$t('embedBuilder.typeBlock'), value: 'block' },
        { label: this.$t('embedBuilder.typeMarket'), value: 'market' }
      ]
    },
    themeOptions () {
      return [
        { label: this.$t('embedBuilder.themeLight'), value: 'light' },
        { label: this.$t('embedBuilder.themeDark'), value: 'dark' }
      ]
    },
    authorName () {
      return cleanAccount(this.author)
    },
    permlinkName () {
      return cleanPermlink(this.permlink)
    },
    accountName () {
      return cleanAccount(this.account)
    },
    blockNumber () {
      return cleanBlock(this.blockNum)
    },
    targetPath () {
      if (this.embedType === 'post') {
        if (!validAccount(this.authorName) || !validPermlink(this.permlinkName)) return ''
        return '/embed/v1/post/@' + this.authorName + '/' + this.permlinkName
      }
      if (this.embedType === 'account') {
        if (!validAccount(this.accountName)) return ''
        return '/embed/v1/account/' + this.accountName
      }
      if (this.embedType === 'block') {
        if (!validBlock(this.blockNumber)) return ''
        return '/embed/v1/block/' + Number(this.blockNumber)
      }
      if (this.embedType === 'market') return '/embed/v1/market'
      return ''
    },
    validationMessage () {
      if (this.embedType === 'post') {
        if (!validAccount(this.authorName)) {
          return this.$t('embedBuilder.invalidAuthor')
        }
        if (!validPermlink(this.permlinkName)) {
          return this.$t('embedBuilder.invalidPermlink')
        }
        return ''
      }
      if (this.embedType === 'account') {
        if (!validAccount(this.accountName)) {
          return this.$t('embedBuilder.invalidAccount')
        }
        return ''
      }
      if (this.embedType === 'block') {
        if (!validBlock(this.blockNumber)) {
          return this.$t('embedBuilder.invalidBlock')
        }
        return ''
      }
      return ''
    },
    embedUrl () {
      if (!this.targetPath) return ''
      const params = ['theme=' + encodeURIComponent(this.theme)]
      if (this.compact) params.push('compact=1')
      return this.origin + this.targetPath + '?' + params.join('&')
    },
    oEmbedUrl () {
      if (!this.embedUrl || this.embedType === 'market') return ''
      const source = this.origin + this.targetPath
      const params = ['url=' + encodeURIComponent(source), 'theme=' + encodeURIComponent(this.theme)]
      if (this.compact) params.push('compact=1')
      return this.origin + '/oembed?' + params.join('&')
    },
    iframeSize () {
      if (this.embedType === 'post') return this.compact ? [420, 300] : [480, 400]
      if (this.embedType === 'account') return this.compact ? [380, 260] : [420, 320]
      if (this.embedType === 'block') return this.compact ? [380, 180] : [420, 200]
      return this.compact ? [380, 180] : [420, 200]
    },
    iframeTitle () {
      if (this.embedType === 'post') return this.$t('embedBuilder.iframeTitlePost', { author: this.authorName })
      if (this.embedType === 'account') return this.$t('embedBuilder.iframeTitleAccount', { account: this.accountName })
      if (this.embedType === 'block') return this.$t('embedBuilder.iframeTitleBlock', { block: this.blockNumber })
      return this.$t('embedBuilder.iframeTitleMarket')
    },
    iframeSnippet () {
      if (!this.embedUrl) return ''
      const [width, height] = this.iframeSize
      return `<iframe src="${this.embedUrl}" width="${width}" height="${height}" loading="lazy" title="${this.iframeTitle}" referrerpolicy="no-referrer" style="border:0;max-width:100%"></iframe>`
    }
  },
  beforeUnmount () {
    if (this.copyTimer) clearTimeout(this.copyTimer)
  },
  mounted () {
    setPageMeta({
      title: this.$t('embedBuilder.metaTitle'),
      description: this.$t('embedBuilder.metaDescription')
    })
  },
  methods: {
    async copy (kind) {
      const value = kind === 'url'
        ? this.embedUrl
        : kind === 'iframe'
          ? this.iframeSnippet
          : this.oEmbedUrl
      if (!value) return
      const label = kind === 'url'
        ? this.$t('embedBuilder.copiedEmbedUrl')
        : kind === 'iframe'
          ? this.$t('embedBuilder.copiedIframe')
          : this.$t('embedBuilder.copiedOembed')
      try {
        await copyToClipboard(value)
        this.copyMessage = label
        this.copiedKind = kind
        if (this.copyTimer) clearTimeout(this.copyTimer)
        this.copyTimer = setTimeout(() => {
          this.copiedKind = ''
          this.copyTimer = null
        }, 2000)
      } catch {
        this.copyMessage = this.$t('embedBuilder.copyFailed')
      }
    }
  }
}
</script>

<style scoped>
.embed-builder {
  background: var(--c-bg);
}

.eb-shell {
  width: min(1120px, 100%);
  margin: 0 auto;
  padding: var(--space-5) var(--space-4) var(--space-6);
  display: grid;
  gap: var(--space-4);
}

.eb-head {
  display: grid;
  gap: var(--space-2);
}

.eb-kicker {
  margin: 0;
  font-size: var(--fs-xs);
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--c-text-muted);
}

.eb-title {
  margin: 0;
  font-size: var(--fs-lg);
  line-height: 1.2;
  color: var(--c-text);
}

.eb-lede {
  margin: 0;
  max-width: 68ch;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.eb-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-4);
  align-items: start;
}

.eb-card {
  background: var(--c-surface);
  border-color: var(--c-border);
  border-radius: var(--radius-lg);
}

.eb-section-title {
  margin: 0 0 var(--space-3);
  font-size: var(--fs-lg);
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--c-text);
}

.eb-head-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.eb-fields {
  display: grid;
  gap: var(--space-3);
}

.eb-options {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-3);
  align-items: center;
}

.eb-check {
  justify-self: start;
}

.eb-note {
  margin: 0 0 var(--space-3);
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.eb-error {
  margin: 0;
  padding: 0.65rem 0.8rem;
  border: 1px solid color-mix(in srgb, var(--c-negative) 40%, var(--c-border));
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--c-negative) 8%, var(--c-surface));
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.eb-pre {
  margin: 0;
  max-height: 220px;
  overflow: auto;
  padding: var(--space-3);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--c-bg) 70%, var(--c-surface));
  font-size: var(--fs-xs);
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
}

.eb-copy {
  margin: 0;
  color: var(--c-positive);
  font-size: var(--fs-sm);
}

.eb-docs {
  padding: var(--space-4);
}

.eb-list {
  margin: 0 0 var(--space-3);
  padding-left: var(--space-5);
  display: grid;
  gap: var(--space-1);
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.eb-list code,
.eb-note code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--fs-xs);
}

.eb-subtitle {
  margin: var(--space-3) 0 var(--space-2);
  font-size: var(--fs-base);
  font-weight: 600;
  color: var(--c-text);
}

@media (max-width: 860px) {
  .eb-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 520px) {
  .eb-options {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
