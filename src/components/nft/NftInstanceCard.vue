<template>
  <article
    class="nft-instance-card"
    :class="{
      'nft-instance-card--burned': isBurned,
      'nft-instance-card--media': mediaUrl
    }"
  >
    <figure v-if="mediaUrl" class="nft-instance-card__media">
      <img
        :src="mediaUrl"
        :alt="mediaAlt"
        loading="lazy"
        decoding="async"
        referrerpolicy="no-referrer"
        @error="onImageError"
      >
      <span v-if="serial" class="nft-instance-card__serial" title="Issue number from instance data">#{{ serial }}</span>
    </figure>
    <div class="nft-instance-card__body">
      <header class="nft-instance-card__head">
        <div class="nft-instance-card__ident">
          <span v-if="itemName" class="nft-instance-card__name">{{ itemName }}</span>
          <router-link
            v-if="collectionPath"
            :to="collectionPath"
            class="nft-instance-card__collection"
          >
            {{ collectionLabel }}
          </router-link>
          <span v-else class="nft-instance-card__collection">Instance</span>
          <div class="nft-instance-card__badges">
            <span v-if="itemType" class="nft-instance-card__type">{{ itemType }}</span>
            <nft-rarity-tag v-if="itemRarity" :value="itemRarity" />
            <q-badge
              v-if="isSoulbound"
              color="deep-purple-5"
              class="nft-instance-card__badge"
              title="Soulbound: the tracker reports this token as non-transferable. Soulbinding is irreversible."
            >
              Soulbound
            </q-badge>
            <q-badge
              v-if="isBurned"
              color="deep-orange-8"
              class="nft-instance-card__badge"
              title="Burned: the holder is the literal account &quot;null&quot;. The tracker keeps the row, and burned tokens still count against any max_count."
            >
              Burned
            </q-badge>
          </div>
        </div>
        <div class="nft-instance-card__holder">
          <span class="nft-instance-card__label">Holder</span>
          <span v-if="isBurned" class="nft-instance-card__burned">Burned (null holder)</span>
          <router-link
            v-else-if="holderValue"
            :to="accountPath(holderValue)"
            class="nft-instance-card__link"
          >
            @{{ holderValue }}
          </router-link>
          <span v-else class="nft-instance-card__muted">Holder unavailable</span>
        </div>
      </header>

      <section v-if="stats.length" class="nft-instance-card__stats" aria-label="Instance stats">
        <div v-for="stat in stats" :key="stat.key" class="nft-stat">
          <div class="nft-stat__head">
            <span class="nft-stat__label">{{ stat.label }}</span>
            <span class="nft-stat__numbers">
              <span class="nft-stat__value">{{ stat.display }}</span>
              <nft-rarity-tag v-if="stat.rarity" :value="stat.rarity" />
            </span>
          </div>
          <div class="nft-stat__track" aria-hidden="true">
            <span class="nft-stat__bar" :style="{ width: stat.percent + '%' }"></span>
          </div>
        </div>
      </section>

      <ul v-if="traits.length" class="nft-instance-card__traits" aria-label="Instance attributes">
        <li
          v-for="trait in traits"
          :key="trait.key"
          class="nft-trait"
          :class="trait.tone ? 'nft-trait--' + trait.tone : ''"
        >
          <span class="nft-trait__label">{{ trait.label }}</span>
          <span class="nft-trait__value">{{ trait.value }}</span>
        </li>
      </ul>

      <div v-if="tags.length" class="nft-instance-card__tags" role="group" aria-label="Tags">
        <span
          v-for="(tag, index) in tags"
          :key="tag + '-' + index"
          class="nft-instance-card__tag"
        >
          {{ tag }}
        </span>
      </div>

      <dl class="nft-instance-card__meta">
        <div class="nft-instance-card__meta-row">
          <dt>Instance id</dt>
          <dd>
            <code class="nft-instance-card__id">{{ instanceId || 'Unavailable' }}</code>
          </dd>
        </div>
        <div class="nft-instance-card__meta-row">
          <dt>Encoded block</dt>
          <dd>
            <template v-if="blockNum">
              <router-link :to="'/b/' + blockNum" class="nft-instance-card__link">
                Block #{{ blockNum }}
              </router-link>
              <span class="nft-instance-card__hint"> — the block encoded in the instance id</span>
            </template>
            <span v-else class="nft-instance-card__muted">Not decodable from the instance id</span>
          </dd>
        </div>
        <div class="nft-instance-card__meta-row">
          <dt>Created</dt>
          <dd :title="createdTitle || undefined">{{ createdLabel }}</dd>
        </div>
        <div class="nft-instance-card__meta-row">
          <dt>Updated</dt>
          <dd :title="updatedTitle || undefined">{{ updatedLabel }}</dd>
        </div>
      </dl>

      <p v-if="isSoulbound" class="nft-instance-card__note">
        Soulbound tokens cannot be transferred; the tracker indexes the soulbound flag as irreversible.
      </p>

      <div class="nft-instance-card__data">
        <span v-if="dataState === 'empty'" class="nft-instance-card__muted">
          No instance data stored.
        </span>
        <details v-else class="nft-instance-card__details">
          <summary class="nft-instance-card__summary">
            <span class="nft-instance-card__summary-label">Data</span>
            <span class="nft-instance-card__summary-preview">{{ dataSummary }}</span>
          </summary>
          <p v-if="dataState === 'invalid'" class="nft-instance-card__note">
            The tracker stored this value as text that is not valid JSON. Showing the raw value.
          </p>
          <pre class="nft-instance-card__pre">{{ dataInfo.pretty }}</pre>
        </details>
      </div>
    </div>
  </article>
