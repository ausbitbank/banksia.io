import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import render, { bodyImageUrls, threeSpeakEmbedUrl, twitchChannelFromEmbed } from '../../src/components/Render.vue'

describe('twitchChannelFromEmbed', () => {
  it('reads the channel from a channel player URL', () => {
    expect(twitchChannelFromEmbed('https://player.twitch.tv/?channel=thecrazygamer16&parent=hive.ausbit.dev'))
      .toBe('thecrazygamer16')
  })

  it('ignores VOD and clip players', () => {
    expect(twitchChannelFromEmbed('https://player.twitch.tv/?video=123456789&parent=hive.ausbit.dev')).toBe('')
    expect(twitchChannelFromEmbed('https://player.twitch.tv/?clip=SomeClipSlug&parent=hive.ausbit.dev')).toBe('')
    expect(twitchChannelFromEmbed('https://example.com/?channel=alice')).toBe('')
  })

  it('turns channel embeds back into plain profile links', () => {
    const html = '<p><a class="markdown-video-link markdown-video-link-twitch">' +
      '<iframe src="https://player.twitch.tv/?channel=thecrazygamer16&parent=hive.ausbit.dev"></iframe></a></p>'
    const result = render.methods.deembedTwitchProfiles(html)
    expect(result).toContain('href="https://www.twitch.tv/thecrazygamer16"')
    expect(result).toContain('>https://www.twitch.tv/thecrazygamer16</a>')
    expect(result).not.toContain('<iframe')
  })

  it('keeps VOD and clip players embedded', () => {
    const html = '<a class="markdown-video-link markdown-video-link-twitch">' +
      '<iframe src="https://player.twitch.tv/?video=123456789&parent=hive.ausbit.dev"></iframe></a>'
    expect(render.methods.deembedTwitchProfiles(html)).toBe(html)
  })
})

describe('embedded frame accessibility', () => {
  it('adds a provider-aware title to an untitled iframe', () => {
    const result = render.methods.ensureFrameTitles('<iframe src="https://www.youtube.com/embed/abc"></iframe>')
    expect(result).toContain('title="Embedded media from youtube.com"')
  })

  it('does not overwrite a title the embed already has', () => {
    const html = '<iframe src="https://player.example/video" title="Intro video"></iframe>'
    expect(render.methods.ensureFrameTitles(html)).toBe(html)
  })
})

describe('direct video embeds', () => {
  it('turns a poster link into a click-to-play video', async () => {
    const wrapper = mount(render, {
      props: {
        input: '[![Watch the tour](https://files.banksia.io/promo/poster.png)]' +
          '(https://files.banksia.io/promo/clip.mp4)'
      },
      global: { stubs: { 'q-skeleton': true } }
    })
    await flushPromises()
    await vi.waitFor(() => expect(wrapper.element.querySelector('a.markdown-video-link')).toBeTruthy())

    const anchor = wrapper.element.querySelector('a.markdown-video-link')
    expect(anchor.getAttribute('data-video-href')).toBe('https://files.banksia.io/promo/clip.mp4')
    expect(anchor.getAttribute('role')).toBe('button')
    expect(anchor.getAttribute('aria-label')).toBe('Play video')

    anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    const video = wrapper.element.querySelector('video')
    expect(video).toBeTruthy()
    expect(video.getAttribute('src')).toBe('https://files.banksia.io/promo/clip.mp4')
    expect(video.hasAttribute('controls')).toBe(true)
    expect(video.getAttribute('poster')).toContain('poster.png')
  })

  it('leaves an ordinary external link alone', async () => {
    const wrapper = mount(render, {
      props: { input: '[Read the release notes](https://example.com/release)' },
      global: { stubs: { 'q-skeleton': true } }
    })
    await flushPromises()
    await vi.waitFor(() => expect(wrapper.element.querySelector('a')).toBeTruthy())
    const anchor = wrapper.element.querySelector('a')
    expect(anchor.className).not.toContain('markdown-video-link')
    expect(anchor.hasAttribute('data-video-href')).toBe(false)
  })
})

