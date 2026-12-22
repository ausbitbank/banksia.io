<template>
  <q-page class="assistant-page">
    <div class="assistant-shell">
      <header class="assistant-header">
        <div class="assistant-kicker">Publishing</div>
        <h1 class="assistant-title">Publishing Assistant</h1>
        <p class="assistant-lede">
          Check a draft before publishing, pull out excerpts and clips, and get metadata
          suggestions. Your draft stays on this device; assistant makes no network requests.
        </p>
        <p class="assistant-advisory">
          Advisory only — these checks never block publishing. You review and publish from
          <router-link to="/compose">Compose</router-link> when you are ready.
        </p>
      </header>

      <div v-if="error" class="assistant-alert assistant-alert--error" role="alert">
        <q-icon name="error_outline" size="18px" />
        <span>{{ error }}</span>
        <q-btn flat dense round size="sm" icon="close" aria-label="Dismiss error" @click="error = ''" />
      </div>
      <div v-if="notice" class="assistant-alert assistant-alert--notice" role="status">
        <q-icon name="check_circle_outline" size="18px" />
        <span>{{ notice }}</span>
        <q-btn flat dense round size="sm" icon="close" aria-label="Dismiss notice" @click="notice = ''" />
      </div>

      <div class="assistant-layout">
        <div class="assistant-column">
          <section class="assistant-card" aria-labelledby="draft-fields-title">
            <div class="assistant-card-head">
              <div>
                <h2 id="draft-fields-title" class="assistant-section-title">Draft</h2>
                <p class="assistant-hint">Edit freely. Nothing is published, queued or broadcast from this page.</p>
              </div>
            </div>

            <div class="assistant-loader">
              <q-select
                v-model="selectedDraftId"
                :options="draftOptions"
                label="Load a local draft"
                outlined
                dense
                emit-value
                map-options
                :disable="!drafts.length"
                :hint="draftLoaderHint"
              />
              <q-btn
                unelevated
                no-caps
                color="primary"
                icon="folder_open"
                label="Load draft"
                :disable="!selectedDraftId"
                @click="loadSelectedDraft"
              />
            </div>

            <q-input
              v-model="form.title"
              outlined
              label="Title"
              placeholder="A clear title between 20 and 100 characters"
              :hint="`${form.title.length} characters · 20–100 recommended, ${limits.title} max`"
            />

            <q-input
              v-model="form.body"
              type="textarea"
              outlined
              label="Body (Markdown)"
              placeholder="Write your post in Markdown…"
              input-class="assistant-mono"
              input-style="min-height: 280px"
              :hint="`${readiness.metrics.wordCount} words · ~${readiness.metrics.readingMinutes} min read`"
            />

            <div class="assistant-field-grid">
              <q-input
                v-model="form.tagsText"
                outlined
                label="Tags"
                placeholder="hive, writing, local-first"
                hint="Comma-separated, lowercase, 1–5 tags"
              />
              <q-input
                v-model.trim="form.community"
                outlined
                label="Community (optional)"
                placeholder="hive-123456"
                hint="Leave empty to post to your own blog"
              />
            </div>

            <q-input
              v-model="form.description"
              type="textarea"
              outlined
              autogrow
              label="Excerpt / meta description"
              placeholder="Shown in link previews"
              :hint="`${form.description.length}/${limits.description} characters · link previews truncate after ${limits.description}`"
            />

            <div class="assistant-field-grid">
              <q-input
                v-model.trim="form.coverImage"
                outlined
                label="Cover image URL"
                placeholder="https://…"
                hint="Used for the cover preview and alt-text check"
              />
              <q-input
                v-model.trim="form.coverAlt"
                outlined
                label="Cover image alt text"
                placeholder="Describe the image"
                hint="Written into the Markdown image in the body"
              />
            </div>
            <div class="assistant-inline-actions">
              <q-btn
                outline
                no-caps
                color="primary"
                icon="image"
                label="Insert / update in body"
                @click="applyCoverAlt"
              />
              <span class="assistant-hint">If the image is already in the body, its alt text is updated in place.</span>
            </div>

            <q-input
              v-model.trim="form.payout"
              outlined
              label="Maximum accepted payout"
              placeholder="100.000 HBD"
              hint="Leave empty for the default, or enter 0 HBD to decline rewards"
            />

            <div class="assistant-beneficiaries">
              <div class="assistant-field-head">
                <div>
                  <h3 class="assistant-subtitle">Beneficiaries</h3>
                  <p class="assistant-hint">Optional reward shares; combined shares should stay at or below 100%.</p>
                </div>
                <q-btn
                  flat
                  dense
                  no-caps
                  color="primary"
                  icon="add"
                  label="Add beneficiary"
                  :disable="form.beneficiaries.length >= limits.beneficiaries"
                  @click="addBeneficiary"
                />
              </div>

              <p v-if="!form.beneficiaries.length" class="assistant-hint">
                No beneficiaries. You receive 100% of post rewards.
              </p>
              <div
                v-for="(beneficiary, index) in form.beneficiaries"
                :key="index"
                class="assistant-beneficiary-row"
              >
                <q-input
                  v-model.trim="beneficiary.account"
                  outlined
                  dense
                  label="Account"
                  placeholder="hive-account"
                  :aria-label="`Beneficiary account ${index + 1}`"
                />
                <q-input
                  :model-value="beneficiary.weight / 100"
                  type="number"
                  min="0"
                  max="100"
                  suffix="%"
                  outlined
                  dense
                  label="Share"
                  :aria-label="`Beneficiary share ${index + 1}`"
                  @update:model-value="value => setBeneficiaryPercent(index, value)"
                />
                <q-btn
                  flat
                  dense
                  round
                  icon="delete_outline"
                  color="negative"
                  :aria-label="`Remove beneficiary ${index + 1}`"
                  @click="removeBeneficiary(index)"
                />
              </div>
              <p v-if="beneficiaryPercentTotal > 100" class="assistant-warning-text" role="alert">
                Shares total {{ beneficiaryPercentTotal }}%, above 100%.
              </p>
              <p v-else-if="form.beneficiaries.length" class="assistant-hint">
                {{ beneficiaryPercentTotal }}% shared · {{ Math.max(0, Math.round((100 - beneficiaryPercentTotal) * 100) / 100) }}% to you
              </p>
            </div>

            <div class="assistant-save-row">
              <q-btn
                unelevated
                no-caps
                color="primary"
                icon="save"
                label="Save to local drafts"
                :disable="!canSave"
                @click="saveDraft"
              />
              <span class="assistant-hint">
                Explicit save only. Loaded drafts update in place; new drafts get a new local entry.
              </span>
            </div>
          </section>
        </div>

        <div class="assistant-column">
          <section class="assistant-card assistant-readiness" :class="`assistant-readiness--${readiness.status}`" aria-labelledby="readiness-title">
            <div class="assistant-readiness-head">
              <div>
                <h2 id="readiness-title" class="assistant-section-title">Readiness</h2>
                <p class="assistant-readiness-label">{{ readinessLabel }}</p>
              </div>
              <div class="assistant-score" role="group" :aria-label="`Readiness score ${readiness.score} out of 100`">
                {{ readiness.score }}<span>/100</span>
              </div>
            </div>
            <q-linear-progress
              :value="readiness.score / 100"
              :color="readinessColor"
              track-color="transparent"
              rounded
              size="8px"
              aria-label="Draft readiness score"
            />
            <div class="assistant-counts">
              <span class="assistant-pill assistant-pill--pass">{{ readiness.counts.pass }} pass</span>
              <span class="assistant-pill assistant-pill--warn">{{ readiness.counts.warn }} warn</span>
              <span class="assistant-pill assistant-pill--fail">{{ readiness.counts.fail }} fail</span>
            </div>
            <p class="assistant-hint">
              These checks are advisory and never block publishing. Your draft stays on this device;
              assistant makes no network requests.
            </p>
          </section>

          <section class="assistant-card" aria-labelledby="metrics-title">
            <h2 id="metrics-title" class="assistant-section-title">Live metrics</h2>
            <dl class="assistant-metrics">
              <div v-for="metric in metricItems" :key="metric.id" class="assistant-metric">
                <dt>{{ metric.label }}</dt>
                <dd>{{ metric.value }}</dd>
              </div>
            </dl>
          </section>

          <section class="assistant-card" aria-labelledby="checklist-title">
            <h2 id="checklist-title" class="assistant-section-title">Preflight checklist</h2>
            <ul class="assistant-checks">
              <li
                v-for="check in readiness.checks"
                :key="check.id"
                class="assistant-check"
                :class="`assistant-check--${check.status}`"
              >
                <q-icon :name="statusIcon(check.status)" size="20px" class="assistant-check-icon" />
                <div class="assistant-check-body">
                  <div class="assistant-check-head">
                    <strong>{{ check.label }}</strong>
                    <span class="assistant-status" :class="`assistant-status--${check.status}`">{{ check.status }}</span>
                  </div>
                  <p class="assistant-check-message">{{ check.message }}</p>
                  <p v-if="check.fix" class="assistant-check-fix">Fix: {{ check.fix }}</p>
                </div>
              </li>
            </ul>
          </section>

          <section class="assistant-card" aria-labelledby="suggestions-title">
            <h2 id="suggestions-title" class="assistant-section-title">Suggestions</h2>
            <p v-if="!readiness.suggestions.length" class="assistant-hint">
              Add some body text to get excerpt and tag suggestions.
            </p>
            <article
              v-for="suggestion in readiness.suggestions"
              :key="suggestion.id"
              class="assistant-suggestion"
            >
              <div class="assistant-suggestion-head">
                <strong>{{ suggestion.label }}</strong>
                <div class="assistant-actions">
                  <q-btn
                    flat
                    dense
                    no-caps
                    icon="content_copy"
                    label="Copy"
                    @click="copySuggestion(suggestion)"
                  />
                  <q-btn
                    v-if="suggestion.applyPath"
                    flat
                    dense
                    no-caps
                    color="primary"
                    label="Apply"
                    @click="applySuggestion(suggestion)"
                  />
                </div>
              </div>
              <p class="assistant-suggestion-value">{{ formatSuggestionValue(suggestion) }}</p>
            </article>
          </section>

          <section class="assistant-card" aria-labelledby="clips-title">
            <h2 id="clips-title" class="assistant-section-title">Clip studio</h2>
            <p v-if="!readiness.clips.length" class="assistant-hint">
              Add headings, quotes, numbers or paragraphs to extract clips.
            </p>
            <ul v-else class="assistant-clips">
              <li v-for="clip in readiness.clips" :key="clip.id" class="assistant-clip">
                <div class="assistant-clip-head">
                  <span class="assistant-kind" :class="`assistant-kind--${clip.kind}`">{{ clip.kind }}</span>
                  <span class="assistant-offset">offset {{ clip.offset }}</span>
                </div>
                <p class="assistant-clip-text">{{ clip.text }}</p>
                <div class="assistant-actions">
                  <q-btn flat dense no-caps icon="content_copy" label="Copy" @click="copyText(clip.text, 'Clip')" />
                  <q-btn flat dense no-caps color="primary" label="Use as excerpt" @click="applyClipAsExcerpt(clip)" />
                </div>
              </li>
            </ul>
          </section>

          <section class="assistant-card" aria-labelledby="preview-title">
            <h2 id="preview-title" class="assistant-section-title">Markdown preview</h2>
            <p class="assistant-hint">
              Remote media is hidden and links are disabled in this preview so the page makes no network requests.
            </p>
            <div class="assistant-preview">
              <Render
                v-if="form.body.trim()"
                :input="form.body"
                :embeds="false"
                :hide-media="true"
                :links-disabled="true"
              />
              <p v-else class="assistant-hint">Start writing to see a preview.</p>
            </div>
          </section>
        </div>
      </div>
    </div>
  </q-page>
