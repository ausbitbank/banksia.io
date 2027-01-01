<template>
  <component
    :is="wrapperTag"
    :to="collectionPath || undefined"
    class="nft-collection-card"
    :class="{ 'nft-collection-card--static': !collectionPath }"
  >
    <nft-collection-glyph :type="type" size="banner" />

    <div class="nft-collection-card__head">
      <span class="nft-collection-card__symbol">{{ symbol || '—' }}</span>
      <span class="nft-collection-card__updated">Updated {{ updatedLabel }}</span>
    </div>

    <h3 class="nft-collection-card__name">{{ name || 'Unnamed collection' }}</h3>

    <dl class="nft-collection-card__meta">
      <div class="nft-collection-card__row">
        <dt>Creator</dt>
        <dd>{{ creator ? '@' + creator : 'Unavailable' }}</dd>
      </div>
      <div class="nft-collection-card__row">
        <dt>Owner</dt>
        <dd>{{ owner ? '@' + owner : 'Unavailable' }}</dd>
      </div>
      <div class="nft-collection-card__row nft-collection-card__row--stack">
        <dt>Authorized issuers ({{ issuers.length }})</dt>
        <dd v-if="issuers.length" class="nft-collection-card__issuer-list">
          <span
            v-for="(issuer, index) in issuers"
            :key="issuer + '-' + index"
            class="nft-collection-card__issuer"
          >
            @{{ issuer }}
          </span>
        </dd>
        <dd v-else>None listed</dd>
      </div>
    </dl>
  </component>
</template>

<script>
import { RouterLink } from 'vue-router'
import dayjs from 'src/utils/dayjs'
import { nftTypePath } from 'src/services/hive/nftProtocol'
import NftCollectionGlyph from 'components/nft/NftCollectionGlyph.vue'

function textValue (value) {
  if (value === null || value === undefined) return ''
  return String(value).trim()
}

function formatDate (value) {
  if (value === null || value === undefined || value === '') return ''
  const parsed = dayjs.utc(value)
  return parsed.isValid() ? parsed.format('D MMM YYYY, HH:mm') + ' UTC' : String(value)
}

export default {
  name: 'NftCollectionCard',
  components: {
    NftCollectionGlyph
  },
  props: {
    type: { type: Object, required: true }
  },
  computed: {
    creator () {
      return textValue(this.type?.creator)
    },
    symbol () {
      return textValue(this.type?.symbol)
    },
    name () {
      return textValue(this.type?.name)
    },
    owner () {
      return textValue(this.type?.owner)
    },
    issuers () {
      const list = this.type?.authorized_issuers ?? this.type?.issuers
      if (!Array.isArray(list)) return []
      return list.map(value => textValue(value)).filter(Boolean)
    },
    updatedLabel () {
      return formatDate(this.type?.updated_at) || 'unavailable'
    },
    collectionPath () {
      return this.creator && this.symbol ? nftTypePath(this.creator, this.symbol) : ''
    },
    wrapperTag () {
      return this.collectionPath ? RouterLink : 'div'
    }
  }
}
</script>

<style scoped>
.nft-collection-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  height: 100%;
  min-width: 0;
  padding: var(--space-4);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-lg);
  background: var(--c-card);
  color: var(--c-text);
  text-decoration: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.nft-collection-card:not(.nft-collection-card--static):hover {
  border-color: var(--c-link);
  box-shadow: var(--shadow-card);
  text-decoration: none;
}

.nft-collection-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.nft-collection-card__symbol {
  display: inline-flex;
  align-items: center;
  padding: 0.1rem 0.5rem;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-link) 14%, transparent);
  color: var(--c-link-hover);
  font-family: var(--font-mono);
  font-size: var(--fs-2xs);
  font-weight: 600;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.nft-collection-card__updated {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.nft-collection-card__name {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.nft-collection-card__meta {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  margin: 0;
  font-size: var(--fs-2xs);
}

.nft-collection-card__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  min-width: 0;
}

.nft-collection-card__row dt {
  flex: 0 0 auto;
  color: var(--c-text-faint);
}

.nft-collection-card__row dd {
  margin: 0;
  min-width: 0;
  color: var(--c-text-soft);
  text-align: right;
  overflow-wrap: anywhere;
}

.nft-collection-card__row--stack {
  flex-direction: column;
  align-items: flex-start;
  gap: 0.2rem;
}

.nft-collection-card__row--stack dd {
  text-align: left;
}

.nft-collection-card__issuer-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}

.nft-collection-card__issuer {
  padding: 0.05rem 0.4rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-pill);
  color: var(--c-text-soft);
  font-size: var(--fs-2xs);
  line-height: 1.5;
  overflow-wrap: anywhere;
}
</style>
