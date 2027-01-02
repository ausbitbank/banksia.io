<template>
  <div
    ref="host"
    class="blog-design-preview"
    :style="{ height }"
    role="img"
    :aria-label="ariaLabel"
  ></div>
</template>

<style scoped>
.blog-design-preview {
  display: block;
  width: 100%;
  min-height: 280px;
  overflow: hidden;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-bg);
}
</style>

<script>
import { isHttpsImageUrl } from 'src/themes/schema'
import { shapeVarsFor, tokensFor } from 'src/themes/tokens'
import { t } from 'src/i18n'

const FONT_STACKS = {
  serif: 'Georgia, "Iowan Old Style", "Palatino Linotype", "Book Antiqua", serif',
  sans: 'Roboto, "Helvetica Neue", Helvetica, Arial, sans-serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace'
}

const TYPE_STACKS = {
  sans: FONT_STACKS.sans,
  serif: FONT_STACKS.serif,
  mono: FONT_STACKS.mono,
  rounded: '"SF Pro Rounded", "Hiragino Maru Gothic ProN", "Nunito", "Varela Round", sans-serif',
  grotesk: '"Helvetica Neue", "Arial Narrow", "Roboto Condensed", Arial, sans-serif',
  editorial: 'Fraunces, Georgia, "Iowan Old Style", "Palatino Linotype", serif',
  clean: '"Instrument Sans", Roboto, "Helvetica Neue", Helvetica, Arial, sans-serif'
}