</template>

<script>
import Render from 'components/Render.vue'
import { setPageMeta } from 'src/utils/pageMeta'
import { browserStorage } from 'src/utils/storage'
import { markdownImage, normalizeImageUrl, extractBodyImages } from 'src/utils/media'
import { isMissingAlt, updateImageAlt } from 'src/services/altText'
import {
  DESCRIPTION_MAX,
  MAX_BENEFICIARIES,
  MAX_TITLE_CHARS,
  createDraft,
  defaultAiTools,
  draftDisplayTitle,
  readDrafts,
  upsertDraft,
  writeDrafts
} from 'src/services/drafts'
import {
  applySuggestion as applySuggestionToDraft,
  buildPublishReadiness
} from 'src/services/publishing/publishingAssistant'

function emptyForm () {
  return {
    title: '',
    body: '',
    description: '',
    tagsText: '',
    community: '',
    coverImage: '',
    coverAlt: '',
    payout: '',
    beneficiaries: [],
    aiTools: defaultAiTools(),
    aiDisclosure: 'none'
  }
}

export default {
  name: 'PublishingAssistantPage',
  components: { Render },

  data () {
    return {
      form: emptyForm(),
      drafts: [],
      selectedDraftId: '',
      loadedDraftId: '',
      storageAvailable: false,
      notice: '',
      error: '',
      limits: {
        title: MAX_TITLE_CHARS,
        description: DESCRIPTION_MAX,
        beneficiaries: MAX_BENEFICIARIES
      }
    }
  },

  computed: {
    tagsArray () {
      return this.form.tagsText
        .split(/[,\s]+/)
        .map(tag => tag.trim())
        .filter(Boolean)
    },
    beneficiaryPayload () {
      return this.form.beneficiaries.map(item => ({
        account: String(item.account || '').trim().toLowerCase(),
        weight: Number(item.weight) || 0
      }))
    },
    beneficiaryPercentTotal () {
      const total = this.beneficiaryPayload.reduce((sum, item) => sum + item.weight, 0) / 100
      return Math.round(total * 100) / 100
    },
    formAsDraft () {
      return {
        title: this.form.title,
        body: this.form.body,
        description: this.form.description,
        tags: this.tagsArray,
        community: this.form.community,
        coverImage: this.form.coverImage,
        beneficiaries: this.beneficiaryPayload,
        rewards: { maxAcceptedPayout: this.form.payout },
        aiTools: this.form.aiTools,
        aiDisclosure: this.form.aiDisclosure,
        metadata: {
          description: this.form.description,
          ai_tools: this.form.aiTools,
          ai_disclosure: this.form.aiDisclosure
        }
      }
    },
    readiness () {
      return buildPublishReadiness({ draft: this.formAsDraft })
    },
    readinessLabel () {
      if (this.readiness.status === 'pass') return 'Looks ready for review'
      if (this.readiness.status === 'warn') return 'Review the suggestions'
      return 'Needs attention'
    },
    readinessColor () {
      if (this.readiness.status === 'pass') return 'positive'
      if (this.readiness.status === 'warn') return 'warning'
      return 'negative'
    },
    metricItems () {
      const metrics = this.readiness.metrics
      return [
        { id: 'words', label: 'Words', value: metrics.wordCount },
        { id: 'reading', label: 'Reading time', value: `${metrics.readingMinutes} min` },
        { id: 'characters', label: 'Characters', value: metrics.characterCount },
        { id: 'links', label: 'Links', value: metrics.linkCount },
        { id: 'images', label: 'Images', value: metrics.imageCount },
        { id: 'headings', label: 'Headings', value: metrics.headingCount },
        { id: 'quotes', label: 'Quotes', value: metrics.quoteCount },
        {
          id: 'hashtags',
          label: 'Hashtags',
          value: metrics.hashtags.length ? metrics.hashtags.map(tag => `#${tag}`).join(' ') : 'None'
        },
        { id: 'titleLength', label: 'Title length', value: `${metrics.titleLength} chars` },
        { id: 'excerptLength', label: 'Excerpt length', value: `${metrics.excerptLength}/${this.limits.description}` }
      ]
    },
    draftOptions () {
      return this.drafts.map(draft => ({
        label: `${draftDisplayTitle(draft)} · ${this.formatDate(draft.updatedAt)}`,
        value: draft.id
      }))
    },
    draftLoaderHint () {
      if (!this.storageAvailable) return 'Local draft storage is unavailable in this browser.'
      if (!this.drafts.length) return 'No local drafts found on this device.'
      return 'Loading replaces the fields below. Nothing saves automatically.'
    },
    bodyHasCoverImage () {
      if (!this.form.coverImage.trim()) return false
      const target = normalizeImageUrl(this.form.coverImage.trim())
      return extractBodyImages(this.form.body).some(image => normalizeImageUrl(image.url) === target)
    },
    canSave () {
      return Boolean(this.form.title.trim() || this.form.body.trim())
    }
  },

  created () {
    this.refreshDrafts()
  },

  mounted () {
    if (typeof window !== 'undefined') {
      setPageMeta({
        title: 'Publishing Assistant',
        description: 'Preflight checks, excerpts, clips and metadata suggestions for a Hive post. Everything stays on this device; no network requests are made.'
      })
    }
  },

  methods: {
    formatDate (value) {
      const date = new Date(value)
      if (!Number.isFinite(date.getTime())) return ''
      return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    },
    refreshDrafts () {
      const storage = browserStorage('localStorage')
      this.storageAvailable = Boolean(storage)
      const list = storage ? readDrafts(storage) : []
      this.drafts = list
      if (this.selectedDraftId && !list.some(draft => draft.id === this.selectedDraftId)) {
        this.selectedDraftId = ''
      }
      if (!this.selectedDraftId && list.length) this.selectedDraftId = list[0].id
    },
    loadSelectedDraft () {
      const draft = this.drafts.find(item => item.id === this.selectedDraftId)
      if (!draft) {
        this.error = 'That local draft could not be found. Refresh the list and try again.'
        return
      }
      const cover = draft.coverImage || ''
      const coverImage = cover
        ? extractBodyImages(draft.body).find(image => normalizeImageUrl(image.url) === normalizeImageUrl(cover))
        : null
      this.form = {
        title: draft.title || '',
        body: draft.body || '',
        description: draft.description || '',
        tagsText: (draft.tags || []).join(', '),
        community: draft.community || '',
        coverImage: cover,
        coverAlt: coverImage && !isMissingAlt(coverImage.alt) ? coverImage.alt : '',
        payout: draft.rewards && draft.rewards.maxAcceptedPayout ? draft.rewards.maxAcceptedPayout : '',
        beneficiaries: (draft.beneficiaries || []).map(item => ({
          account: item.account || '',
          weight: Number(item.weight) || 0
        })),
        aiTools: draft.aiTools || defaultAiTools(),
        aiDisclosure: draft.aiDisclosure || 'none'
      }
      this.loadedDraftId = draft.id
      this.selectedDraftId = draft.id
      this.error = ''
      this.notice = `Loaded “${draftDisplayTitle(draft)}” from local drafts.`
    },
    saveDraft () {
      if (!this.canSave) {
        this.error = 'Add a title or body before saving.'
        return
      }
      const storage = browserStorage('localStorage')
      if (!storage) {
        this.error = 'Local draft storage is unavailable in this browser, so the draft was not saved.'
        return
      }
      const now = Date.now()
      const list = readDrafts(storage, now)
      const existing = this.loadedDraftId ? list.find(draft => draft.id === this.loadedDraftId) : null
      const base = existing || {}
      const draft = createDraft({
        ...base,
        title: this.form.title,
        body: this.form.body,
        description: this.form.description,
        tags: this.tagsArray,
        community: this.form.community,
        coverImage: this.form.coverImage,
        beneficiaries: this.beneficiaryPayload,
        rewards: {
          ...(base.rewards || {}),
          maxAcceptedPayout: this.form.payout
        },
        aiTools: this.form.aiTools,
        aiDisclosure: this.form.aiDisclosure
      }, now)
      const next = upsertDraft(list, draft, now)
      if (!writeDrafts(storage, next, now)) {
        this.error = 'Could not save the draft to local storage (it may be full or unavailable).'
        return
      }
      this.drafts = readDrafts(storage, now)
      this.loadedDraftId = draft.id
      this.selectedDraftId = draft.id
      this.error = ''
      this.notice = `Saved “${draftDisplayTitle(draft)}” to local drafts on this device.`
    },
    addBeneficiary () {
      if (this.form.beneficiaries.length >= this.limits.beneficiaries) {
        this.error = `A Hive post can list at most ${this.limits.beneficiaries} beneficiaries.`
        return
      }
      this.form.beneficiaries.push({ account: '', weight: 1000 })
      this.error = ''
    },
    setBeneficiaryPercent (index, value) {
      const target = this.form.beneficiaries[index]
      if (!target) return
      const percent = Number(value)
      const safe = Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0
      target.weight = Math.round(safe * 100)
    },
    removeBeneficiary (index) {
      this.form.beneficiaries.splice(index, 1)
    },
    applyCoverAlt () {
      const url = this.form.coverImage.trim()
      const alt = this.form.coverAlt.trim()
      if (!url) {
        this.error = 'Enter a cover image URL first.'
        return
      }
      if (!alt) {
        this.error = 'Enter alt text for the cover image first.'
        return
      }
      if (this.bodyHasCoverImage) {
        const nextBody = updateImageAlt(this.form.body, url, alt)
        if (nextBody !== this.form.body) {
          this.form.body = nextBody
          this.notice = 'Cover image alt text updated in the body.'
        } else {
          this.notice = 'Cover image is already in the body; alt text is unchanged.'
        }
        this.error = ''
        return
      }
      const snippet = markdownImage({ alt, url })
      this.form.body = this.form.body.trim() ? `${snippet}\n\n${this.form.body}` : snippet
      this.error = ''
      this.notice = 'Cover image inserted at the top of the body with alt text.'
    },
    applySuggestion (suggestion) {
      const updated = applySuggestionToDraft(this.formAsDraft, suggestion)
      if (suggestion.applyPath === 'tags' || suggestion.id === 'tags') {
        this.form.tagsText = (updated.tags || []).join(', ')
      } else if (suggestion.applyPath === 'description' || suggestion.id === 'excerpt') {
        this.form.description = updated.description || ''
      }
      this.error = ''
      this.notice = `Applied: ${suggestion.label}.`
    },
    applyClipAsExcerpt (clip) {
      const updated = applySuggestionToDraft(this.formAsDraft, {
        id: 'clip-excerpt',
        applyPath: 'description',
        value: clip.text
      })
      this.form.description = updated.description || ''
      this.error = ''
      this.notice = 'Clip copied to the excerpt field (trimmed to 160 characters if needed).'
    },
    formatSuggestionValue (suggestion) {
      if (Array.isArray(suggestion.value)) {
        return suggestion.value.map(tag => `#${tag}`).join(' ')
      }
      return String(suggestion.value ?? '')
    },
    copySuggestion (suggestion) {
      const value = Array.isArray(suggestion.value)
        ? suggestion.value.join(', ')
        : String(suggestion.value ?? '')
      const label = Array.isArray(suggestion.value) ? 'Tags' : 'Suggestion'
      this.copyText(value, label)
    },
    async copyText (value, label = 'Text') {
      const text = String(value ?? '')
      if (!text) return
      try {
        if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
          throw new Error('Clipboard unavailable')
        }
        await navigator.clipboard.writeText(text)
        this.error = ''
        this.notice = `${label} copied to clipboard.`
      } catch {
        this.error = 'Could not copy automatically. Select the value and copy it manually.'
      }
    },
    statusIcon (status) {
      if (status === 'pass') return 'check_circle'
      if (status === 'warn') return 'warning_amber'
      return 'error_outline'
    }
  }
}
</script>