</template>

<script>
import dayjs from 'src/utils/dayjs'
import {
  decodeNftInstanceId,
  normalizeNftTags,
  nftTypePath,
  parseNftInstanceData
} from 'src/services/hive/nftProtocol'
import { resolveNftMedia } from 'src/services/hive/nftMedia'
import { extractNftAttributes } from 'src/services/hive/nftAttributes'
import NftRarityTag from 'components/nft/NftRarityTag.vue'

function textValue (value) {
  if (value === null || value === undefined) return ''
  return String(value).trim()
}

function formatDate (value) {
  if (value === null || value === undefined || value === '') return ''
  const parsed = dayjs.utc(value)
  return parsed.isValid() ? parsed.format('D MMM YYYY, HH:mm') + ' UTC' : String(value)
}

function preview (text, max = 72) {
  const compact = String(text ?? '').replace(/\s+/g, ' ').trim()
  return compact.length > max ? compact.slice(0, max - 1) + '…' : compact
}

export default {
  name: 'NftInstanceCard',
  components: {
    NftRarityTag
  },
  props: {
    instance: { type: Object, required: true },
    collection: { type: Object, default: null }
  },
  data () {
    return {
      failedImageUrl: ''
    }
  },
  computed: {
    media () {
      return resolveNftMedia(this.instance, this.collection)
    },
    mediaUrl () {
      const url = this.media.url
      return url && url !== this.failedImageUrl ? url : ''
    },
    mediaAlt () {
      return this.media.alt
    },
    attributes () {
      return extractNftAttributes(this.instance)
    },
    itemName () {
      return this.media.name || this.attributes.name
    },
    itemType () {
      return this.attributes.type
    },
    itemRarity () {
      return this.attributes.rarity
    },
    serial () {
      return this.attributes.serial
    },
    stats () {
      return this.attributes.stats
    },
    traits () {
      return this.attributes.traits
    },
    instanceId () {
      return textValue(this.instance?.id)
    },
    holderValue () {
      return textValue(this.instance?.holder)
    },
    isBurned () {
      return this.holderValue === 'null'
    },
    isSoulbound () {
      return Boolean(this.instance?.soulbound)
    },
    tags () {
      return normalizeNftTags(this.instance?.tags)
    },
    decodedId () {
      return decodeNftInstanceId(this.instance?.id)
    },
    blockNum () {
      return this.decodedId?.blockNum || null
    },
    collectionPath () {
      const creator = textValue(this.collection?.creator)
      const symbol = textValue(this.collection?.symbol)
      return creator && symbol ? nftTypePath(creator, symbol) : ''
    },
    collectionLabel () {
      const name = textValue(this.collection?.name)
      if (name) return name
      const creator = textValue(this.collection?.creator)
      const symbol = textValue(this.collection?.symbol)
      return creator && symbol ? creator + '/' + symbol : 'Collection'
    },
    createdLabel () {
      return formatDate(this.instance?.created_at) || 'unavailable'
    },
    createdTitle () {
      return textValue(this.instance?.created_at)
    },
    updatedLabel () {
      return formatDate(this.instance?.updated_at) || 'unavailable'
    },
    updatedTitle () {
      return textValue(this.instance?.updated_at)
    },
    dataInfo () {
      return parseNftInstanceData(this.instance?.data)
    },
    dataState () {
      const info = this.dataInfo
      if (!info.ok) return 'invalid'
      if (info.value === null || info.value === undefined || !info.pretty) return 'empty'
      return 'json'
    },
    dataSummary () {
      if (this.dataState === 'invalid') {
        return 'Not valid JSON · ' + preview(this.dataInfo.pretty)
      }
      const value = this.dataInfo.value
      let shape
      if (Array.isArray(value)) {
        shape = value.length + ' item' + (value.length === 1 ? '' : 's')
      } else if (value && typeof value === 'object') {
        const keys = Object.keys(value)
        shape = keys.length + ' key' + (keys.length === 1 ? '' : 's')
        if (keys.length) {
          shape += ': ' + keys.slice(0, 4).join(', ') + (keys.length > 4 ? ', …' : '')
        }
      } else {
        shape = typeof value
      }
      return shape + ' · ' + preview(this.dataInfo.pretty)
    }
  },
  methods: {
    accountPath (account) {
      return '/@' + encodeURIComponent(account)
    },
    onImageError () {
      this.failedImageUrl = this.media.url
    }
  }
}
</script>

