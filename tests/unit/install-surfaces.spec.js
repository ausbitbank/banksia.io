import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function publicFile (name) {
  return readFileSync(resolve(process.cwd(), 'public', name), 'utf8')
}

describe('PWA manifest', () => {
  const manifest = JSON.parse(publicFile('manifest.webmanifest'))

  it('keeps the install identity and icon set', () => {
    expect(manifest.name).toContain('Banksia')
    expect(manifest.start_url).toBe('/')
    expect(manifest.scope).toBe('/')
    expect(manifest.display).toBe('standalone')
    expect(manifest.icons.map(icon => icon.sizes)).toEqual(
      expect.arrayContaining(['192x192', '512x512'])
    )
  })

  it('offers shortcuts for the three most useful cold starts', () => {
    const urls = manifest.shortcuts.map(shortcut => shortcut.url)
    expect(urls).toEqual(expect.arrayContaining(['/search', '/wallet', '/compose']))
    for (const shortcut of manifest.shortcuts) {
      expect(shortcut.name).toBeTruthy()
      expect(shortcut.icons?.[0]?.sizes).toBe('96x96')
    }
  })

  it('shares links and files into the composer review prefill', () => {
    expect(manifest.share_target).toMatchObject({
      action: '/share',
      method: 'GET',
      enctype: 'application/x-www-form-urlencoded',
      params: { title: 'title', text: 'text', url: 'url' }
    })
    expect(manifest.file_handlers).toEqual([
      expect.objectContaining({
        action: '/share',
        accept: expect.objectContaining({
          'text/markdown': expect.arrayContaining(['.md', '.markdown']),
          'text/plain': expect.arrayContaining(['.txt']),
          'text/html': expect.arrayContaining(['.html', '.htm']),
          'application/json': expect.arrayContaining(['.json'])
        })
      })
    ])
  })
})

describe('security.txt', () => {
  const text = publicFile('.well-known/security.txt')

  it('names a contact, policy and canonical location', () => {
    expect(text).toMatch(/^Contact: mailto:/m)
    expect(text).toMatch(/^Canonical: https:\/\/banksia\.io\/\.well-known\/security\.txt$/m)
    expect(text).toMatch(/^Policy: https:\/\//m)
  })

  it('carries a parseable expiry', () => {
    const value = text.match(/^Expires: (.+)$/m)?.[1]
    expect(value).toBeTruthy()
    expect(Number.isNaN(Date.parse(value))).toBe(false)
  })
})