<style scoped>
.assistant-page {
  padding: var(--space-5) var(--space-4) var(--space-6);
}

.assistant-shell {
  width: min(1220px, 100%);
  margin: 0 auto;
}

.assistant-header {
  max-width: 780px;
  margin-bottom: var(--space-5);
}

.assistant-kicker {
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--c-primary);
}

.assistant-title {
  margin: var(--space-1) 0 var(--space-2);
  font-family: var(--font-display);
  font-size: var(--fs-headline);
  line-height: var(--line-tight);
  color: var(--c-text-strong);
}

.assistant-lede {
  margin: 0 0 var(--space-2);
  font-size: var(--fs-base);
  line-height: var(--line-body);
  color: var(--c-text);
}

.assistant-advisory {
  margin: 0;
  font-size: var(--fs-sm);
  color: var(--c-text-soft);
}

.assistant-advisory a {
  color: var(--c-primary);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.assistant-alert {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  margin-bottom: var(--space-4);
  border-radius: var(--radius-md);
  border: 1px solid var(--c-border);
  font-size: var(--fs-sm);
}

.assistant-alert span {
  flex: 1;
  min-width: 0;
}

.assistant-alert--error {
  color: var(--c-negative);
  background: color-mix(in srgb, var(--c-negative) 10%, transparent);
  border-color: color-mix(in srgb, var(--c-negative) 35%, var(--c-border));
}

.assistant-alert--notice {
  color: var(--c-positive);
  background: color-mix(in srgb, var(--c-positive) 10%, transparent);
  border-color: color-mix(in srgb, var(--c-positive) 35%, var(--c-border));
}

.assistant-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  gap: var(--space-5);
  align-items: start;
}

