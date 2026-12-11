<template>
  <q-dialog :model-value="modelValue" @update:model-value="$emit('update:modelValue', $event)">
    <q-card class="follow-manager">
      <q-card-section>
        <div class="follow-manager__head">
          <div>
            <div class="follow-manager__eyebrow">Local follows</div>
            <h2 class="follow-manager__title">Your Hive topics</h2>
            <p class="follow-manager__hint">
              Saved in this browser. Signing in does not publish them, and no key is needed.
            </p>
          </div>
          <q-btn flat dense round icon="close" aria-label="Close follow manager" v-close-popup />
        </div>

        <div class="follow-manager__add">
          <q-input
            v-model="draft"
            dense
            outlined
            label="Add a tag or community"
            placeholder="#photography or hive-123456"
            aria-label="Add a tag or community to follow"
            @keyup.enter="add"
          />
          <q-btn unelevated no-caps color="primary" label="Add" :disable="!draft.trim()" @click="add" />
        </div>

        <section class="follow-manager__section" aria-labelledby="follow-manager-tags">
          <div class="follow-manager__section-head">
            <h3 id="follow-manager-tags">Tags</h3>
            <span>{{ tags.length }}</span>
          </div>
          <div v-if="tags.length" class="follow-manager__chips">
            <q-chip
              v-for="tag in tags"
              :key="tag"
              dense
              color="grey-9"
              text-color="white"
            >
              #{{ tag }}
              <q-btn
                class="follow-manager__chip-remove"
                flat
                dense
                round
                size="xs"
                icon="close"
                :aria-label="'Stop following #' + tag"
                @click="removeTag(tag)"
              />
            </q-chip>
          </div>
          <p v-else class="follow-manager__empty">No tags yet.</p>
        </section>

        <section class="follow-manager__section" aria-labelledby="follow-manager-communities">
          <div class="follow-manager__section-head">
            <h3 id="follow-manager-communities">Communities</h3>
            <span>{{ communities.length }}</span>
          </div>
          <div v-if="communities.length" class="follow-manager__chips">
            <q-chip
              v-for="community in communities"
              :key="community"
              dense
              color="grey-9"
              text-color="white"
            >
              {{ community }}
              <q-btn
                class="follow-manager__chip-remove"
                flat
                dense
                round
                size="xs"
                icon="close"
                :aria-label="'Stop following ' + community"
                @click="removeCommunity(community)"
              />
            </q-chip>
          </div>
          <p v-else class="follow-manager__empty">No communities yet.</p>
        </section>

        <div class="follow-manager__actions">
          <q-btn flat no-caps icon="download" label="Export JSON" @click="exportJson" />
          <q-btn flat no-caps icon="upload" label="Import JSON" @click="$refs.fileInput.click()" />
          <q-btn flat no-caps icon="upload_file" label="Import OPML" @click="$refs.opmlInput.click()" />
          <q-btn flat no-caps icon="rss_feed" label="Export OPML" @click="exportOpml" />
          <input
            ref="fileInput"
            class="follow-manager__file"
            type="file"
            accept="application/json,.json"
            aria-label="Import local follows JSON file"
            @change="importFile"
          />
          <input
            ref="opmlInput"
            class="follow-manager__file"
            type="file"
            accept=".opml,.xml,application/xml,text/xml"
            aria-label="Import local follows OPML file"
            @change="importOpmlFile"
          />
        </div>
        <p v-if="message" class="follow-manager__message" role="status">{{ message }}</p>

        <p class="follow-manager__note">
          These follows only change what this browser shows. Your Hive account is untouched until you
          choose to follow something on chain.
        </p>
        <p v-if="accountCommunityCount" class="follow-manager__note">
          Your Hive account also follows {{ accountCommunityCount }}
          {{ accountCommunityCount === 1 ? 'community' : 'communities' }}. Those are read-only here
          and are already included in My topics.
        </p>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script>
import { useLocalSubscriptionsStore } from 'src/stores/localSubscriptions'
import { isCommunityName } from 'src/services/community/communityIdentity'
import {
  importLocalSubscriptions,
  serializeLocalSubscriptions
} from 'src/services/localSubscriptions'
import { buildOpml, importOpml, opmlFilename } from 'src/services/opml'