describe('blocked phishing links', () => {
  async function renderText (input) {
    const wrapper = mount(render, {
      props: { input },
      global: { stubs: { 'q-skeleton': true } }
    })
    await flushPromises()
    await vi.waitFor(() => expect(wrapper.text()).toContain('Verify'))
    return wrapper
  }

  it('keeps the text but removes the destination for a blocked subdomain', async () => {
    const wrapper = await renderText('[Verify your wallet](https://login.claim-hive.blog/verify)')
    const anchor = wrapper.element.querySelector('a[data-blocked-link]')
    expect(anchor).toBeTruthy()
    expect(anchor.getAttribute('data-blocked-link')).toBe('claim-hive.blog')
    expect(anchor.hasAttribute('href')).toBe(false)
    expect(anchor.getAttribute('role')).toBe('note')
    expect(anchor.className).toContain('markdown-blocked-link')
  })

  it('defangs the newer campaign domain too', async () => {
    const wrapper = await renderText('[Verify your wallet](https://login.get-hive.blog/verify)')
    const anchor = wrapper.element.querySelector('a[data-blocked-link]')
    expect(anchor).toBeTruthy()
    expect(anchor.getAttribute('data-blocked-link')).toBe('get-hive.blog')
    expect(anchor.hasAttribute('href')).toBe(false)
    expect(anchor.className).toContain('markdown-blocked-link')
  })

  it('defangs a phishing page hosted on a shared link service', async () => {
    const wrapper = await renderText('[Verify your airdrop](https://linktr.ee/hive.blog)')
    const anchor = wrapper.element.querySelector('a[data-blocked-link]')
    expect(anchor).toBeTruthy()
    expect(anchor.getAttribute('data-blocked-link')).toBe('linktr.ee/hive.blog')
    expect(anchor.hasAttribute('href')).toBe(false)
    expect(anchor.className).toContain('markdown-blocked-link')
  })

  it('leaves unrelated pages on the shared host clickable', async () => {
    const wrapper = await renderText('[Verify elsewhere](https://linktr.ee/someone-else)')
    const anchor = wrapper.element.querySelector('a')
    expect(anchor.getAttribute('href')).toBe('https://linktr.ee/someone-else')
    expect(anchor.hasAttribute('data-blocked-link')).toBe(false)
  })

  it('defangs the GitHub Pages recovery scam but not other projects', async () => {
    const blocked = await renderText('[Verify your recovery](https://hive-recovery.github.io/claim)')
    const anchor = blocked.element.querySelector('a[data-blocked-link]')
    expect(anchor).toBeTruthy()
    expect(anchor.getAttribute('data-blocked-link')).toBe('hive-recovery.github.io')
    expect(anchor.hasAttribute('href')).toBe(false)

    const other = await renderText('[Verify a project](https://docs.github.io/guide)')
    const open = other.element.querySelector('a')
    expect(open.getAttribute('href')).toBe('https://docs.github.io/guide')
    expect(open.hasAttribute('data-blocked-link')).toBe(false)
  })

  it('defangs a link that says hive.blog but opens another host', async () => {
    const wrapper = await renderText('[Verify on hive.blog](https://evil.example/verify)')
    const anchor = wrapper.element.querySelector('a[data-blocked-link]')
    expect(anchor).toBeTruthy()
    expect(anchor.getAttribute('data-blocked-link')).toBe('evil.example')
    expect(anchor.hasAttribute('href')).toBe(false)
    expect(anchor.className).toContain('markdown-blocked-link')
  })

  it('keeps a real hive.blog link clickable', async () => {
    const wrapper = await renderText('[Verify on hive.blog](https://hive.blog/verify)')
    const anchor = wrapper.element.querySelector('a')
    expect(anchor.getAttribute('href')).toBe('https://hive.blog/verify')
    expect(anchor.hasAttribute('data-blocked-link')).toBe(false)
  })

  it('disables every destination and media in safety-floor quarantine mode', async () => {
    const wrapper = mount(render, {
      props: {
        input: '[Verify](https://example.com) ![tracker](https://example.com/pixel.png)',
        linksDisabled: true,
        hideMedia: true
      },
      global: { stubs: { 'q-skeleton': true } }
    })
    await flushPromises()
    await vi.waitFor(() => expect(wrapper.text()).toContain('Verify'))
    const anchor = wrapper.element.querySelector('a')
    expect(anchor.hasAttribute('href')).toBe(false)
    expect(anchor.getAttribute('data-links-disabled')).toBe('1')
    expect(anchor.getAttribute('role')).toBe('note')
    expect(wrapper.element.querySelector('img')).toBeFalsy()
  })

  it('leaves ordinary links clickable', async () => {
    const wrapper = await renderText('[Verify](https://example.com/verify)')
    const anchor = wrapper.element.querySelector('a')
    expect(anchor.getAttribute('href')).toBe('https://example.com/verify')
    expect(anchor.hasAttribute('data-blocked-link')).toBe(false)
  })

  it('does not name an image-only anchor whose href was stripped', async () => {
    const wrapper = mount(render, {
      props: { input: '<p><a><img src="https://images.example/a.png"></a></p>' },
      global: { stubs: { 'q-skeleton': true } }
    })
    await flushPromises()
    await vi.waitFor(() => expect(wrapper.element.querySelector('img')).toBeTruthy())
    const anchor = wrapper.element.querySelector('a')
    expect(anchor).toBeTruthy()
    expect(anchor.hasAttribute('href')).toBe(false)
    expect(anchor.hasAttribute('aria-label')).toBe(false)
    expect(anchor.querySelector('img').getAttribute('alt')).toBe('')
  })

  it('keeps render-helper video classes on an unblocked video link', async () => {
    const wrapper = mount(render, {
      props: { input: 'https://youtu.be/dQw4w9WgXcQ' },
      global: { stubs: { 'q-skeleton': true } }
    })
    await flushPromises()
    await vi.waitFor(() => expect(wrapper.element.querySelector('a.markdown-video-link')).toBeTruthy())
    expect(wrapper.element.querySelector('a.markdown-video-link').getAttribute('role')).toBe('button')
  })
})