.assistant-column {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
}

.assistant-card {
  padding: var(--space-4);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-lg);
  background: var(--c-surface);
  box-shadow: var(--shadow-sm);
  min-width: 0;
}

.assistant-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-4);
}

.assistant-section-title {
  margin: 0 0 var(--space-2);
  font-size: var(--fs-md);
  line-height: var(--line-tight);
  color: var(--c-text-strong);
}

.assistant-subtitle {
  margin: 0;
  font-size: var(--fs-base);
  color: var(--c-text-strong);
}

.assistant-hint {
  margin: 0;
  font-size: var(--fs-xs);
  line-height: 1.5;
  color: var(--c-text-soft);
}

.assistant-loader {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: var(--space-2);
  align-items: start;
  margin-bottom: var(--space-4);
}

.assistant-field-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-3);
}

.assistant-inline-actions,
.assistant-save-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-3);
}

.assistant-inline-actions {
  margin-top: calc(var(--space-1) * -1);
  margin-bottom: var(--space-3);
}

.assistant-save-row {
  margin-top: var(--space-4);
  padding-top: var(--space-4);
  border-top: 1px solid var(--c-border);
}

.assistant-beneficiaries {
  margin: var(--space-3) 0 var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-surface-2) 70%, transparent);
}

.assistant-field-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-2);
}

