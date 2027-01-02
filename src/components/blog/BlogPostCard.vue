<template>
  <article class="blog-card" :class="{ 'blog-card--feature': feature, 'blog-card--list': list }">
    <router-link v-if="image" :to="path" class="blog-card__media" tabindex="-1" aria-hidden="true">
      <blog-image
        :src="image"
        alt=""
        :resize-width="imageWidth"
        :resize-widths="imageWidths"
        :sizes="imageSizes"
      />
    </router-link>

    <div class="blog-card__body">
      <div class="blog-card__meta">
        <time v-if="dateLabel" :datetime="post.created">{{ dateLabel }}</time>
        <span v-if="readingMinutes && showReadingTime" class="blog-card__dot" aria-hidden="true">·</span>
        <span v-if="readingMinutes && showReadingTime">{{ $t('blogPostCard.minRead', { count: readingMinutes }) }}</span>
        <span v-if="membersOnly" class="blog-card__members">
          <q-icon name="lock" size="12px" aria-hidden="true" />
          {{ $t('blogPostCard.members') }}
        </span>
        <span v-if="pinned" class="blog-card__pin">{{ $t('blogPostCard.pinned') }}</span>
      </div>

      <h2 class="blog-card__title">
        <router-link :to="path" data-post-nav>{{ title }}</router-link>
      </h2>

      <p v-if="excerpt" class="blog-card__excerpt">{{ excerpt }}</p>

      <ul v-if="showTags && tags.length" class="blog-card__tags" :aria-label="$t('blogPostCard.tagsAria')">
        <li v-for="tag in tags" :key="tag">#{{ tag }}</li>
      </ul>
    </div>
  </article>
</template>

<style scoped>
.blog-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  background: var(--c-surface);
  border: 1px solid var(--c-border);
  border-radius: var(--skin-radius-card, 12px);
  overflow: hidden;
  transition: transform 160ms ease, border-color 160ms ease, box-shadow 160ms ease;
}

.blog-card:hover {
  transform: translateY(-2px);
  border-color: var(--c-border-strong);
  box-shadow: var(--c-shadow-card);
}

.blog-card__media {
  display: block;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  background: var(--c-surface-2);
}

.blog-card__media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.blog-card__body {
  padding: 1rem 1.1rem 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  flex: 1;
}

.blog-card__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  letter-spacing: 0.01em;
}

.blog-card__dot {
  opacity: 0.6;
}

.blog-card__pin {
  margin-left: auto;
  padding: 0.08rem 0.45rem;
  border: 1px solid var(--c-border);
  border-radius: 999px;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.blog-card__members {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  padding: 0.08rem 0.45rem;
  border: 1px solid color-mix(in srgb, var(--c-primary) 36%, var(--c-border));
  border-radius: 999px;
  background: color-mix(in srgb, var(--c-primary) 8%, transparent);
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.blog-card__members .q-icon {
  font-size: 12px;
}

.blog-card__title {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--fs-md);
  line-height: 1.28;
}

.blog-card__title a {
  color: var(--c-text);
  text-decoration: none;
}

.blog-card__title a:hover {
  color: var(--c-link);
}

.blog-card__excerpt {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.blog-card__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin: 0.15rem 0 0;
  padding: 0;
  list-style: none;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.blog-card--feature {
  grid-column: 1 / -1;
}

.blog-card--feature .blog-card__media {
  aspect-ratio: 21 / 9;
}

.blog-card--feature .blog-card__title {
  font-size: var(--fs-2xl);
}

.blog-card--feature .blog-card__excerpt {
  -webkit-line-clamp: 4;
  font-size: var(--fs-base);
}

.blog-card--list {
  flex-direction: row;
}

.blog-card--list .blog-card__media {
  width: 280px;
  aspect-ratio: 4 / 3;
  flex: none;
}

.blog-card--list .blog-card__title {
  font-size: var(--fs-lg);
}

.blog-card--list .blog-card__body {
  padding: 1.1rem 1.25rem;
}

@media (max-width: 640px) {
  .blog-card--feature .blog-card__title {
    font-size: var(--fs-lg);
  }

  .blog-card--feature .blog-card__media {
    aspect-ratio: 16 / 9;
  }

  .blog-card--list {
    flex-direction: column;
  }

  .blog-card--list .blog-card__media {
    width: 100%;
    aspect-ratio: 16 / 9;
  }
}
</style>

<script>
import { blogPostExcerpt, blogPostImage, blogPostPathFor, blogPostReadingMinutes, blogPostTags, blogPostTitle, formatBlogDate, vaultSummary } from 'src/services/blog/blogPosts'
import { useBlogStore } from 'src/stores/blog'
import BlogImage from 'src/components/blog/BlogImage.vue'

export default {
  name: 'BlogPostCard',
  components: { BlogImage },
  props: {
    post: { type: Object, required: true },
    pinned: { type: Boolean, default: false },
    feature: { type: Boolean, default: false },
    list: { type: Boolean, default: false },
    showTags: { type: Boolean, default: true },
    showReadingTime: { type: Boolean, default: true }
  },
  computed: {
    blog () {
      return useBlogStore()
    },
    path () {
      return blogPostPathFor(this.post, this.blog.accountName)
    },
    image () {
      return blogPostImage(this.post)
    },
    // A feature or list card spans the reading column; a normal card is one of
    // the grid's narrow columns. Match the requested source to the real width.
    wideMedia () {
      return this.feature || this.list
    },
    imageWidth () {
      return this.wideMedia ? 1200 : 640
    },
    imageWidths () {
      return this.wideMedia ? [480, 800, 1200, 1600] : [320, 480, 640, 800]
    },
    imageSizes () {
      return this.wideMedia
        ? '(max-width: 900px) 100vw, 900px'
        : '(max-width: 599px) 100vw, (max-width: 1024px) 50vw, 720px'
    },
    title () {
      return blogPostTitle(this.post)
    },
    membersOnly () {
      return Boolean(vaultSummary(this.post && this.post.json_metadata))
    },
    excerpt () {
      return blogPostExcerpt(this.post, this.feature ? 260 : 180)
    },
    tags () {
      return blogPostTags(this.post, 3)
    },
    dateLabel () {
      return formatBlogDate(this.post && this.post.created)
    },
    readingMinutes () {
      return blogPostReadingMinutes(this.post)
    }
  }
}
</script>