describe('threeSpeakEmbedUrl', () => {
  it('converts legacy and player watch URLs to the Snapie embed', () => {
    expect(threeSpeakEmbedUrl('https://3speak.tv/watch?v=alice/my-video'))
      .toBe('https://play.3speak.tv/embed?v=alice/my-video&mode=iframe')
    expect(threeSpeakEmbedUrl('https://www.3speak.tv/watch?v=alice/my-video'))
      .toBe('https://play.3speak.tv/embed?v=alice/my-video&mode=iframe')
    expect(threeSpeakEmbedUrl('https://play.3speak.tv/watch?v=alice/my-video'))
      .toBe('https://play.3speak.tv/embed?v=alice/my-video&mode=iframe')
  })

  it('accepts path-style video URLs', () => {
    expect(threeSpeakEmbedUrl('https://3speak.tv/alice/my-video'))
      .toBe('https://play.3speak.tv/embed?v=alice/my-video&mode=iframe')
  })

  it('ignores other hosts and malformed video ids', () => {
    expect(threeSpeakEmbedUrl('https://example.com/watch?v=alice/my-video')).toBe('')
    expect(threeSpeakEmbedUrl('https://3speak.tv/watch?v=nope')).toBe('')
    expect(threeSpeakEmbedUrl('not a url')).toBe('')
  })

  it('prioritises only the first body image', () => {
    const html = render.methods.prioritizeFirstImage(
      '<p><img src="a.png" loading="lazy"><img src="b.png" loading="lazy"></p>'
    )
    expect(html).toContain('<img fetchpriority="high" loading="eager" src="a.png">')
    expect(html).toContain('<img src="b.png" loading="lazy">')
  })

  it('extracts body images in reading order, de-duplicated', () => {
    expect(bodyImageUrls(
      '![a](https://images.example/a.png) text <img src="https://images.example/b.png"> ' +
      'https://images.example/a.png https://images.example/not-an-image'
    )).toEqual(['https://images.example/a.png', 'https://images.example/b.png'])
  })

  it('keeps parentheses in image filenames', () => {
    expect(bodyImageUrls('![a](https://images.example/photo(2).png)'))
      .toEqual(['https://images.example/photo(2).png'])
  })

  it('ignores non-http image URLs', () => {
    expect(bodyImageUrls('![a](javascript:alert(1)) <img src="data:image/png;base64,x">')).toEqual([])
  })
})