.assistant-beneficiary-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(110px, 0.55fr) auto;
  gap: var(--space-2);
  align-items: center;
  margin-top: var(--space-2);
}

.assistant-warning-text {
  margin: var(--space-2) 0 0;
  font-size: var(--fs-xs);
  color: var(--c-warning);
}

.assistant-page :deep(.assistant-mono) {
  font-family: var(--font-mono);
  font-size: var(--fs-sm);
  line-height: 1.6;
}

.assistant-readiness {
  border-left: 3px solid var(--c-border);
}

.assistant-readiness--pass {
  border-left-color: var(--c-positive);
}

.assistant-readiness--warn {
  border-left-color: var(--c-warning);
}

.assistant-readiness--fail {
  border-left-color: var(--c-negative);
}

.assistant-readiness-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}

.assistant-readiness-label {
  margin: 0;
  font-size: var(--fs-sm);
  color: var(--c-text-soft);
}

.assistant-score {
  font-size: var(--fs-2xl);
  font-weight: 700;
  line-height: 1;
  color: var(--c-text-strong);
  font-variant-numeric: tabular-nums;
}

.assistant-score span {
  font-size: var(--fs-sm);
  font-weight: 500;
  color: var(--c-text-soft);
}

.assistant-counts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin: var(--space-3) 0;
}

