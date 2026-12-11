<template>
  <q-page class="showcase-page">
    <div class="showcase-shell">
      <nav class="showcase-crumb" aria-label="Breadcrumb">
        <router-link to="/">Banksia</router-link>
        <span aria-hidden="true">/</span>
        <span>Showcase</span>
      </nav>

      <header class="showcase-head">
        <p class="showcase-eyebrow">Blogs built on Banksia</p>
        <h1 class="showcase-title">Real blogs. Real domains. No platform fee.</h1>
        <p class="showcase-lede">
          A few places to start. Every one is a normal Hive account with a reading
          surface, an RSS feed and a link you can share.
        </p>
        <div class="showcase-actions">
          <q-btn unelevated no-caps color="primary" label="Claim your blog" to="/claim" />
          <q-btn flat no-caps label="Browse the builder guide" to="/blogs" />
        </div>
      </header>

      <section class="showcase-grid" aria-label="Example blogs">
        <article v-for="blog in blogs" :key="blog.account" class="showcase-card">
          <a :href="url(blog.account)" class="showcase-card__cover" target="_blank" rel="noopener noreferrer" tabindex="-1" aria-hidden="true">
            <span class="showcase-card__wash"></span>
          </a>
          <div class="showcase-card__body">
            <div class="showcase-card__identity">
              <img :src="avatar(blog.account)" alt="" class="showcase-card__avatar" width="48" height="48" loading="lazy" />
              <div>
                <h2 class="showcase-card__title">
                  <a :href="url(blog.account)" target="_blank" rel="noopener noreferrer">{{ blog.title }}</a>
                </h2>
                <p class="showcase-card__handle">@{{ blog.account }} · {{ blog.theme }}</p>
              </div>
            </div>
            <p class="showcase-card__description">{{ blog.description }}</p>
            <ul class="showcase-card__tags" aria-label="Topics">
              <li v-for="tag in blog.tags" :key="tag">#{{ tag }}</li>
            </ul>
            <div class="showcase-card__actions">
              <a :href="url(blog.account)" class="showcase-card__visit" target="_blank" rel="noopener noreferrer">
                Visit blog <span aria-hidden="true">→</span>
              </a>
              <a :href="url(blog.account) + '/rss.xml'" class="showcase-card__rss" target="_blank" rel="noopener noreferrer">RSS</a>
            </div>
          </div>
        </article>
      </section>

      <section class="showcase-cta">
        <div>
          <h2>Want to be here?</h2>
          <p>
            Claim your blog, publish something you are proud of, and send the link.
            The showcase is curated by hand, not ranked by an algorithm.
          </p>
        </div>
        <div class="showcase-cta__actions">
          <q-btn unelevated no-caps color="primary" label="Claim your blog" to="/claim" />
          <a class="showcase-cta__link" href="https://github.com/ausbitbank/banksia.io/issues/new" target="_blank" rel="noopener noreferrer">
            Suggest a blog
          </a>
        </div>
      </section>

      <p class="showcase-footnote">
        Blogs are public Hive content. Banksia does not own the posts, hold the
        keys or take a cut of memberships or shop sales.
      </p>
    </div>
  </q-page>
</template>

<script>
import { SHOWCASE_BLOGS } from 'src/data/showcase'
import { blogBaseUrl } from 'src/services/blog/blogHost'
import { BRAND } from 'src/config/brand'
import { setPageMeta } from 'src/utils/pageMeta'

export default {
  name: 'Showcase',
  computed: {
    blogs () {
      return SHOWCASE_BLOGS
    }
  },
  mounted () {
    if (typeof window === 'undefined') return
    setPageMeta({
      title: 'Blog showcase — Banksia',
      description: 'Example Hive blogs built on Banksia: themes, custom domains, RSS and paid memberships with no platform fee.',
      url: '/showcase',
      baseUrl: BRAND.url
    })
  },
  methods: {
    url (account) {
      return blogBaseUrl(account)
    },
    avatar (account) {
      return 'https://images.hive.blog/u/' + account + '/avatar'
    }
  }
}
</script>

<style scoped>
.showcase-page {
  background: var(--c-bg);
}

.showcase-shell {
  width: min(1080px, calc(100% - 2rem));
  margin: 0 auto;
  padding: 1.5rem 0 4rem;
}

.showcase-crumb {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.showcase-crumb a {
  color: var(--c-text-muted);
  text-decoration: none;
}

.showcase-head {
  margin: 2.2rem 0 2rem;
  max-width: 760px;
}

.showcase-eyebrow {
  margin: 0 0 0.5rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.showcase-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(2rem, 5vw, 3.2rem);
  line-height: 1.05;
  letter-spacing: -0.02em;
}

.showcase-lede {
  margin: 1rem 0 0;
  max-width: 62ch;
  color: var(--c-text-subtle);
  font-size: var(--fs-md);
  line-height: 1.6;
}

.showcase-actions {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
  margin-top: 1.2rem;
}

.showcase-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 1rem;
}

.showcase-card {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  background: var(--c-surface);
}

.showcase-card__cover {
  position: relative;
  display: block;
  height: 92px;
  background:
    radial-gradient(120% 140% at 100% 0%, color-mix(in srgb, var(--c-primary) 26%, transparent), transparent 60%),
    linear-gradient(135deg, var(--c-surface-2), var(--c-surface));
  border-bottom: 1px solid var(--c-border);
}

.showcase-card__wash {
  position: absolute;
  right: -1.2rem;
  bottom: -1.8rem;
  width: 6rem;
  height: 6rem;
  border-radius: 50%;
  background: var(--c-primary);
  opacity: 0.12;
}

.showcase-card__body {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  flex: 1;
  gap: 0.7rem;
  padding: 1rem;
}

.showcase-card__identity {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  margin-top: -1.9rem;
}

.showcase-card__avatar {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  object-fit: cover;
  border: 2px solid var(--c-surface);
  background: var(--c-surface-2);
}

.showcase-card__title {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--fs-md);
  line-height: 1.2;
}

.showcase-card__title a {
  color: var(--c-text);
  text-decoration: none;
}

.showcase-card__title a:hover {
  color: var(--c-link);
}

.showcase-card__handle {
  margin: 0.1rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}

.showcase-card__description {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.showcase-card__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.showcase-card__tags li {
  padding: 0.12rem 0.45rem;
  border: 1px solid var(--c-border);
  border-radius: 999px;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.showcase-card__actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-top: auto;
  padding-top: 0.5rem;
  border-top: 1px solid var(--c-border);
}

.showcase-card__visit {
  color: var(--c-link);
  font-size: var(--fs-sm);
  font-weight: 600;
  text-decoration: none;
}

.showcase-card__visit:hover {
  text-decoration: underline;
}

.showcase-card__rss {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-decoration: none;
}

.showcase-card__rss:hover {
  color: var(--c-link);
}

.showcase-cta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem 2rem;
  flex-wrap: wrap;
  margin-top: 2rem;
  padding: 1.2rem;
  border: 1px solid var(--c-border);
  border-left: 3px solid var(--c-primary);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
}

.showcase-cta h2 {
  margin: 0 0 0.35rem;
  font-family: var(--font-display);
  font-size: var(--fs-lg);
}

.showcase-cta p {
  margin: 0;
  max-width: 62ch;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.showcase-cta__actions {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  flex-wrap: wrap;
}

.showcase-cta__link {
  color: var(--c-link);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.showcase-footnote {
  margin: 1.6rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-align: center;
}

@media (max-width: 599px) {
  .showcase-shell {
    width: min(100% - 1.2rem, 1080px);
    padding-top: 1rem;
  }
}
</style>
