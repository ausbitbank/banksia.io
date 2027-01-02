<template>
  <span ref="root">
    <span v-if="loading" class="postbody-loading" aria-hidden="true">
      <q-skeleton type="rect" height="70vh" />
    </span>
    <span v-else v-html="rendered" />
  </span>
</template>

<script>
import DOMPurify from 'dompurify'
import { t } from 'src/i18n'
import { IFRAME_SANDBOX, directVideoHref, isAllowedEmbedUrl, isAllowedVideoUrl } from 'src/utils/embedHosts'
import { extractBodyImages } from 'src/utils/media'
import { renderDetailsAware } from 'src/utils/postDetails'
import { collectHeadings } from 'src/utils/postHeadings'
import { trustedHtml } from 'src/utils/trustedHtml'
import { galleryToken, replaceGalleriesWithTokens } from 'src/utils/gallery'
import { blockedDomainForUrl, hiveBlogImpersonation } from 'src/services/blockedLinks'
import {
  decodeProxiedImageUrl,
  decodeResizedImageUrl,
  getImageProxyMode,
  IMAGE_PROXY_DIRECT,
  IMAGE_PROXY_HIVE,
  isDirectSourceUrl,
  isProxiedImageUrl,
  normalizeImageProxyMode,
  resizeImageUrl,
  responsiveImageSrcset,
  rewriteProxiedImageUrl,
  rewriteSrcset
} from 'src/services/imageProxy'

// The render-helper bundle carries a very large serializer. Loading it lazily
// keeps it out of the initial JavaScript for the home, block and account
// surfaces; only post/proposal pages pay for it.
let renderHelperPromise = null
function loadRenderHelper () {
  if (!renderHelperPromise) renderHelperPromise = import('@ecency/render-helper')
  return renderHelperPromise
}

function decodedImageUrl (url) {
  return String(url || '').replace(/&amp;/g, '&')
}

const imageSizes = new Map()
const imagePending = new Map()