const BASE_CSS = `
:host { display: block; min-height: 100%; }
* { box-sizing: border-box; }
.blog-shell { min-height: 100%; background: var(--c-bg); color: var(--c-text); font-family: var(--font-body); line-height: 1.6; }
.blog-header { border-bottom: 1px solid var(--c-border); background: color-mix(in srgb, var(--c-bg) 88%, transparent); }
.blog-header__inner { max-width: var(--preview-width, 1080px); margin: 0 auto; padding: 0.65rem 1rem; display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap; }
.blog-brand { display: flex; align-items: center; gap: 0.55rem; color: inherit; text-decoration: none; min-width: 0; }
.blog-brand__avatar { width: 30px; height: 30px; border-radius: 50%; object-fit: cover; border: 1px solid var(--c-border); background: var(--c-surface-2); }
.blog-brand__text { display: flex; flex-direction: column; line-height: 1.1; min-width: 0; }
.blog-brand__text strong { font-family: var(--font-display); font-size: 0.92rem; }
.blog-brand__text small { color: var(--c-text-muted); font-size: 0.72rem; }
.blog-nav { display: flex; align-items: center; gap: 0.7rem; flex-wrap: wrap; font-size: 0.78rem; }
.blog-nav a { color: var(--c-text-muted); text-decoration: none; padding: 0.15rem 0; border-bottom: 2px solid transparent; }
.blog-nav a.is-active { color: var(--c-text); border-bottom-color: var(--c-primary); }
.blog-action { border: 1px solid var(--c-border); border-radius: 999px; padding: 0.2rem 0.55rem; color: var(--c-text-muted); font-size: 0.72rem; }
.blog-main { max-width: var(--preview-width, 1080px); margin: 0 auto; padding: 0.9rem 1rem 1.2rem; }
.blog-hero { position: relative; overflow: hidden; display: flex; align-items: center; gap: 0.7rem; padding: 1rem; border: 1px solid var(--c-border); border-radius: var(--skin-radius-card, 10px); background: linear-gradient(135deg, color-mix(in srgb, var(--c-primary) 12%, var(--c-surface)), var(--c-surface)); }
.blog-hero--minimal { background: var(--c-surface); }
.blog-hero__cover { position: absolute; inset: 0; background: radial-gradient(circle at 78% 22%, color-mix(in srgb, var(--c-accent) 30%, transparent), transparent 50%), radial-gradient(circle at 15% 80%, color-mix(in srgb, var(--c-primary) 26%, transparent), transparent 45%); opacity: 0.6; }
.blog-hero__inner { position: relative; display: flex; align-items: center; gap: 0.75rem; min-width: 0; }
.blog-hero__avatar { width: 48px; height: 48px; border-radius: 50%; object-fit: cover; border: 2px solid var(--c-primary); background: var(--c-surface-2); flex: none; }
.blog-hero__title { margin: 0; font-family: var(--font-display); font-size: 1.25rem; line-height: 1.15; }
.blog-hero__handle { margin: 0.1rem 0 0; color: var(--c-text-muted); font-size: 0.75rem; }
.blog-hero__links { display: flex; gap: 0.3rem; margin-top: 0.35rem; }
.blog-hero__links span { border: 1px solid color-mix(in srgb, var(--c-primary) 26%, var(--c-border)); border-radius: 999px; padding: 0.1rem 0.4rem; font-size: 0.68rem; color: var(--c-text-muted); }
.blog-section__head { display: flex; align-items: baseline; justify-content: space-between; margin: 1rem 0 0.45rem; padding-bottom: 0.3rem; border-bottom: 1px solid var(--c-border); }
.blog-section__head h2 { margin: 0; font-family: var(--font-display); font-size: 0.95rem; }
.blog-section__head span { color: var(--c-text-faint); font-size: 0.68rem; }
.blog-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.55rem; }
.blog-grid--list { grid-template-columns: 1fr; }
.blog-grid--magazine { grid-template-columns: 1.4fr 1fr; }
.blog-card { min-width: 0; overflow: hidden; border: 1px solid var(--c-border); border-radius: var(--skin-radius-card, 10px); background: var(--c-surface); }
.blog-card__media { height: 62px; background: linear-gradient(135deg, color-mix(in srgb, var(--c-primary) 35%, var(--c-surface)), color-mix(in srgb, var(--c-accent) 30%, var(--c-surface))); }
.blog-card__body { padding: 0.5rem 0.6rem; }
.blog-card__title { margin: 0 0 0.2rem; font-size: 0.82rem; line-height: 1.25; }
.blog-card__excerpt { margin: 0; color: var(--c-text-muted); font-size: 0.7rem; line-height: 1.4; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
.blog-card__tags { display: flex; gap: 0.25rem; margin: 0.4rem 0 0; padding: 0; list-style: none; flex-wrap: wrap; }
.blog-card__tags li, .blog-post__tags li { border: 1px solid var(--c-border); border-radius: 999px; padding: 0.05rem 0.35rem; color: var(--c-text-faint); font-size: 0.62rem; }
.blog-post__body { margin-top: 0.35rem; padding: 0.7rem 0.8rem; border: 1px solid var(--c-border); border-radius: var(--skin-radius-card, 10px); background: var(--c-surface); }
.blog-post__body h1 { margin: 0 0 0.35rem; font-family: var(--font-display); font-size: 1.1rem; line-height: 1.2; }
.blog-post__body p { margin: 0 0 0.45rem; font-size: 0.76rem; line-height: 1.55; }
.blog-post__body blockquote { margin: 0.5rem 0; padding: 0.35rem 0.6rem; border-left: 3px solid var(--c-primary); color: var(--c-text-muted); font-style: italic; }
.blog-post__tags { display: flex; gap: 0.25rem; margin: 0.5rem 0 0; padding: 0; list-style: none; flex-wrap: wrap; }
.blog-footer { border-top: 1px solid var(--c-border); color: var(--c-text-faint); font-size: 0.68rem; text-align: center; padding: 0.65rem 1rem; }
.blog-shell--narrow { --preview-width: 720px; }
.blog-shell--comfortable { --preview-width: 1080px; }
.blog-shell--wide { --preview-width: 1320px; }
@media (max-width: 560px) {
  .blog-header__inner, .blog-main { padding-left: 0.65rem; padding-right: 0.65rem; }
  .blog-grid, .blog-grid--magazine { grid-template-columns: 1fr; }
  .blog-nav { display: none; }
}
`

