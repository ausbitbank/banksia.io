import { describe, expect, it } from 'vitest'
import { blogLookSource, blogUsesProfileSkin, designScope } from '../../src/services/designModel'
import { getBlogTheme } from '../../src/themes/blogThemes'

const profileTheme = {
  ...getBlogTheme('paper'),
  id: 'my-skin',
  name: 'My skin',
  tokens: { ...getBlogTheme('paper').tokens, primary: '#ff00aa' }
}

describe('design model', () => {
  it('labels the three public scopes', () => {
    expect(designScope('site').label).toBe('This device')
    expect(designScope('profile').label).toBe('Public profile')
    expect(designScope('blog').label).toBe('Public blog')
  })

  it('describes a profile-skin blog without generated CSS', () => {
    const source = blogLookSource({ theme: 'auto', css: '' }, profileTheme)
    expect(source.kind).toBe('profile-skin')
    expect(source.label).toBe('Profile skin palette and type')
    expect(source.theme.tokens.primary).toBe('#ff00aa')
    expect(source.warning).toBe('')
  })

  it('describes a profile-skin blog with generated CSS', () => {
    const source = blogLookSource({ theme: 'auto', css: 'gz:abc' }, profileTheme)
    expect(source.kind).toBe('profile-skin-css')
    expect(source.label).toBe('Profile skin + custom blog CSS')
  })

  it('falls back to Paper when there is no profile skin', () => {
    const source = blogLookSource({ theme: 'auto' }, null)
    expect(source.kind).toBe('fallback')
    expect(source.label).toBe('Paper')
    expect(source.detail).toContain('falls back to Paper')
  })

  it('warns when custom CSS sits on top of a built-in theme', () => {
    const source = blogLookSource({ theme: 'studio', css: 'body{}' }, profileTheme)
    expect(source.kind).toBe('builtin-css')
    expect(source.label).toBe('Studio')
    expect(source.warning).toContain('Custom CSS')
  })

  it('recognises auto as the profile-skin bridge', () => {
    expect(blogUsesProfileSkin({ theme: 'auto' })).toBe(true)
    expect(blogUsesProfileSkin({ theme: 'paper' })).toBe(false)
  })
})