export default {
  name: 'FollowManager',
  props: {
    modelValue: { type: Boolean, default: false },
    accountCommunityCount: { type: Number, default: 0 }
  },
  emits: ['update:modelValue'],
  data () {
    return {
      draft: '',
      message: ''
    }
  },
  computed: {
    store () {
      return useLocalSubscriptionsStore()
    },
    tags () {
      return this.store.tags
    },
    communities () {
      return this.store.communities
    }
  },
  watch: {
    modelValue (open) {
      if (open) {
        this.store.load()
        this.message = ''
      }
    }
  },
  methods: {
    add () {
      const draft = this.draft.trim()
      if (!draft) return
      const before = this.store.count
      if (isCommunityName(draft) || /^hive-/i.test(draft)) this.store.addCommunity(draft)
      else this.store.addTag(draft)
      if (this.store.count === before) {
        this.message = 'Enter a Hive tag or a community id such as hive-123456.'
        return
      }
      this.draft = ''
      this.message = ''
    },
    removeTag (tag) {
      this.store.removeTag(tag)
    },
    removeCommunity (community) {
      this.store.removeCommunity(community)
    },
    download (filename, text, type) {
      if (typeof document === 'undefined' || typeof URL === 'undefined') return
      const blob = new Blob([text], { type })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.rel = 'noopener'
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    },
    exportJson () {
      const date = new Date().toISOString().slice(0, 10)
      this.download(
        'banksia-follows-' + date + '.json',
        serializeLocalSubscriptions(this.store),
        'application/json'
      )
    },
    exportOpml () {
      this.download(opmlFilename(), buildOpml({ state: this.store }), 'text/x-opml')
    },
    async importFile (event) {
      const file = event?.target?.files?.[0]
      if (event?.target) event.target.value = ''
      if (!file) return
      try {
        const text = await file.text()
        const result = importLocalSubscriptions(text)
        if (result.error) {
          this.message = result.error
          return
        }
        this.store.replace(result.state)
        this.message = result.skipped
          ? 'Imported ' + (result.state.tags.length + result.state.communities.length) + ' follows; ' + result.skipped + ' rows skipped.'
          : 'Imported ' + (result.state.tags.length + result.state.communities.length) + ' follows.'
      } catch {
        this.message = 'Could not read that file.'
      }
    },
    async importOpmlFile (event) {
      const file = event?.target?.files?.[0]
      if (event?.target) event.target.value = ''
      if (!file) return
      try {
        const result = importOpml(await file.text())
        if (result.error) {
          this.message = result.error
          return
        }
        const before = this.store.count
        this.store.merge(result.state)
        const added = this.store.count - before
        const skipped = result.skipped ? '; ' + result.skipped + ' rows skipped' : ''
        this.message = added
          ? 'Imported ' + added + ' new follow' + (added === 1 ? '' : 's') + skipped + '.'
          : 'No new follows; everything in that file is already here.'
      } catch {
        this.message = 'Could not read that file.'
      }
    }
  }
}
</script>

<style scoped>
.follow-manager {
  width: 540px;
  max-width: 94vw;
  background: var(--c-surface-1);
}

.follow-manager__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
}

.follow-manager__eyebrow {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.follow-manager__title {
  margin: 0.15rem 0 0;
  font-size: var(--fs-lg);
}

.follow-manager__hint,
.follow-manager__note,
.follow-manager__empty {
  margin: 0.3rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.follow-manager__add {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  margin-top: var(--space-3);
}

.follow-manager__add .q-field {
  flex: 1;
  min-width: 0;
}

.follow-manager__section {
  margin-top: var(--space-3);
  padding-top: var(--space-3);
  border-top: 1px solid var(--border-subtle);
}

.follow-manager__section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
}

.follow-manager__section-head h3 {
  margin: 0;
  font-size: var(--fs-sm);
}

.follow-manager__section-head span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.follow-manager__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin-top: 0.4rem;
}

.follow-manager__chip-remove {
  margin-left: 0.2rem;
  color: currentColor;
}

.follow-manager__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin-top: var(--space-3);
  padding-top: var(--space-3);
  border-top: 1px solid var(--border-subtle);
}

.follow-manager__file {
  display: none;
}

.follow-manager__message {
  margin: 0.4rem 0 0;
  color: var(--c-warning);
  font-size: var(--fs-xs);
}

.follow-manager__note {
  margin-top: var(--space-3);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}
</style>