.assistant-pill,
.assistant-status,
.assistant-kind {
  display: inline-flex;
  align-items: center;
  padding: 2px var(--space-2);
  border-radius: var(--radius-pill);
  border: 1px solid var(--c-border);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.02em;
  line-height: 1.5;
}

.assistant-pill--pass,
.assistant-status--pass {
  color: var(--c-positive);
  background: color-mix(in srgb, var(--c-positive) 10%, transparent);
  border-color: color-mix(in srgb, var(--c-positive) 35%, var(--c-border));
}

.assistant-pill--warn,
.assistant-status--warn {
  color: var(--c-warning);
  background: color-mix(in srgb, var(--c-warning) 10%, transparent);
  border-color: color-mix(in srgb, var(--c-warning) 35%, var(--c-border));
}

.assistant-pill--fail,
.assistant-status--fail {
  color: var(--c-negative);
  background: color-mix(in srgb, var(--c-negative) 10%, transparent);
  border-color: color-mix(in srgb, var(--c-negative) 35%, var(--c-border));
}

.assistant-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2);
  margin: 0;
}

.assistant-metric {
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-surface-2) 65%, transparent);
  min-width: 0;
}

.assistant-metric dt {
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--c-text-soft);
}

.assistant-metric dd {
  margin: 2px 0 0;
  font-size: var(--fs-sm);
  font-weight: 600;
  color: var(--c-text-strong);
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}