<style scoped>
.nft-instance-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-4);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-card);
  color: var(--c-text);
  min-width: 0;
}

.nft-instance-card__media {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 200px;
  margin: 0;
  padding: var(--space-3);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-md);
  background: linear-gradient(
    155deg,
    color-mix(in srgb, var(--c-link) 12%, var(--c-surface-2)),
    var(--c-surface-2)
  );
  overflow: hidden;
}

.nft-instance-card__media img {
  display: block;
  width: auto;
  height: auto;
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}

.nft-instance-card__serial {
  position: absolute;
  top: var(--space-2);
  right: var(--space-2);
  padding: 0.1rem 0.4rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-pill);
  background: var(--c-surface-glass);
  color: var(--c-text-soft);
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: var(--fs-2xs);
  font-weight: 600;
  line-height: 1.5;
}

.nft-instance-card__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.nft-instance-card--burned {
  border-color: color-mix(in srgb, var(--c-warning) 35%, transparent);
  background: color-mix(in srgb, var(--c-warning) 4%, var(--c-card));
}

.nft-instance-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.nft-instance-card__ident {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-width: 0;
}

.nft-instance-card__name {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.nft-instance-card__collection {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  line-height: 1.25;
  overflow-wrap: anywhere;
  text-decoration: none;
}

.nft-instance-card__name + .nft-instance-card__collection {
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  font-weight: 500;
}

a.nft-instance-card__collection:hover {
  color: var(--c-link-hover);
  text-decoration: underline;
}

.nft-instance-card__badges {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  flex-wrap: wrap;
}

.nft-instance-card__type {
  display: inline-flex;
  align-items: center;
  padding: 0.1rem 0.45rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
  color: var(--c-text-soft);
  font-size: var(--fs-2xs);
  font-weight: 600;
  line-height: 1.5;
  white-space: nowrap;
}

.nft-instance-card__stats {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: var(--space-3);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.nft-stat {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  min-width: 0;
}

.nft-stat__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.nft-stat__label {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.nft-stat__numbers {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.nft-stat__value {
  color: var(--c-text);
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: var(--fs-xs);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.nft-stat__track {
  height: 5px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--c-text) 8%, transparent);
  overflow: hidden;
}

.nft-stat__bar {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--c-primary), var(--c-link));
}

.nft-instance-card__traits {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(112px, 1fr));
  gap: 0.35rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.nft-trait {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
  padding: 0.35rem 0.5rem;
  border: 1px solid var(--c-border-subtle);
  border-left: 3px solid var(--c-border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.nft-trait--red {
  border-left-color: var(--c-negative);
}

.nft-trait--blue {
  border-left-color: var(--c-link);
}

.nft-trait--green {
  border-left-color: var(--c-positive);
}

.nft-trait--yellow {
  border-left-color: var(--c-warning);
}

.nft-trait--purple {
  border-left-color: var(--c-accent);
}

.nft-trait__label {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.nft-trait__value {
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.nft-instance-card__badge {
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.02em;
}

.nft-instance-card__holder {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.15rem;
  min-width: 0;
  text-align: right;
}

.nft-instance-card__label {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.nft-instance-card__burned {
  color: var(--c-warning-soft);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.nft-instance-card__link {
  color: var(--c-link);
  font-size: var(--fs-xs);
  text-decoration: none;
  overflow-wrap: anywhere;
}

.nft-instance-card__link:hover {
  color: var(--c-link-hover);
  text-decoration: underline;
}

.nft-instance-card__muted {
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
}

.nft-instance-card__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.nft-instance-card__tag {
  padding: 0.1rem 0.45rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
  color: var(--c-text-soft);
  font-size: var(--fs-2xs);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.nft-instance-card__meta {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  margin: 0;
  font-size: var(--fs-2xs);
}

.nft-instance-card__meta-row {
  display: flex;
  gap: var(--space-2);
  align-items: baseline;
  justify-content: space-between;
  min-width: 0;
}

.nft-instance-card__meta-row dt {
  flex: 0 0 auto;
  color: var(--c-text-faint);
}

.nft-instance-card__meta-row dd {
  margin: 0;
  color: var(--c-text-soft);
  text-align: right;
  min-width: 0;
  overflow-wrap: anywhere;
}

.nft-instance-card__id {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  overflow-wrap: anywhere;
  word-break: break-all;
}

.nft-instance-card__hint {
  color: var(--c-text-faint);
}

.nft-instance-card__note {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.nft-instance-card__data {
  padding-top: var(--space-2);
  border-top: 1px solid var(--c-border-subtle);
  min-width: 0;
}

.nft-instance-card__details {
  min-width: 0;
}

.nft-instance-card__summary {
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
  cursor: pointer;
  color: var(--c-text-soft);
  font-size: var(--fs-2xs);
  min-width: 0;
}

.nft-instance-card__summary-label {
  flex: 0 0 auto;
  color: var(--c-text);
  font-weight: 600;
}

.nft-instance-card__summary-preview {
  color: var(--c-text-faint);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

.nft-instance-card__pre {
  max-height: 320px;
  margin: var(--space-2) 0 0;
  padding: var(--space-3);
  overflow: auto;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-md);
  background: var(--c-code-bg);
  color: var(--c-code-text);
  font-size: var(--fs-2xs);
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

@media (max-width: 599px) {
  .nft-instance-card__media {
    height: 180px;
  }

  .nft-instance-card__head {
    flex-direction: column;
  }

  .nft-instance-card__holder {
    align-items: flex-start;
    text-align: left;
  }
}
</style>