describe('3Speak video embeds', () => {
  it('keeps the 3Speak player through sanitisation', async () => {
    const wrapper = mount(render, {
      props: { input: 'https://3speak.tv/watch?v=alice/my-video' },
      global: { stubs: { 'q-skeleton': true } }
    })
    await flushPromises()
    await vi.waitFor(() => expect(wrapper.element.querySelector('[data-embed-src]')).toBeTruthy())

    const anchor = wrapper.element.querySelector('[data-embed-src]')
    expect(anchor.getAttribute('data-embed-src')).toContain('https://play.3speak.tv/')
    expect(anchor.getAttribute('data-embed-src')).toContain('v=alice/my-video')
  })
})

describe('embed destination hardening', () => {
  it('keeps an ordinary href when data-embed-src is not on the allowlist', () => {
    const html = '<p><a class="markdown-video-link" ' +
      'data-embed-src="https://evil.example/player" href="https://example.com/watch">x</a></p>'
    const result = render.methods.stripEmbeds(html)

    expect(result).toContain('href="https://example.com/watch"')
    expect(result).not.toContain('evil.example')
  })

  it('uses a provider attribute only when it is on the allowlist', () => {
    const html = '<a class="markdown-video-link" ' +
      'data-embed-src="https://www.youtube.com/embed/abc" href="https://youtu.be/abc">x</a>'
    const result = render.methods.stripEmbeds(html)

    expect(result).toContain('href="https://www.youtube.com/embed/abc"')
  })

  it('sandboxes a click-to-load player created after sanitisation', () => {
    const anchor = document.createElement('a')
    anchor.className = 'markdown-video-link'
    anchor.setAttribute('data-embed-src', 'https://www.youtube.com/embed/abc')
    const host = document.createElement('div')
    host.appendChild(anchor)
    const event = { target: anchor, preventDefault: vi.fn() }

    render.methods.handleClick(event)

    const frame = host.querySelector('iframe')
    expect(event.preventDefault).toHaveBeenCalled()
    expect(frame).toBeTruthy()
    expect(frame.getAttribute('sandbox')).toContain('allow-scripts')
    expect(frame.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin')
  })

  it('sandboxes an allowed frame and removes an IPFS frame from a post', async () => {
    const wrapper = mount(render, {
      props: {
        input: '<iframe src="https://www.youtube.com/embed/abc"></iframe>' +
          '<iframe src="https://ipfs.io/ipfs/bafyexample"></iframe>'
      },
      global: { stubs: { 'q-skeleton': true } }
    })
    await flushPromises()
    await vi.waitFor(() => expect(wrapper.element.querySelector('iframe')).toBeTruthy())

    const frames = wrapper.element.querySelectorAll('iframe')
    expect(frames).toHaveLength(1)
    expect(frames[0].getAttribute('sandbox')).toContain('allow-scripts')
    expect(frames[0].getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin')
  })
})
