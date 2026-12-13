import { describe, expect, it } from 'vitest'
import { EMBED_HOSTS, directVideoHref, isAllowedEmbedUrl, isAllowedVideoUrl } from '../../src/utils/embedHosts'

describe('embed allowlist', () => {
  it('accepts the render-helper player hosts and their embed paths', () => {
    expect(isAllowedEmbedUrl('https://www.youtube.com/embed/abc')).toBe(true)
    expect(isAllowedEmbedUrl('https://youtube-nocookie.com/embed/abc')).toBe(true)
    expect(isAllowedEmbedUrl('https://player.vimeo.com/video/123')).toBe(true)
    expect(isAllowedEmbedUrl('https://player.twitch.tv/?channel=alice')).toBe(true)
    expect(isAllowedEmbedUrl('https://emb.d.tube/#!/v/alice/video')).toBe(true)
    expect(isAllowedEmbedUrl('https://play.3speak.tv/watch?v=alice/video&mode=iframe')).toBe(true)
    expect(isAllowedEmbedUrl('https://play.3speak.tv/embed?v=alice/video')).toBe(true)
    expect(isAllowedEmbedUrl('https://audio.3speak.tv/play?id=abc&iframe=1')).toBe(true)
    expect(isAllowedEmbedUrl('https://www.loom.com/embed/abc')).toBe(true)
    expect(isAllowedEmbedUrl('https://open.spotify.com/embed/track/abc')).toBe(true)
    expect(isAllowedEmbedUrl('https://w.soundcloud.com/player/?url=x')).toBe(true)
    expect(isAllowedEmbedUrl('https://www.bitchute.com/embed/abc/')).toBe(true)
    expect(isAllowedEmbedUrl('https://rumble.com/embed/abc/?pub=x')).toBe(true)
    expect(isAllowedEmbedUrl('https://www.brighteon.com/embed/abc')).toBe(true)
    expect(isAllowedEmbedUrl('https://www.vimm.tv/alice/embed')).toBe(true)
    expect(isAllowedEmbedUrl('https://brandnewtube.com/embed/abc')).toBe(true)
    expect(isAllowedEmbedUrl('https://lbry.tv/$/embed/x')).toBe(true)
    expect(isAllowedEmbedUrl('https://odysee.com/$/embed/x')).toBe(true)
    expect(isAllowedEmbedUrl('https://www.skatehype.com/ifplay.php?v=1')).toBe(true)
    expect(isAllowedEmbedUrl('https://archive.org/embed/abc')).toBe(true)
    expect(isAllowedEmbedUrl('https://embed.truvvl.com/@alice/story')).toBe(true)
    expect(isAllowedEmbedUrl('https://aureal-embed.web.app/123')).toBe(true)
    expect(isAllowedEmbedUrl('https://us.dapplr.in/file/dapplr-videos/abc')).toBe(true)
  })

  it('rejects a trusted host on a non-embed path', () => {
    expect(isAllowedEmbedUrl('https://www.youtube.com/watch?v=abc')).toBe(false)
    expect(isAllowedEmbedUrl('https://www.youtube.com/channel/abc')).toBe(false)
    expect(isAllowedEmbedUrl('https://player.vimeo.com/channels/1')).toBe(false)
    expect(isAllowedEmbedUrl('https://www.loom.com/share/abc')).toBe(false)
    expect(isAllowedEmbedUrl('https://open.spotify.com/track/abc')).toBe(false)
    expect(isAllowedEmbedUrl('https://archive.org/details/abc')).toBe(false)
    expect(isAllowedEmbedUrl('https://odysee.com/@alice')).toBe(false)
    expect(isAllowedEmbedUrl('https://us.dapplr.in/other/abc')).toBe(false)
  })

  it('rejects older non-player aliases that the renderer does not frame', () => {
    expect(isAllowedEmbedUrl('https://youtu.be/abc')).toBe(false)
    expect(isAllowedEmbedUrl('https://vimeo.com/123')).toBe(false)
    expect(isAllowedEmbedUrl('https://d.tube/#!/v/alice/video')).toBe(false)
    expect(isAllowedEmbedUrl('https://platform.twitter.com/embed/Tweet.html?id=1')).toBe(false)
  })

  it('rejects IPFS gateways because they can serve arbitrary HTML', () => {
    expect(EMBED_HOSTS).not.toContain('ipfs.io')
    expect(EMBED_HOSTS).not.toContain('gateway.ipfs.io')
    expect(isAllowedEmbedUrl('https://ipfs.io/ipfs/bafyexample')).toBe(false)
    expect(isAllowedEmbedUrl('https://gateway.ipfs.io/ipfs/bafyexample')).toBe(false)
  })

  it('rejects unknown hosts, non-https schemes and malformed values', () => {
    expect(isAllowedEmbedUrl('http://player.vimeo.com/video/123')).toBe(false)
    expect(isAllowedEmbedUrl('https://evil.example/embed', 'https://banksia.io/')).toBe(false)
    expect(isAllowedEmbedUrl('javascript:alert(1)')).toBe(false)
    expect(isAllowedEmbedUrl('data:text/html,<script>alert(1)</script>')).toBe(false)
    expect(isAllowedEmbedUrl('//evil.example/embed')).toBe(false)
    expect(isAllowedEmbedUrl('/embed')).toBe(false)
    expect(isAllowedEmbedUrl('https://user:pass@www.youtube.com/embed/abc')).toBe(false)
    expect(isAllowedEmbedUrl('https://www.youtube.com:8443/embed/abc')).toBe(false)
    expect(isAllowedEmbedUrl('')).toBe(false)
    expect(isAllowedEmbedUrl(null)).toBe(false)
  })
})

describe('direct video URL allowlist', () => {
  it('accepts any absolute https media URL without player path rules', () => {
    expect(isAllowedVideoUrl('https://cdn.example/video.mp4')).toBe(true)
    expect(isAllowedVideoUrl('https://ipfs.io/ipfs/bafyvideo')).toBe(true)
    expect(isAllowedVideoUrl('https://gateway.pinata.cloud/ipfs/bafyvideo')).toBe(true)
  })

  it('rejects insecure or non-http values', () => {
    expect(isAllowedVideoUrl('http://cdn.example/video.mp4')).toBe(false)
    expect(isAllowedVideoUrl('javascript:alert(1)')).toBe(false)
    expect(isAllowedVideoUrl('data:video/mp4;base64,AAAA')).toBe(false)
    expect(isAllowedVideoUrl('https://user:pass@cdn.example/video.mp4')).toBe(false)
    expect(isAllowedVideoUrl('')).toBe(false)
    expect(isAllowedVideoUrl(null)).toBe(false)
  })
})

describe('direct video file detection', () => {
  it('decorates actual video file URLs, including query strings', () => {
    expect(directVideoHref('https://files.banksia.io/clip.mp4')).toBe('https://files.banksia.io/clip.mp4')
    expect(directVideoHref('https://cdn.example/clip.webm?download=1')).toBe('https://cdn.example/clip.webm?download=1')
  })

  it('leaves ordinary pages and unsafe URLs alone', () => {
    expect(directVideoHref('https://example.com/post')).toBe('')
    expect(directVideoHref('https://example.com/clip.mp4.html')).toBe('')
    expect(directVideoHref('http://example.com/clip.mp4')).toBe('')
    expect(directVideoHref('https://user:pass@example.com/clip.mp4')).toBe('')
  })
})
