<template>
  <q-page class="sfo">
    <div class="sfo-wrap">
      <short-form-feed />

      <section class="sfo-browse" aria-labelledby="sfo-browse-title">
        <div class="sfo-browse__head">
          <div>
            <div class="home-eyebrow">{{ $t('shortForm.byApp') }}</div>
            <h2 id="sfo-browse-title" class="sfo-browse__title">{{ $t('shortForm.browseSingleFormat') }}</h2>
          </div>
        </div>

        <nav class="sfo-formats" :aria-label="$t('shortForm.formatsAria')">
          <router-link
            v-for="profile in formats"
            :key="profile.id"
            :to="{ name: 'short-form', params: { formatId: profile.id } }"
            class="sfo-card home-card"
            :style="{ '--card-accent': profile.color }"
          >
            <span class="sfo-card__head">
              <q-icon :name="profile.icon" size="22px" aria-hidden="true" />
              <span class="sfo-card__labels">
                <span class="sfo-card__title">{{ profile.label }}</span>
                <span class="sfo-card__app">{{ profile.app }}</span>
              </span>
              <q-icon name="arrow_forward" size="16px" class="sfo-card__arrow" aria-hidden="true" />
            </span>
            <span class="sfo-card__desc">{{ profile.description }}</span>
            <span class="sfo-card__preview" aria-hidden="true">
              <img
                v-if="previewImage(profile.id)"
                :src="previewImage(profile.id)"
                alt=""
                loading="lazy"
                decoding="async"
                referrerpolicy="no-referrer"
              />
              <span v-else class="sfo-card__placeholder">{{ profile.mode === 'container' ? $t('shortForm.commentsOnContainerPosts') : $t('shortForm.topLevelPostsInTag', { tag: profile.tag }) }}</span>
            </span>
          </router-link>
        </nav>
      </section>
    </div>
  </q-page>
</template>

<script>
import { t } from 'src/i18n'
import { setPageMeta } from 'src/utils/pageMeta'
import { fetchShortFormFeed, shortFormatList, shortMedia } from 'src/services/shortForm/shortForm'
import ShortFormFeed from 'components/shortForm/ShortFormFeed.vue'

export default {
  name: 'ShortFormIndex',
  components: { ShortFormFeed },
  data () {
    return {
      formats: shortFormatList(),
      previews: {}
    }
  },
  mounted () {
    setPageMeta({
      title: t('shortForm.metaTitle'),
      description: t('shortForm.metaDescription'),
      url: '/shorts'
    })
    this.loadPreviews()
  },
  methods: {
    /** A representative image per format, so each card shows real content. */
    async loadPreviews () {
      const results = await Promise.allSettled(this.formats.map(async profile => {
        const items = await fetchShortFormFeed(profile.id, { limit: 4 })
        for (const item of items) {
          const media = shortMedia(item, { limit: 1 })
          if (media.length && media[0].kind === 'image') return [profile.id, media[0].url]
        }
        return [profile.id, '']
      }))
      const next = {}
      for (const result of results) {
        if (result.status === 'fulfilled') next[result.value[0]] = result.value[1]
      }
      this.previews = next
    },
    previewImage (formatId) {
      return this.previews[formatId] || ''
    }
  }
}
</script>

<style scoped>
.sfo {
  padding-bottom: var(--space-6);
}

.sfo-wrap {
  width: 100%;
  max-width: 1180px;
  margin: 0 auto;
  padding: var(--space-4) var(--space-4) var(--space-6);
}

.sfo-head__subtitle {
  max-width: 74ch;
  margin: 0.35rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
}

.sfo-browse {
  margin-top: var(--space-6);
  padding-top: var(--space-4);
  border-top: 1px solid var(--border-subtle);
}

.sfo-browse__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-2);
}

.sfo-browse__title {
  margin: 0.15rem 0 0;
  color: var(--c-text);
  font-size: 1.15rem;
}

.sfo-formats {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: var(--space-3);
  margin-top: var(--space-3);
}

.sfo-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--border-subtle);
  border-top: 3px solid var(--card-accent, var(--c-link));
  color: inherit;
  text-decoration: none;
  transition: border-color 0.15s ease, transform 0.15s ease;
}

.sfo-card:hover {
  border-color: var(--card-accent, var(--c-link));
  text-decoration: none;
  transform: translateY(-1px);
}

.sfo-card__head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--card-accent, var(--c-link));
}

.sfo-card__labels {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.sfo-card__title {
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 700;
}

.sfo-card__app {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.sfo-card__arrow {
  color: var(--c-text-faint);
}

.sfo-card__desc {
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.sfo-card__preview {
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  min-height: 96px;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-shadow) 28%, transparent);
}

.sfo-card__preview img {
  display: block;
  width: 100%;
  height: 120px;
  object-fit: cover;
}

.sfo-card__placeholder {
  padding: var(--space-2);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-align: center;
}
</style>
