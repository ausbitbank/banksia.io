<template>
  <q-page class="embed-builder">
    <div class="eb-shell">
      <header class="eb-head">
        <p class="eb-kicker">Developers</p>
        <h1 class="eb-title">Banksia Embeds</h1>
        <p class="eb-lede">
          Read-only, server-rendered cards for Hive posts, accounts, blocks and
          the HBD/HIVE market — plus an oEmbed 1.0 endpoint. Build a URL and copy the iframe or oEmbed
          snippet. Nothing here contacts a server, asks for a key or signs.
        </p>
      </header>

      <div class="eb-grid">
        <q-card flat bordered class="eb-card">
          <q-card-section>
            <h2 class="eb-section-title">1. Choose what to embed</h2>
            <p class="eb-note">
              Working example values are filled in; replace them with the post,
              account, block or market card you want to embed.
            </p>

            <div class="eb-fields">
              <q-select
                v-model="embedType"
                outlined
                dense
                emit-value
                map-options
                label="Embed type"
                :options="typeOptions"
              />

              <template v-if="embedType === 'post'">
                <q-input
                  v-model="author"
                  outlined
                  dense
                  label="Author account"
                  placeholder="alice"
                  maxlength="16"
                  hint="Lowercase Hive account name, including dots, with or without a leading @."
                />
                <q-input
                  v-model="permlink"
                  outlined
                  dense
                  label="Post permlink"
                  placeholder="hello-world"
                  maxlength="255"
                  hint="The slug at the end of the post URL."
                />
              </template>

              <q-input
                v-else-if="embedType === 'account'"
                v-model="account"
                outlined
                dense
                label="Account name"
                placeholder="alice"
                maxlength="16"
                hint="Lowercase Hive account name, including dots, with or without a leading @."
              />

              <q-input
                v-else-if="embedType === 'block'"
                v-model="blockNum"
                outlined
                dense
                label="Block number"
                placeholder="100000000"
                inputmode="numeric"
                maxlength="10"
                hint="Positive whole Hive block number."
              />

              <p v-else class="eb-note">
                Live HBD/HIVE ticker card from Hive's public market RPC. No target is needed.
              </p>

              <div class="eb-options">
                <q-select
                  v-model="theme"
                  outlined
                  dense
                  emit-value
                  map-options
                  label="Theme"
                  :options="themeOptions"
                />
                <q-checkbox v-model="compact" label="Compact card" class="eb-check" />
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
              <h2 class="eb-section-title">2. URL preview</h2>
              <q-btn
                no-caps
                flat
                dense
                color="primary"
                :icon="copiedKind === 'url' ? 'check' : 'content_copy'"
                :label="copiedKind === 'url' ? 'Copied' : 'Copy URL'"
                :disable="!embedUrl"
                @click="copy('url')"
              />
            </div>
            <pre class="eb-pre"><code>{{ embedUrl || 'Fill in valid details to build an embed URL.' }}</code></pre>
          </q-card-section>

          <q-separator />

          <q-card-section>
            <div class="eb-head-row">
              <h2 class="eb-section-title">Iframe snippet</h2>
              <q-btn
                no-caps
                flat
                dense
                color="primary"
                :icon="copiedKind === 'iframe' ? 'check' : 'content_copy'"
                :label="copiedKind === 'iframe' ? 'Copied' : 'Copy iframe'"
                :disable="!iframeSnippet"
                @click="copy('iframe')"
              />
            </div>
            <pre class="eb-pre"><code>{{ iframeSnippet || 'No snippet yet.' }}</code></pre>
            <p class="eb-note">
              Paste this HTML where the card should appear. The iframe sizes to
              the card and only loads when near the viewport.
            </p>
          </q-card-section>

          <q-separator />

          <q-card-section>
            <div class="eb-head-row">
              <h2 class="eb-section-title">oEmbed endpoint</h2>
              <q-btn
                no-caps
                flat
                dense
                color="primary"
                :icon="copiedKind === 'oembed' ? 'check' : 'content_copy'"
                :label="copiedKind === 'oembed' ? 'Copied' : 'Copy oEmbed URL'"
                :disable="!oEmbedUrl"
                @click="copy('oembed')"
              />
            </div>
            <pre class="eb-pre"><code>{{ oEmbedUrl || (embedType === 'market' ? 'Market cards are iframe-only; oEmbed supports post, account and block embeds.' : 'No oEmbed URL yet.') }}</code></pre>
            <p class="eb-note">
              Requests to this endpoint return JSON with
              <code>type: "rich"</code> and an <code>html</code> iframe field.
              Consumers can also embed the preview URL directly. Market cards
              are iframe-only.
            </p>
          </q-card-section>
        </q-card>
      </div>

      <p v-if="copyMessage" class="eb-copy" role="status" aria-live="polite">{{ copyMessage }}</p>

      <section class="eb-card eb-docs" aria-labelledby="eb-docs-title">
        <h2 id="eb-docs-title" class="eb-section-title">Read-only by design</h2>
        <p class="eb-note">
          Banksia Embeds renders public Hive content as escaped HTML on the
          server. The card is a static document: embedding it adds no scripts
          and cannot reach the host page.
        </p>
        <ul class="eb-list">
          <li>No scripts, cookies, analytics, localStorage or fingerprinting in the card.</li>
          <li>No signer or wallet connection; the service never asks for keys, signs, queues or broadcasts.</li>
          <li>No Vault, private or draft content — only public Hive RPC data.</li>
          <li>Text is HTML-escaped and excerpts are stripped to plain text; thumbnails must be https images on allowlisted Hive image hosts.</li>
          <li>A strict Content-Security-Policy blocks scripts, forms, connections and fonts while allowing framing.</li>
        </ul>
        <h3 class="eb-subtitle">Endpoints</h3>
        <ul class="eb-list">
          <li><code>GET /embed/v1/post/@author/permlink</code></li>
          <li><code>GET /embed/v1/account/:account</code></li>
          <li><code>GET /embed/v1/block/:blockNum</code></li>
          <li><code>GET /embed/v1/market</code></li>
          <li><code>GET /oembed?url=...</code></li>
        </ul>
        <p class="eb-note">
          Add <code>?theme=dark</code> for a dark card and <code>?compact=1</code>
          for a tighter layout. The embed routes accept only GET and HEAD.
          Unavailable content returns an honest error card and never fake data.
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
      copyTimer: null,
      typeOptions: [
        { label: 'Hive post', value: 'post' },
        { label: 'Hive account', value: 'account' },
        { label: 'Hive block', value: 'block' },
        { label: 'Hive market', value: 'market' }
      ],
      themeOptions: [
        { label: 'Light', value: 'light' },
        { label: 'Dark', value: 'dark' }
      ]
    }
  },
  computed: {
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
          return 'Author must be a lowercase Hive account name (3–16 characters, dots allowed between valid segments).'
        }
        if (!validPermlink(this.permlinkName)) {
          return 'Permlink must use lowercase letters, numbers and hyphens.'
        }
        return ''
      }
      if (this.embedType === 'account') {
        if (!validAccount(this.accountName)) {
          return 'Account must be a lowercase Hive account name (3–16 characters, dots allowed between valid segments).'
        }
        return ''
      }
      if (this.embedType === 'block') {
        if (!validBlock(this.blockNumber)) {
          return 'Block number must be a positive whole number.'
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
      if (this.embedType === 'post') return 'Hive post by @' + this.authorName
      if (this.embedType === 'account') return '@' + this.accountName + ' on Hive'
      if (this.embedType === 'block') return 'Hive block ' + this.blockNumber
      return 'HIVE / HBD market'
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
      title: 'Banksia Embeds — read-only Hive cards and oEmbed',
      description: 'Build read-only, server-rendered Hive post, account, block and market embeds with an iframe snippet and oEmbed endpoint.'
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
        ? 'Embed URL copied to clipboard.'
        : kind === 'iframe'
          ? 'Iframe snippet copied to clipboard.'
          : 'oEmbed URL copied to clipboard.'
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
        this.copyMessage = 'Could not copy automatically. Select the text and copy it manually.'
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