function decodeEntities (value) {
  return String(value || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
}

/**
 * Image URLs from raw post markdown/HTML, in reading order. Bounded because
 * only the first few images are worth sizing before paint.
 */
export function bodyImageUrls (source, limit = 4) {
  const text = String(source || '')
  if (!text) return []
  const urls = []
  const add = raw => {
    const decoded = decodeEntities(decodedImageUrl(raw)).trim()
    if (!/^https?:\/\//i.test(decoded) || urls.includes(decoded)) return
    urls.push(decoded)
  }

  const markdown = extractBodyImages(text, { limit })
  for (const image of markdown) add(image.url)

  if (urls.length < limit) {
    const bare = text.match(/https?:\/\/[^\s)"'<>]+/g) || []
    for (const url of bare) {
      if (urls.length >= limit) break
      if (!/\.(?:jpe?g|png|gif|webp|avif)(?:[?#]|$)/i.test(url)) continue
      add(url)
    }
  }
  return urls.slice(0, limit)
}

// The probe only needs the image's aspect ratio, not its largest pixels.
// Proxied body images support a `width` transform, so ask the proxy for a
// display-sized copy instead of dragging the full file through the reader's
// connection just to read naturalWidth/naturalHeight. The body then loads the
// same width variant, so the probe's bytes are reused rather than downloaded
// twice.
function probeSource (url) {
  if (!isProxiedImageUrl(url)) return url
  try {
    const parsed = new URL(url)
    if (!parsed.searchParams.has('width')) parsed.searchParams.set('width', '800')
    return parsed.toString()
  } catch {
    return url
  }
}

function loadImageSize (url, timeoutMs = 4000) {
  const key = decodedImageUrl(url)
  if (!/^https?:\/\//i.test(key)) return Promise.resolve(null)
  if (imageSizes.has(key)) return Promise.resolve(imageSizes.get(key))
  if (imagePending.has(key)) return imagePending.get(key)
  if (typeof Image === 'undefined') return Promise.resolve(null)

  const probe = probeSource(key)
  const promise = new Promise(resolve => {
    const image = new Image()
    let settled = false
    let retried = false
    const done = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      const size = image.naturalWidth > 0 && image.naturalHeight > 0
        ? { width: image.naturalWidth, height: image.naturalHeight }
        : null
      if (size) imageSizes.set(key, size)
      imagePending.delete(key)
      resolve(size)
    }
    const timer = setTimeout(done, timeoutMs)
    image.onload = done
    image.onerror = () => {
      // A proxy that refuses the resize still gets one chance at the original.
      if (!retried && probe !== key) {
        retried = true
        image.src = key
        return
      }
      done()
    }
    image.src = probe
  })
  imagePending.set(key, promise)
  return promise
}

/** Dimensions for every image measured this session, keyed by raw and decoded URL. */
function sizeMap () {
  const map = new Map()
  for (const [url, size] of imageSizes) {
    const entry = { raw: url, decoded: url, ...size }
    map.set(url, entry)
    map.set(decodedImageUrl(url), entry)
  }
  return map
}

/** Convert a 3Speak watch URL into the Snapie player embed URL. */
export function threeSpeakEmbedUrl (href) {
  try {
    const url = new URL(href, 'https://banksia.io')
    if (!['3speak.tv', 'www.3speak.tv', 'play.3speak.tv'].includes(url.hostname)) return ''
    const video = url.searchParams.get('v') || (() => {
      const parts = url.pathname.split('/').filter(Boolean)
      if (parts[0] === 'watch' || parts[0] === 'embed') parts.shift()
      return parts.length >= 2 ? parts[0] + '/' + parts[1] : ''
    })()
    if (!/^[a-z0-9.-]+\/[a-z0-9._-]+$/i.test(video)) return ''
    return 'https://play.3speak.tv/embed?v=' + video + '&mode=iframe'
  } catch {
    return ''
  }
}

/**
 * The channel behind a Twitch player URL, unless it points at a specific VOD
 * or clip. The render helper embeds every twitch.tv link, including profile
 * pages, so the renderer uses this to turn channel embeds back into links.
 */
export function twitchChannelFromEmbed (src) {
  try {
    const url = new URL(src, 'https://banksia.io')
    if (url.hostname !== 'player.twitch.tv') return ''
    if (url.searchParams.get('video') || url.searchParams.get('clip')) return ''
    return (url.searchParams.get('channel') || '').trim()
  } catch {
    return ''
  }
}

let hooksInstalled = false
// DOMPurify hooks are global. Only run the post-renderer hooks while this
// module owns the sanitize call, so community-description sanitisation in
// `safeRichHtml` cannot pick up the image proxy or blocked-link rules (and
// vice versa).
let sanitizeActive = false

/** True when the element has at least one proxy transform URL to rewrite. */
function hasProxiedCandidate (node) {
  const values = [node.getAttribute('src'), node.getAttribute('srcset')].filter(Boolean)
  return values.some(value => String(value)
    .split(',')
    .some(part => isProxiedImageUrl(part.trim().split(/\s+/)[0])))
}

/**
 * Move a rendered image onto the reader's chosen proxy.
 *
 * The render helper always emits `<proxy>/p/<base58-url>` URLs (plus a
 * `<picture>` with AVIF/WebP sources). Swapping the host keeps the hash and
 * query intact; direct mode decodes back to the original file. The Hive image
 * host does not produce AVIF, so its format `<source>` elements are dropped and
 * the `<img>` fallback is used. Hand-written image markup with direct sources is
 * left untouched.
 */
function applyImageProxy (node) {
  const mode = getImageProxyMode()
  // Leave hand-written <picture>/<img> markup with direct sources alone.
  if (!hasProxiedCandidate(node)) return

  if (node.tagName === 'SOURCE') {
    // First-party images never use a proxied variant, even on Ecency.
    const srcset = node.getAttribute('srcset') || node.getAttribute('src') || ''
    const first = srcset.split(',').map(entry => entry.trim().split(/\s+/)[0]).find(Boolean) || ''
    if (mode === IMAGE_PROXY_HIVE || mode === IMAGE_PROXY_DIRECT ||
        isDirectSourceUrl(decodeProxiedImageUrl(first))) {
      node.remove()
      return
    }
  }

  if (node.tagName === 'IMG') {
    const src = node.getAttribute('src')
    if (src) node.setAttribute('src', rewriteProxiedImageUrl(src, mode))
    if (mode === IMAGE_PROXY_DIRECT) {
      node.removeAttribute('srcset')
      node.removeAttribute('sizes')
      return
    }
  }

  const srcset = node.getAttribute('srcset')
  if (srcset) {
    const next = rewriteSrcset(srcset, mode)
    if (next) node.setAttribute('srcset', next)
    else node.removeAttribute('srcset')
  }
}

function installPurifyHooks () {
  if (hooksInstalled) return
  hooksInstalled = true
  DOMPurify.addHook('uponSanitizeElement', (node, data) => {
    if (!sanitizeActive) return
    // render-helper decorates @mentions with a full-size author avatar image.
    // Keep the mention link and text, but drop the image (PeakD does the same).
    if (data.tagName === 'img') {
      const className = node.getAttribute('class') || ''
      if (className.split(/\s+/).includes('er-author-link-image')) {
        node.remove()
      }
      return
    }

    if (data.tagName === 'iframe') {
      const src = node.getAttribute('src') || ''
      if (!isAllowedEmbedUrl(src)) node.remove()
    }
  })

  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (!sanitizeActive) return
    if (node.tagName === 'IFRAME') {
      node.setAttribute('sandbox', IFRAME_SANDBOX)
      node.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin')
      node.setAttribute('loading', 'lazy')
    }
    if (node.tagName === 'IMG' || node.tagName === 'SOURCE') {
      applyImageProxy(node)
    }
    if (node.tagName === 'IMG') {
      if (!node.getAttribute('alt')) node.setAttribute('alt', '')
      node.setAttribute('loading', 'lazy')
      node.setAttribute('decoding', 'async')
    }
    if (node.tagName === 'A') {
      // The renderer only reads these on a video link. A crafted post must not
      // be able to smuggle an arbitrary destination into the click handler or
      // the "embeds off" link. Iframe players use the host/path allowlist;
      // direct video files only need a safe https URL.
      const embed = node.getAttribute('data-embed-src')
      if (embed && !isAllowedEmbedUrl(embed)) node.removeAttribute('data-embed-src')
      const video = node.getAttribute('data-video-href')
      if (video && !isAllowedVideoUrl(video)) node.removeAttribute('data-video-href')
      const href = node.getAttribute('href')
      const blocked = blockedDomainForUrl(href)
      // Text that claims hive.blog while the link opens another host is the
      // most convincing campaign pattern and is not covered by the domain list.
      const impersonated = blocked
        ? ''
        : hiveBlogImpersonation(href, node.textContent, window.location.origin)
      const blockedHost = blocked || impersonated
      if (blockedHost) {
        // The item is normally collapsed before render. If the viewer chooses
        // "Show anyway", keep the text but remove the clickable destination.
        node.removeAttribute('href')
        node.removeAttribute('target')
        node.removeAttribute('rel')
        node.setAttribute('data-blocked-link', blockedHost)
        node.setAttribute('title', t('render.blockedPhishingLink', { host: blockedHost }))
        // The destination is gone, so the anchor is no longer a link. A note
        // role keeps the warning name while allowing aria-label on the node.
        node.setAttribute('role', 'note')
        const text = (node.textContent || '').trim()
        node.setAttribute('aria-label', (text ? text + ' — ' : '') + t('render.blockedPhishingLink', { host: blockedHost }))
      }
      if (node.getAttribute('target') === '_blank') {
        node.setAttribute('rel', 'noopener noreferrer')
      }
      const classes = (node.getAttribute('class') || '').split(/\s+/).filter(Boolean)
      const isVideo = !blockedHost && classes.includes('markdown-video-link')
      if (blockedHost) {
        // Drop the video affordances so a blocked destination cannot look
        // playable; ordinary links keep their render-helper classes.
        const nextClasses = classes.filter(name => !name.startsWith('markdown-video-link'))
        nextClasses.push('markdown-blocked-link')
        node.setAttribute('class', nextClasses.join(' '))
      }
      if (isVideo) {
        node.setAttribute('aria-label', t('render.playVideo'))
        node.setAttribute('role', 'button')
        if (!node.hasAttribute('href')) node.setAttribute('tabindex', '0')
      }
      // Image-only links (a logo inside a heading, or an image wrapper) have no
      // text for assistive technology. Name them from the image alt text, or
      // from the destination when the author did not provide any. Video links
      // already carry their own label.
      if (!isVideo && !blockedHost && !node.textContent.trim()) {
        const image = node.querySelector('img')
        const alt = (image?.getAttribute('alt') || '').trim()
        const href = node.getAttribute('href') || ''
        // An anchor without an href has the generic role, where aria-label is
        // prohibited. Only link anchors take a name; otherwise keep the image
        // alt so the picture still has an accessible name.
        if (href) {
          if (alt) {
            node.setAttribute('aria-label', alt)
          } else {
            let label = t('render.openLink')
            try {
              const url = new URL(href, window.location.origin)
              label = t('render.openLinkTarget', {
                target: url.hostname + (url.pathname === '/' ? '' : url.pathname)
              })
            } catch {
              // Keep the generic label when the URL cannot be parsed.
            }
            node.setAttribute('aria-label', label)
          }
          if (image) image.setAttribute('alt', '')
        }
      }
    }
  })
}

export default {
  name: 'render',
  emits: ['headings', 'rendered'],
  props: {
    input: { type: String, default: '' },
    preload: { type: Boolean, default: false },
    prioritize: { type: Boolean, default: false },
    resizeDirectImages: { type: Boolean, default: false },
    embeds: { type: Boolean, default: true },
    // Quarantine rendering for accounts on the phishing safety floor. The text
    // stays readable after a deliberate reveal, but no destination is clickable
    // and no remote media is loaded.
    linksDisabled: { type: Boolean, default: false },
    hideMedia: { type: Boolean, default: false }
  },
  data () {
    return {
      rendered: '',
      loading: false,
      renderToken: 0
    }
  },
  computed: {
    imageProxyMode () {
      return normalizeImageProxyMode(this.$hiveStore?.user?.settings?.imageProxy)
    }
  },
  watch: {
    input: 'render',
    embeds: 'render',
    imageProxyMode: 'render',
    linksDisabled: 'render',
    hideMedia: 'render'
  },
  mounted () {
    installPurifyHooks()
    this.render()
    this.$refs.root.addEventListener('click', this.handleClick)
    this.$refs.root.addEventListener('keydown', this.handleKeydown)
    this.$refs.root.addEventListener('error', this.handleImageError, true)
  },
  beforeUnmount () {
    this.$refs.root?.removeEventListener('click', this.handleClick)
    this.$refs.root?.removeEventListener('keydown', this.handleKeydown)
    this.$refs.root?.removeEventListener('error', this.handleImageError, true)
  },
  methods: {
    /**
     * A transform proxy can fail for a host it does not support. Fall back to
     * the original image once instead of leaving a broken body image behind.
     * The proxy is still preferred whenever it works, so this is only a repair.
     */
    handleImageError (event) {
      const image = event.target
      if (!image || image.tagName !== 'IMG') return
      this.repairBrokenImage(image)
    },
    repairBrokenImage (image) {
      if (!image || image.dataset?.proxyFallback === '1') return
      const src = image.getAttribute('src') || ''
      let decoded = decodeProxiedImageUrl(src)
      // `decodeProxiedImageUrl` returns its input for a non-transform URL, so
      // try the newer `<proxy>/<W>x<H>/<url>` form separately.
      if (!decoded || decoded === src) decoded = decodeResizedImageUrl(src)
      if (!decoded || decoded === src) return
      image.dataset.proxyFallback = '1'
      image.removeAttribute('srcset')
      image.removeAttribute('sizes')
      const picture = typeof image.closest === 'function' ? image.closest('picture') : null
      if (picture) picture.querySelectorAll('source').forEach(source => source.remove())
      image.setAttribute('src', decoded)
    },

    /**
     * Some embed providers emit an iframe without a title. Axe treats that as a
     * serious frame-title failure, and screen readers announce nothing useful.
     * Add a provider-aware label without touching iframes that already have one.
     */
    ensureFrameTitles (html) {
      if (typeof DOMParser === 'undefined' || !/<iframe\b/i.test(html)) return html
      const doc = new DOMParser().parseFromString(html, 'text/html')
      let changed = false
      for (const frame of doc.querySelectorAll('iframe')) {
        if ((frame.getAttribute('title') || '').trim()) continue
        let host = ''
        try {
          host = new URL(frame.getAttribute('src') || '', 'https://banksia.io').hostname.replace(/^www\./, '')
        } catch {}
        frame.setAttribute('title', host
          ? t('render.embeddedMediaFrom', { host })
          : t('render.embeddedMedia'))
        changed = true
      }
      return changed ? doc.body.innerHTML : html
    },

    /**
     * Blog bodies often carry direct images from hosts the render helper does
     * not proxy. Give those a display-sized proxy copy and a responsive srcset,
     * but leave already-responsive markup and first-party assets alone. The
     * error handler above falls back to the original URL once if a host cannot
     * be fetched through the proxy.
     */
    resizeDirectBodyImages (html) {
      if (typeof DOMParser === 'undefined') return html
      const mode = getImageProxyMode()
      if (mode === IMAGE_PROXY_DIRECT) return html
      const doc = new DOMParser().parseFromString(html, 'text/html')
      let changed = false
      for (const image of doc.querySelectorAll('img')) {
        const src = (image.getAttribute('src') || '').trim()
        if (!/^https?:\/\//i.test(src)) continue
        if (image.hasAttribute('srcset') || image.hasAttribute('sizes')) continue
        if (isDirectSourceUrl(src) || isProxiedImageUrl(src) || decodeResizedImageUrl(src)) continue
        const srcset = responsiveImageSrcset(src, [480, 800, 1200, 1600], mode)
        if (!srcset) continue
        image.setAttribute('src', resizeImageUrl(src, 800, 0, mode))
        image.setAttribute('srcset', srcset)
        image.setAttribute('sizes', '(max-width: 720px) 100vw, 720px')
        changed = true
      }
      return changed ? doc.body.innerHTML : html
    },
    /**
     * Safety-floor quarantine: keep the text, remove every destination, and
     * optionally remove remote media so a revealed post cannot load a tracker
     * or a freshly rotated phishing page.
     */
    guardBody (html) {
      if (typeof DOMParser === 'undefined') return html
      const doc = new DOMParser().parseFromString(html, 'text/html')
      let changed = false
      if (this.hideMedia) {
        for (const node of doc.querySelectorAll('iframe, video, audio, embed, object, img, source, picture')) {
          node.remove()
          changed = true
        }
      }
      for (const anchor of doc.querySelectorAll('a')) {
        if (!anchor.hasAttribute('href')) continue
        const text = (anchor.textContent || '').trim()
        anchor.removeAttribute('href')
        anchor.removeAttribute('target')
        anchor.removeAttribute('rel')
        anchor.removeAttribute('data-embed-src')
        anchor.removeAttribute('data-video-href')
        anchor.setAttribute('data-links-disabled', '1')
        anchor.setAttribute('role', 'note')
        anchor.setAttribute('title', t('render.linksDisabledTitle'))
        anchor.setAttribute('aria-label', (text ? text + ' — ' : '') + t('render.linkDisabled'))
        const classes = (anchor.getAttribute('class') || '').split(/\s+/).filter(Boolean)
        classes.push('markdown-blocked-link')
        anchor.setAttribute('class', [...new Set(classes)].join(' '))
        changed = true
      }
      return changed ? doc.body.innerHTML : html
    },

    render () {
      const token = ++this.renderToken
      this.loading = !this.preload || !this.rendered

      loadRenderHelper()
        .then(({ renderPostBody }) => {
          if (token !== this.renderToken) return
          const galleries = []
          let galleryIndex = 0
          const html = renderDetailsAware(this.input, source => {
            const prepared = replaceGalleriesWithTokens(source, { startIndex: galleryIndex })
            galleryIndex += prepared.galleries.length
            galleries.push(...prepared.galleries)
            return renderPostBody(prepared.source, false, false)
          })

          let safe
          sanitizeActive = true
          try {
            safe = DOMPurify.sanitize(html, {
              ADD_TAGS: ['iframe'],
              ADD_ATTR: ['allowfullscreen', 'frameborder', 'data-embed-src', 'data-video-href'],
              FORBID_TAGS: ['form']
            })
          } finally {
            sanitizeActive = false
          }
          const enhanced = this.embeds
            ? this.enhanceEmbeds(this.deembedTwitchProfiles(safe))
            : this.stripEmbeds(this.deembedTwitchProfiles(safe))
          const guarded = (this.linksDisabled || this.hideMedia)
            ? this.guardBody(enhanced)
            : enhanced
          const body = this.resizeDirectImages ? this.resizeDirectBodyImages(guarded) : guarded
          const titled = this.ensureFrameTitles(this.groupGalleries(body, galleries))
          // The page title is the only h1; post content headings start at h2.
          const normalizeHeadings = html => html
            .replace(/<h1(\s[^>]*)?>/gi, '<h2$1>')
            .replace(/<\/h1>/gi, '</h2>')

          if (!this.preload) {
            this.rendered = trustedHtml(normalizeHeadings(
              this.prioritize ? this.prioritizeFirstImage(titled) : titled
            ))
            this.loading = false
            this.$nextTick(this.prepareHeadings)
            return
          }

          // Measure the few leading images before inserting the HTML. Images
          // without intrinsic dimensions are the main source of layout shift
          // when they load, and the first screenful is what the reader sees.
          // Later images stay lazy and unmeasured, and the probes run in
          // parallel so the article is not held behind the slowest one.
          const images = bodyImageUrls(titled, 3)
          const dimensionsReady = images.length
            ? Promise.all(images.map(url => loadImageSize(url, 1200)))
            : Promise.resolve([])
          return dimensionsReady.then(() => {
            if (token !== this.renderToken) return
            this.rendered = trustedHtml(normalizeHeadings(
              this.prioritizeFirstImage(this.applyImageDimensions(titled, sizeMap()))
            ))
            this.loading = false
            this.patchImageDimensions()
            this.$nextTick(this.prepareHeadings)
          })
        })
        .catch(error => {
          if (token !== this.renderToken) return
          console.error('Failed to load the post renderer', error)
          this.rendered = trustedHtml('<p>' + String(this.input || '')
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('\n', '<br>') + '</p>')
          this.loading = false
        })
    },

    /**
     * Turn a gallery token and the images the renderer produced after it into
     * a responsive grid. The token is plain text so render-helper cannot strip
     * it the way it strips HTML comments.
     */
    groupGalleries (html, galleries) {
      if (!Array.isArray(galleries) || !galleries.length) return html
      if (typeof DOMParser === 'undefined') return html
      const doc = new DOMParser().parseFromString(String(html || ''), 'text/html')
      let changed = false

      galleries.forEach((gallery, index) => {
        const token = galleryToken(index)
        const walker = doc.createTreeWalker(doc.body, 4)
        let node
        while ((node = walker.nextNode())) {
          if (!node.nodeValue || !node.nodeValue.includes(token)) continue
          let block = node.parentElement
          while (
            block && block.parentElement && block.parentElement !== doc.body &&
            block.parentElement.textContent.trim() === token
          ) {
            block = block.parentElement
          }
          if (!block || block.textContent.trim() !== token) continue

          const grid = doc.createElement('div')
          grid.className = 'postbody-gallery'
          grid.setAttribute('role', 'group')
          grid.setAttribute('aria-label', t('render.imageGallery'))
          let consumed = 0
          let sibling = block.nextSibling
          while (sibling && consumed < gallery.images.length) {
            if (sibling.nodeType === 3 && !sibling.nodeValue.trim()) {
              const next = sibling.nextSibling
              sibling.remove()
              sibling = next
              continue
            }
            const images = this.imageOnlyBlockImages(sibling)
            if (!images) break
            const next = sibling.nextSibling
            for (const image of images) {
              if (consumed >= gallery.images.length) break
              grid.appendChild(image)
              consumed += 1
            }
            sibling.remove()
            sibling = next
          }
          if (!consumed) {
            block.remove()
            continue
          }
          block.replaceWith(grid)
          changed = true
        }
      })

      return changed ? doc.body.innerHTML : html
    },

    /** Images in a block that contains nothing but images and whitespace. */
    imageOnlyBlockImages (node) {
      if (!node || node.nodeType !== 1) return null
      if (node.tagName === 'IMG') return [node]
      if (node.tagName === 'PICTURE') {
        const image = node.querySelector('img')
        return image ? [image] : null
      }
      if (node.textContent.trim()) return null
      if (node.querySelector('iframe, video, audio, form')) return null
      const images = [...node.querySelectorAll('img')]
      return images.length ? images : null
    },

    /**
     * Give rendered headings stable ids and publish them so the post page can
     * build a table of contents without parsing the source twice.
     */
    prepareHeadings () {
      const root = this.$refs.root
      if (!root) return
      this.$emit('headings', collectHeadings(root))
      this.$emit('rendered')
    },

    /** Set missing width/height attributes after the article has painted. */
    patchImageDimensions () {
      const root = this.$refs.root
      if (!root || typeof root.querySelectorAll !== 'function') return
      for (const image of root.querySelectorAll('img')) {
        if (image.complete && image.naturalWidth === 0) this.repairBrokenImage(image)
        if (image.hasAttribute('width') && image.hasAttribute('height')) continue
        const source = image.getAttribute('src') || ''
        const size = imageSizes.get(source) || imageSizes.get(decodedImageUrl(source))
        if (!size) continue
        if (!image.hasAttribute('width')) image.setAttribute('width', String(size.width))
        if (!image.hasAttribute('height')) image.setAttribute('height', String(size.height))
      }
    },

    /**
     * render-helper turns YouTube links into a click-to-load thumbnail, but it
     * does not recognise 3Speak. Add the same suspended-embed contract for
     * 3Speak links so they can play inside the site.
     */
    enhanceEmbeds (html) {
      if (typeof DOMParser === 'undefined') return html
      // Cheap guard: parsing every post body is avoidable when it contains
      // neither a 3Speak link nor a direct video file link.
      if (!/(3speak\.tv|\.(?:mp4|m4v|webm|ogv|ogg|mov)(?:["'?#]))/i.test(html)) return html
      const doc = new DOMParser().parseFromString(html, 'text/html')
      for (const anchor of doc.querySelectorAll('a[href]')) {
        const href = anchor.getAttribute('href')
        const direct = anchor.hasAttribute('data-embed-src') || anchor.hasAttribute('data-youtube')
          ? ''
          : directVideoHref(href)
        const embed = direct ? '' : threeSpeakEmbedUrl(href)
        if (!direct && !embed) continue
        if (direct) anchor.setAttribute('data-video-href', direct)
        else anchor.setAttribute('data-embed-src', embed)
        const classes = (anchor.getAttribute('class') || '').split(/\s+/).filter(Boolean)
        if (!classes.includes('markdown-video-link')) classes.push('markdown-video-link')
        if (!anchor.querySelector('img')) classes.push('markdown-video-link--text')
        anchor.setAttribute('class', classes.join(' '))
        anchor.setAttribute('role', 'button')
        anchor.setAttribute('aria-label', t('render.playVideo'))
      }
      return doc.body.innerHTML
    },

    /**
     * render-helper turns every Twitch link into a channel player, including
     * bare profile links, which leaves a dead black frame when the channel is
     * offline. Turn those back into ordinary links; VOD and clip players stay.
     */
    deembedTwitchProfiles (html) {
      if (typeof DOMParser === 'undefined' || !/markdown-video-link-twitch/i.test(html)) return html
      const doc = new DOMParser().parseFromString(html, 'text/html')
      let changed = false
      for (const anchor of doc.querySelectorAll('a.markdown-video-link-twitch')) {
        const channel = twitchChannelFromEmbed(anchor.querySelector('iframe')?.getAttribute('src') || '')
        if (!channel) continue
        const href = 'https://www.twitch.tv/' + encodeURIComponent(channel)
        const link = doc.createElement('a')
        link.setAttribute('href', href)
        link.setAttribute('target', '_blank')
        link.setAttribute('rel', 'noopener noreferrer')
        link.textContent = href
        anchor.replaceWith(link)
        changed = true
      }
      return changed ? doc.body.innerHTML : html
    },

    /**
     * The composer's "Preview embeds" setting. Keep the link, but drop the
     * suspended player and its thumbnail so the preview stays lightweight.
     */
    stripEmbeds (html) {
      if (typeof DOMParser === 'undefined') return html
      const doc = new DOMParser().parseFromString(html, 'text/html')
      doc.querySelectorAll('iframe').forEach(node => {
        const src = node.getAttribute('src') || ''
        if (!/^https?:\/\//i.test(src)) {
          node.remove()
          return
        }
        const link = doc.createElement('a')
        link.setAttribute('href', src)
        link.setAttribute('target', '_blank')
        link.setAttribute('rel', 'noopener noreferrer')
        link.textContent = t('render.openEmbeddedMedia')
        node.replaceWith(link)
      })
      for (const anchor of doc.querySelectorAll('a.markdown-video-link')) {
        const youtube = anchor.getAttribute('data-youtube')
        const embed = anchor.getAttribute('data-embed-src')
        const video = anchor.getAttribute('data-video-href')
        // Only follow a provider attribute when it passes its own allowlist.
        // Otherwise fall back to the author's ordinary href.
        const provider = embed && this.isAllowedEmbed(embed)
          ? embed
          : video && isAllowedVideoUrl(video) ? video : ''
        const candidate = provider ||
          anchor.getAttribute('href') ||
          (youtube ? 'https://www.youtube.com/watch?v=' + youtube : '')
        if (!/^https?:\/\//i.test(candidate || '')) {
          anchor.remove()
          continue
        }
        anchor.className = ''
        anchor.setAttribute('href', candidate)
        anchor.removeAttribute('data-embed-src')
        anchor.removeAttribute('data-video-href')
        anchor.removeAttribute('data-youtube')
        anchor.removeAttribute('role')
        anchor.removeAttribute('tabindex')
        anchor.setAttribute('target', '_blank')
        anchor.setAttribute('rel', 'noopener noreferrer')
        anchor.setAttribute('aria-label', t('render.openVideo'))
        anchor.textContent = t('render.watchVideo')
      }
      return doc.body.innerHTML
    },

    /** The first body image is usually the post's LCP. Let it fetch eagerly. */
    prioritizeFirstImage (html) {
      let seen = false
      return html.replace(/<img\b[^>]*>/gi, tag => {
        if (seen) return tag
        seen = true
        return tag
          .replace(/\sloading="[^"]*"/i, '')
          .replace(/\sfetchpriority="[^"]*"/i, '')
          .replace(/^<img/i, '<img fetchpriority="high" loading="eager"')
      })
    },

    applyImageDimensions (html, dimensions) {
      if (!dimensions || dimensions.size === 0) return html
      return html.replace(/<img\b[^>]*>/gi, tag => {
        const source = tag.match(/\bsrc=["']([^"']+)["']/i)
        const size = source && (dimensions.get(source[1]) || dimensions.get(decodedImageUrl(source[1])))
        if (!size || /\swidth\s*=\s*["']?\d/i.test(tag)) return tag
        const close = tag.endsWith('/>') ? '/>' : '>'
        return tag.slice(0, tag.length - close.length) +
          ' width="' + size.width + '" height="' + size.height + '"' + close
      })
    },

    isAllowedEmbed (src) {
      return isAllowedEmbedUrl(src)
    },

    handleKeydown (event) {
      if (!['Enter', ' '].includes(event.key)) return
      const anchor = event.target.closest?.('a.markdown-video-link')
      if (!anchor) return
      event.preventDefault()
      this.handleClick(event)
    },

    handleClick (event) {
      const anchor = event.target.closest?.('a.markdown-video-link')
      if (!anchor) return false

      const embedSrc = anchor.getAttribute('data-embed-src')
      const videoHref = anchor.getAttribute('data-video-href')
      if (embedSrc && !this.isAllowedEmbed(embedSrc)) return false
      if (!embedSrc && videoHref && !isAllowedVideoUrl(videoHref)) return false
      const src = embedSrc || videoHref
      if (!src) return false
      event.preventDefault()
      const wrapper = document.createElement('div')
      wrapper.style.cssText = 'position:relative;padding-top:56.25%;'

      let media
      if (embedSrc) {
        media = document.createElement('iframe')
        media.setAttribute('frameborder', '0')
        media.setAttribute('allowfullscreen', '')
        media.setAttribute('sandbox', IFRAME_SANDBOX)
        media.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin')
        media.setAttribute('loading', 'lazy')
        media.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;'
      } else {
        media = document.createElement('video')
        media.setAttribute('controls', '')
        media.setAttribute('preload', 'auto')
        media.setAttribute('playsinline', '')
        media.setAttribute('webkit-playsinline', '')
        const poster = anchor.querySelector('img')?.getAttribute('src') || ''
        if (/^https:\/\//i.test(poster)) media.setAttribute('poster', poster)
        media.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;'
      }
      // Both branches above reject anything that is not a literal https URL on
      // the embed/video allowlist, and iframes are sandboxed. CodeQL cannot
      // follow the boolean allowlist helper, so suppress the DOM-XSS alert here.
      // codeql[js/xss-through-dom]
      media.setAttribute('src', src)

      wrapper.appendChild(media)
      anchor.replaceWith(wrapper)
      if (!embedSrc) {
        try {
          media.play?.()?.catch?.(() => {})
        } catch {
          // A browser that blocks programmatic play leaves the native controls.
        }
      }
      return false
    }
  }
}
</script>

<style scoped>
.postbody-loading {
  display: block;
  min-height: 70vh;
}
</style>

<style>
/* A blocked phishing link keeps its text but is not clickable. */
.markdown-blocked-link {
  color: var(--c-text-muted) !important;
  text-decoration: line-through;
  text-decoration-thickness: 1px;
  cursor: not-allowed;
}

/* Suspended video embeds render as a thumbnail until clicked. Make that
   affordance explicit with a play badge over the image. */
.markdown-video-link {
  position: relative;
  display: inline-block;
  max-width: 100%;
}

.markdown-video-link img {
  display: block;
  max-width: 100%;
  height: auto;
}

.markdown-video-link::before {
  content: '';
  position: absolute;
  inset: 0;
  background: color-mix(in srgb, var(--c-shadow) 30%, transparent);
  transition: background-color 160ms ease;
  pointer-events: none;
}

.markdown-video-link::after {
  content: '▶';
  position: absolute;
  top: 50%;
  left: 50%;
  width: 58px;
  height: 58px;
  border: 2px solid color-mix(in srgb, var(--c-text) 90%, transparent);
  border-radius: 50%;
  background: color-mix(in srgb, var(--c-bg-deep) 82%, transparent);
  color: #fff;
  font-size: 20px;
  line-height: 54px;
  text-align: center;
  padding-left: 4px;
  box-sizing: border-box;
  transform: translate(-50%, -50%);
  transition: background-color 160ms ease, transform 160ms ease;
  pointer-events: none;
}

.markdown-video-link:hover::before {
  background: color-mix(in srgb, var(--c-shadow) 12%, transparent);
}

.markdown-video-link:hover::after,
.markdown-video-link:focus-visible::after {
  background: var(--c-link);
  color: var(--c-bg-deep);
  transform: translate(-50%, -50%) scale(1.06);
}

.markdown-video-link--text {
  padding: 0.45rem 0.7rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--c-link) !important;
  text-decoration: none;
}

.markdown-video-link--text::before {
  content: '▶';
  position: static;
  display: inline-block;
  width: 20px;
  height: 20px;
  margin-right: 0.4rem;
  border-radius: 50%;
  background: color-mix(in srgb, var(--c-link) 16%, transparent);
  color: var(--c-link);
  font-size: 10px;
  line-height: 20px;
  text-align: center;
  padding-left: 2px;
  box-sizing: border-box;
  vertical-align: -4px;
  transform: none;
}

.markdown-video-link--text::after {
  display: none;
}

/* render-helper's 3Speak placeholder is an empty anchor: give it a real,
   clickable 16:9 box so the play badge is not a floating speck. */
.markdown-video-link:not([href]),
.markdown-video-link-speak {
  display: block;
  width: 100%;
  min-height: 200px;
  aspect-ratio: 16 / 9;
  margin: 0.6rem 0;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-bg-deep);
  cursor: pointer;
}

.markdown-video-link-speak .markdown-video-play {
  display: none;
}

.markdown-video-link:not([href]):focus-visible {
  outline: 2px solid var(--c-link);
  outline-offset: 2px;
}

/* Portable Markdown galleries are upgraded from a marker plus images. */
.postbody-gallery {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
  gap: 0.5rem;
  margin: 1rem 0;
}

.postbody-gallery img {
  display: block;
  width: 100%;
  height: 100%;
  max-height: 320px;
  margin: 0;
  border-radius: var(--radius-sm);
  object-fit: cover;
}
</style>