.assistant-checks,
.assistant-clips {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.assistant-check {
  display: flex;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-surface-2) 55%, transparent);
}

.assistant-check-icon {
  flex: none;
  margin-top: 2px;
}

.assistant-check--pass .assistant-check-icon {
  color: var(--c-positive);
}

.assistant-check--warn .assistant-check-icon {
  color: var(--c-warning);
}

.assistant-check--fail .assistant-check-icon {
  color: var(--c-negative);
}

.assistant-check-body {
  min-width: 0;
  flex: 1;
}

.assistant-check-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  font-size: var(--fs-sm);
  color: var(--c-text-strong);
}

.assistant-check-message {
  margin: var(--space-1) 0 0;
  font-size: var(--fs-xs);
  line-height: 1.5;
  color: var(--c-text);
}

.assistant-check-fix {
  margin: var(--space-1) 0 0;
  font-size: var(--fs-xs);
  line-height: 1.5;
  color: var(--c-text-soft);
}

.assistant-suggestion,
.assistant-clip {
  padding: var(--space-3);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-surface-2) 55%, transparent);
}

.assistant-suggestion + .assistant-suggestion,
.assistant-clip + .assistant-clip {
  margin-top: var(--space-2);
}

.assistant-suggestion-head,
.assistant-clip-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-2);
  font-size: var(--fs-sm);
  color: var(--c-text-strong);
}

