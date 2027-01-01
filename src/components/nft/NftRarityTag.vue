<template>
  <span class="nft-rarity-tag" :class="tone ? 'nft-rarity-tag--' + tone : ''">{{ text }}</span>
</template>

<script>
import { rarityTone } from 'src/services/hive/nftAttributes'

export default {
  name: 'NftRarityTag',
  props: {
    value: { type: String, default: '' }
  },
  computed: {
    text () {
      return String(this.value ?? '').trim()
    },
    tone () {
      return rarityTone(this.text)
    }
  }
}
</script>

<style scoped>
.nft-rarity-tag {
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

.nft-rarity-tag--common {
  color: var(--c-text-soft);
}

.nft-rarity-tag--uncommon {
  border-color: color-mix(in srgb, var(--c-positive) 35%, transparent);
  background: color-mix(in srgb, var(--c-positive) 10%, transparent);
  color: var(--c-positive-soft);
}

.nft-rarity-tag--rare {
  border-color: color-mix(in srgb, var(--c-link) 40%, transparent);
  background: color-mix(in srgb, var(--c-link) 12%, transparent);
  color: var(--c-link-hover);
}

.nft-rarity-tag--epic {
  border-color: color-mix(in srgb, var(--c-accent) 45%, transparent);
  background: color-mix(in srgb, var(--c-accent) 16%, transparent);
  color: var(--c-accent-soft);
}

.nft-rarity-tag--legendary {
  border-color: color-mix(in srgb, var(--c-warning) 45%, transparent);
  background: color-mix(in srgb, var(--c-warning) 14%, transparent);
  color: var(--c-warning-soft);
}

.nft-rarity-tag--mythic {
  border-color: color-mix(in srgb, var(--c-secondary) 45%, transparent);
  background: color-mix(in srgb, var(--c-secondary) 14%, transparent);
  color: var(--c-text);
}
</style>
