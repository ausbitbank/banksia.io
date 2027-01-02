<template>
  <q-dialog :model-value="modelValue" @update:model-value="$emit('update:modelValue', $event)">
    <q-card class="follow-manager">
      <q-card-section>
        <div class="follow-manager__head">
          <div>
            <div class="follow-manager__eyebrow">{{ $t('followManager.eyebrow') }}</div>
            <h2 class="follow-manager__title">{{ $t('followManager.title') }}</h2>
            <p class="follow-manager__hint">
              {{ $t('followManager.hint') }}
            </p>
          </div>
          <q-btn flat dense round icon="close" :aria-label="$t('followManager.closeAria')" v-close-popup />
        </div>

        <div class="follow-manager__add">
          <q-input
            v-model="draft"
            dense
            outlined
            :label="$t('followManager.addTagLabel')"
            placeholder="#photography or hive-123456"
            :aria-label="$t('followManager.addTagAria')"
            @keyup.enter="add"
          />
          <q-btn unelevated no-caps color="primary" :label="$t('common.add')" :aria-label="$t('followManager.addTagButtonAria')" :disable="!draft.trim()" @click="add" />
        </div>

        <section class="follow-manager__section" aria-labelledby="follow-manager-tags">
          <div class="follow-manager__section-head">
            <h3 id="follow-manager-tags">{{ $t('followManager.tags') }}</h3>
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
                :aria-label="$t('followManager.stopFollowingTag', { tag })"
                @click="removeTag(tag)"
              />
            </q-chip>
          </div>
          <p v-else class="follow-manager__empty">{{ $t('followManager.noTags') }}</p>
        </section>

        <section class="follow-manager__section" aria-labelledby="follow-manager-communities">
          <div class="follow-manager__section-head">
            <h3 id="follow-manager-communities">{{ $t('followManager.communities') }}</h3>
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
              <router-link
                class="follow-manager__community-link"
                :to="'/c/' + community + '/trending'"
                :aria-label="visitLinkLabel(community)"
                @click="markVisited(community)"
              >{{ community }}</router-link>
              <span
                v-if="badgeFor(community).hasNew"
                class="follow-manager__new"
                :title="$t('followManager.newPostsSince', { count: badgeFor(community).count })"
              ><span aria-hidden="true">{{ badgeFor(community).count }}</span><span class="sr-only">{{ $t('followManager.newPostsSince', { count: badgeFor(community).count }) }}</span></span>
              <q-btn
                class="follow-manager__chip-remove"
                flat
                dense
                round
                size="xs"
                icon="close"
                :aria-label="$t('followManager.stopFollowingCommunity', { community })"
                @click="removeCommunity(community)"
              />
            </q-chip>
          </div>
          <p v-else class="follow-manager__empty">{{ $t('followManager.noCommunities') }}</p>
        </section>

        <section class="follow-manager__section" aria-labelledby="follow-manager-authors">
          <div class="follow-manager__section-head">
            <h3 id="follow-manager-authors">{{ $t('followManager.people') }}</h3>
            <span>{{ authors.length }}</span>
          </div>
          <div class="follow-manager__add follow-manager__add--compact">
            <q-input
              v-model="authorDraft"
              dense
              outlined
              :label="$t('followManager.addAccountLabel')"
              placeholder="@alice"
              :aria-label="$t('followManager.addAccountAria')"
              @keyup.enter="addAuthor"
            />
            <q-btn
              unelevated
              no-caps
              color="primary"
              :label="$t('common.add')"
              :aria-label="$t('followManager.addAccountButtonAria')"
              :disable="!authorDraft.trim() || authors.length >= maxAuthors"
              @click="addAuthor"
            />
          </div>
          <p v-if="authors.length >= maxAuthors" class="follow-manager__empty">
            {{ $t('followManager.authorLimit', { count: maxAuthors }) }}
          </p>
          <div v-if="authors.length" class="follow-manager__chips">
            <q-chip
              v-for="author in authors"
              :key="author"
              dense
              color="grey-9"
              text-color="white"
            >
              <router-link class="follow-manager__community-link" :to="'/@' + author">@{{ author }}</router-link>
              <q-btn
                class="follow-manager__chip-remove"
                flat
                dense
                round
                size="xs"
                icon="close"
                :aria-label="$t('followManager.stopFollowingAuthor', { author })"
                @click="removeAuthor(author)"
              />
            </q-chip>
          </div>
          <p v-else class="follow-manager__empty">{{ $t('followManager.noAuthors') }}</p>
        </section>

        <div class="follow-manager__actions">
          <q-btn flat no-caps icon="download" :label="$t('followManager.exportJson')" @click="exportJson" />
          <q-btn flat no-caps icon="upload" :label="$t('followManager.importJson')" @click="$refs.fileInput.click()" />
          <q-btn flat no-caps icon="download" :label="$t('followManager.exportPeople')" @click="exportAuthors" />
          <q-btn flat no-caps icon="upload" :label="$t('followManager.importPeople')" @click="$refs.authorsInput.click()" />
          <q-btn flat no-caps icon="upload_file" :label="$t('followManager.importOpml')" @click="$refs.opmlInput.click()" />
          <q-btn flat no-caps icon="rss_feed" :label="$t('followManager.exportOpml')" @click="exportOpml" />
          <input
            ref="fileInput"
            class="follow-manager__file"
            type="file"
            accept="application/json,.json"
            :aria-label="$t('followManager.importJsonAria')"
            @change="importFile"
          />
          <input
            ref="authorsInput"
            class="follow-manager__file"
            type="file"
            accept="application/json,.json"
            :aria-label="$t('followManager.importAuthorsAria')"
            @change="importAuthorsFile"
          />
          <input
            ref="opmlInput"
            class="follow-manager__file"
            type="file"
            accept=".opml,.xml,application/xml,text/xml"
            :aria-label="$t('followManager.importOpmlAria')"
            @change="importOpmlFile"
          />
        </div>
        <p v-if="message" class="follow-manager__message" role="status">{{ message }}</p>

        <p class="follow-manager__note">
          {{ $t('followManager.note') }}
        </p>
        <p v-if="accountCommunityCount" class="follow-manager__note">
          {{ $t('followManager.accountCommunityNote', { count: accountCommunityCount }) }}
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
import {
  MAX_LOCAL_AUTHORS,
  addLocalAuthor,
  importLocalAuthors,
  normalizeLocalAuthor,
  readLocalAuthors,
  removeLocalAuthor,
  serializeLocalAuthors,
  writeLocalAuthors
} from 'src/services/localAuthors'
import {
  emptyLocalVisits,
  markCommunityVisitedInBrowser,
  postsSinceVisit,
  readBrowserVisits,
  subscribeLocalVisits
} from 'src/services/localVisits'
import { fetchCommunityRecentPosts } from 'src/services/feed/communityVisits'
import { buildOpml, importOpml, opmlFilename } from 'src/services/opml'