.assistant-suggestion-value,
.assistant-clip-text {
  margin: var(--space-2) 0 0;
  font-size: var(--fs-sm);
  line-height: var(--line-body);
  color: var(--c-text);
  overflow-wrap: anywhere;
}

.assistant-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-1);
}

.assistant-clip-head {
  justify-content: flex-start;
}

.assistant-offset {
  font-family: var(--font-mono);
  font-size: var(--fs-2xs);
  color: var(--c-text-soft);
}

.assistant-kind--heading {
  color: var(--c-primary);
  border-color: color-mix(in srgb, var(--c-primary) 35%, var(--c-border));
}

.assistant-kind--quote {
  color: var(--c-text-soft);
}

.assistant-kind--stat {
  color: var(--c-warning);
  border-color: color-mix(in srgb, var(--c-warning) 35%, var(--c-border));
}

.assistant-kind--takeaway {
  color: var(--c-positive);
  border-color: color-mix(in srgb, var(--c-positive) 35%, var(--c-border));
}

.assistant-preview {
  margin-top: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
  background: var(--c-bg-deep);
  overflow-wrap: anywhere;
}

@media (max-width: 900px) {
  .assistant-layout {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 560px) {
  .assistant-field-grid,
  .assistant-loader,
  .assistant-metrics {
    grid-template-columns: minmax(0, 1fr);
  }

  .assistant-beneficiary-row {
    grid-template-columns: minmax(0, 1fr) minmax(90px, 0.5fr) auto;
  }

  .assistant-card {
    padding: var(--space-3);
  }
}
</style>