function fontFor (value, fallback) {
  return TYPE_STACKS[value] || TYPE_STACKS[fallback] || FONT_STACKS.sans
}

export default {
  name: 'BlogDesignPreview',
  props: {
    theme: { type: Object, default: null },
    mode: { type: String, default: '' },
    width: { type: String, default: 'comfortable' },
    layout: { type: String, default: 'grid' },
    typography: { type: String, default: 'theme' },
    hero: { type: String, default: 'cover' },
    heroFocus: { type: String, default: 'center' },
    title: { type: String, default: () => t('blogDesignPreview.defaultTitle') },
    account: { type: String, default: '' },
    avatar: { type: String, default: '' },
    css: { type: String, default: '' },
    height: { type: String, default: '420px' }
  },
  computed: {
    resolvedMode () {
      if (this.mode === 'light' || this.mode === 'dark') return this.mode
      return this.theme?.mode === 'light' ? 'light' : 'dark'
    },
    ariaLabel () {
      return t('blogDesignPreview.aria', { title: this.title || t('blogDesignPreview.theBlog') })
    },
    baseCss () {
      const theme = this.theme || {}
      const tokens = tokensFor(theme, { mode: this.resolvedMode })
      const shape = shapeVarsFor(theme)
      const body = this.typography === 'theme'
        ? fontFor(theme?.type?.body, 'sans')
        : fontFor(this.typography, 'sans')
      const display = this.typography === 'theme'
        ? fontFor(theme?.type?.display, 'sans')
        : fontFor(this.typography, 'sans')
      const vars = Object.entries({
        ...tokens,
        ...shape,
        '--font-body': body,
        '--font-display': display,
        '--font-mono': fontFor(theme?.type?.mono, 'mono')
      }).map(([key, value]) => key + ':' + value + ';').join('')
      return ':host{' + vars + '}\n' + BASE_CSS
    },
    safeAvatar () {
      return isHttpsImageUrl(this.avatar) ? this.avatar : ''
    }
  },
  mounted () {
    this.shadow = this.$refs.host?.attachShadow?.({ mode: 'open' }) || null
    this.render()
  },
  updated () {
    this.render()
  },
  beforeUnmount () {
    this.shadow = null
  },
  methods: {
    element (tag, className = '', text = '') {
      const node = document.createElement(tag)
      if (className) node.className = className
      if (text) node.textContent = text
      return node
    },
    avatarNode (className) {
      if (!this.safeAvatar) {
        const placeholder = this.element('span', className)
        placeholder.setAttribute('aria-hidden', 'true')
        return placeholder
      }
      const image = this.element('img', className)
      image.src = this.safeAvatar
      image.alt = ''
      return image
    },
    buildPreview () {
      const title = String(this.title || t('blogDesignPreview.defaultTitle'))
      const account = this.account ? '@' + this.account : t('blogDesignPreview.defaultHandle')
      const shell = this.element('div', 'blog-shell blog-shell--' + (this.width || 'comfortable'))

      const header = this.element('header', 'blog-header')
      const headerInner = this.element('div', 'blog-header__inner')
      const brand = this.element('span', 'blog-brand')
      brand.append(this.avatarNode('blog-brand__avatar'))
      const brandText = this.element('span', 'blog-brand__text')
      brandText.append(
        this.element('strong', '', title),
        this.element('small', '', account)
      )
      brand.append(brandText)
      const nav = this.element('nav', 'blog-nav')
      nav.setAttribute('aria-hidden', 'true')
      for (const [label, active] of [[t('blogDesignPreview.nav.blog'), true], [t('blogDesignPreview.nav.about'), false], [t('blogDesignPreview.nav.contact'), false], [t('blogDesignPreview.nav.rss'), false]]) {
        nav.append(this.element('a', active ? 'is-active' : '', label))
      }
      headerInner.append(brand, nav, this.element('span', 'blog-action', t('blogDesignPreview.readingMode')))
      header.append(headerInner)

      const main = this.element('main', 'blog-main')
      const hero = this.element('section', this.hero === 'minimal' ? 'blog-hero blog-hero--minimal' : 'blog-hero')
      hero.style.objectPosition = this.heroFocus || 'center'
      const cover = this.element('span', 'blog-hero__cover')
      cover.setAttribute('aria-hidden', 'true')
      const heroInner = this.element('div', 'blog-hero__inner')
      const heroCopy = this.element('div')
      heroCopy.append(
        this.element('h1', 'blog-hero__title', title),
        this.element('p', 'blog-hero__handle', t('blogDesignPreview.handleBlog', { account }))
      )
      const heroLinks = this.element('div', 'blog-hero__links')
      heroLinks.setAttribute('aria-hidden', 'true')
      for (const label of [t('blogDesignPreview.nav.about'), t('blogDesignPreview.nav.portfolio'), t('blogDesignPreview.nav.rss')]) heroLinks.append(this.element('span', '', label))
      heroCopy.append(heroLinks)
      heroInner.append(this.avatarNode('blog-hero__avatar'), heroCopy)
      hero.append(cover, heroInner)

      const latestHead = this.element('div', 'blog-section__head')
      latestHead.append(this.element('h2', '', t('blogDesignPreview.latestPosts')), this.element('span', '', t('blogDesignPreview.sampleContent')))
      const layout = this.layout === 'list' ? 'list' : this.layout === 'magazine' ? 'magazine' : 'grid'
      const grid = this.element('div', 'blog-grid blog-grid--' + layout)
      for (let index = 1; index <= 3; index += 1) {
        const article = this.element('article', 'blog-card')
        const media = this.element('div', 'blog-card__media')
        media.setAttribute('aria-hidden', 'true')
        const body = this.element('div', 'blog-card__body')
        body.append(
          this.element('h3', 'blog-card__title', t('blogDesignPreview.samplePostTitle', { index })),
          this.element('p', 'blog-card__excerpt', t('blogDesignPreview.sampleExcerpt'))
        )
        const tags = this.element('ul', 'blog-card__tags')
        tags.setAttribute('aria-hidden', 'true')
        for (const tag of ['hive', 'design']) tags.append(this.element('li', '', tag))
        body.append(tags)
        article.append(media, body)
        grid.append(article)
      }

      const postHead = this.element('div', 'blog-section__head')
      postHead.append(this.element('h2', '', t('blogDesignPreview.fromThePost')), this.element('span', '', t('blogDesignPreview.bodyTypography')))
      const post = this.element('article', 'blog-post__body')
      post.append(
        this.element('h1', '', t('blogDesignPreview.postTitle')),
        this.element('p', '', t('blogDesignPreview.postBody1')),
        this.element('p', '', t('blogDesignPreview.postBody2')),
        this.element('blockquote', '', t('blogDesignPreview.postQuote'))
      )
      const postTags = this.element('ul', 'blog-post__tags')
      postTags.setAttribute('aria-hidden', 'true')
      for (const tag of ['blog', 'theme', 'preview']) postTags.append(this.element('li', '', tag))
      post.append(postTags)

      main.append(hero, latestHead, grid, postHead, post)
      shell.append(header, main, this.element('footer', 'blog-footer', t('blogDesignPreview.footer', { account })))
      return shell
    },
    render () {
      if (!this.shadow) return
      const baseStyle = document.createElement('style')
      baseStyle.textContent = this.baseCss
      const customStyle = document.createElement('style')
      customStyle.textContent = this.css || ''
      this.shadow.replaceChildren(baseStyle, customStyle, this.buildPreview())
    }
  }
}
</script>