function browserStorage () {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

export default {
  name: 'FollowManager',
  props: {
    modelValue: { type: Boolean, default: false },
    accountCommunityCount: { type: Number, default: 0 }
  },
  emits: ['update:modelValue', 'change'],
  data () {
    return {
      draft: '',
      authorDraft: '',
      authors: [],
      message: '',
      visits: emptyLocalVisits(),
      communityPosts: {},
      visitLoadSeq: 0,
      visitsUnsubscribe: null,
      maxAuthors: MAX_LOCAL_AUTHORS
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
    },
    communityBadges () {
      const badges = {}
      for (const community of this.communities) {
        badges[community] = postsSinceVisit(this.visits, community, this.communityPosts[community] || [])
      }
      return badges
    }
  },
  watch: {
    modelValue (open) {
      if (open) {
        this.store.load()
        this.loadAuthors()
        this.refreshVisits()
        this.refreshCommunityActivity()
        this.message = ''
      }
    },
    communities: {
      deep: true,
      handler () {
        if (this.modelValue) this.refreshCommunityActivity()
      }
    }
  },
  created () {
    this.loadAuthors()
    this.refreshVisits()
    this.visitsUnsubscribe = subscribeLocalVisits(() => this.refreshVisits())
  },
  beforeUnmount () {
    if (this.visitsUnsubscribe) this.visitsUnsubscribe()
  },
  methods: {
    loadAuthors () {
      this.authors = readLocalAuthors(browserStorage()).authors
    },
    refreshVisits () {
      this.visits = readBrowserVisits()
    },
    badgeFor (community) {
      return this.communityBadges[community] || { firstVisit: true, hasNew: false, count: 0 }
    },
    visitLinkLabel (community) {
      const badge = this.badgeFor(community)
      if (badge.hasNew) {
        return this.$t('followManager.visitLinkNew', { community, count: badge.count })
      }
      return this.$t('followManager.visitLink', { community })
    },
    markVisited (community) {
      markCommunityVisitedInBrowser(community)
      this.refreshVisits()
    },
    async refreshCommunityActivity () {
      const seq = ++this.visitLoadSeq
      const communities = this.communities.slice(0)
      if (!communities.length) {
        this.communityPosts = {}
        return
      }
      const posts = await fetchCommunityRecentPosts(communities)
      if (seq !== this.visitLoadSeq) return
      this.communityPosts = posts
    },
    addAuthor () {
      const draft = this.authorDraft.trim()
      if (!draft) return
      const name = normalizeLocalAuthor(draft)
      if (!name) {
        this.message = this.$t('followManager.validAccount')
        return
      }
      if (this.authors.includes(name)) {
        this.message = this.$t('followManager.accountAlreadyFollowed', { name })
        return
      }
      if (this.authors.length >= MAX_LOCAL_AUTHORS) {
        this.message = this.$t('followManager.authorLimit', { count: MAX_LOCAL_AUTHORS })
        return
      }
      const next = addLocalAuthor({ authors: this.authors }, name)
      writeLocalAuthors(browserStorage(), next)
      this.authors = next.authors
      this.authorDraft = ''
      this.message = ''
      this.$emit('change')
    },
    removeAuthor (author) {
      const next = removeLocalAuthor({ authors: this.authors }, author)
      writeLocalAuthors(browserStorage(), next)
      this.authors = next.authors
      this.message = ''
      this.$emit('change')
    },
    exportAuthors () {
      const date = new Date().toISOString().slice(0, 10)
      this.download(
        'banksia-authors-' + date + '.json',
        serializeLocalAuthors({ authors: this.authors }),
        'application/json'
      )
    },
    async importAuthorsFile (event) {
      const file = event?.target?.files?.[0]
      if (event?.target) event.target.value = ''
      if (!file) return
      try {
        const result = importLocalAuthors(await file.text())
        if (result.error) {
          this.message = result.error
          return
        }
        writeLocalAuthors(browserStorage(), result.state)
        this.authors = result.state.authors
        this.message = result.skipped
          ? this.$t('followManager.importedPeopleSkipped', { count: result.state.authors.length, skipped: result.skipped })
          : this.$t('followManager.importedPeople', { count: result.state.authors.length })
        this.$emit('change')
      } catch {
        this.message = this.$t('searchPage.readFileFailed')
      }
    },
    add () {
      const draft = this.draft.trim()
      if (!draft) return
      const before = this.store.count
      if (isCommunityName(draft) || /^hive-/i.test(draft)) this.store.addCommunity(draft)
      else this.store.addTag(draft)
      if (this.store.count === before) {
        this.message = this.$t('followManager.invalidTag')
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
          ? this.$t('followManager.importedFollowsSkipped', { count: result.state.tags.length + result.state.communities.length, skipped: result.skipped })
          : this.$t('followManager.importedFollows', { count: result.state.tags.length + result.state.communities.length })
      } catch {
        this.message = this.$t('searchPage.readFileFailed')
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
        const skipped = result.skipped ? this.$t('followManager.skippedRows', { count: result.skipped }) : ''
        this.message = added
          ? this.$t('followManager.importedNewFollows', { count: added, skipped })
          : this.$t('followManager.noNewFollows')
      } catch {
        this.message = this.$t('searchPage.readFileFailed')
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

.follow-manager__add--compact {
  margin-top: 0.4rem;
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

.follow-manager__community-link {
  color: inherit;
  text-decoration: none;
}

.follow-manager__community-link:hover,
.follow-manager__community-link:focus-visible {
  text-decoration: underline;
}

.follow-manager__new {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.25em;
  margin-left: 0.35rem;
  padding: 0 0.3em;
  border-radius: 999px;
  background: color-mix(in srgb, var(--c-link) 70%, transparent);
  color: #fff;
  font-size: var(--fs-2xs);
  font-weight: 600;
  line-height: 1.45;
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
