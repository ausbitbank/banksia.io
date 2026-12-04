import { afterEach, describe, expect, it, vi } from 'vitest'
import { preferredScrollBehavior, scrollToElement } from '../../src/utils/scroll'

function withReducedMotion (matches) {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
}

afterEach(() => {
  vi.unstubAllGlobals()
  delete document.documentElement.dataset.motion
})

describe('preferredScrollBehavior', () => {
  it('uses smooth scrolling by default', () => {
    withReducedMotion(false)
    expect(preferredScrollBehavior()).toBe('smooth')
  })

  it('honours the OS reduced-motion preference', () => {
    withReducedMotion(true)
    expect(preferredScrollBehavior()).toBe('auto')
  })

  it('honours the in-app motion opt-out', () => {
    withReducedMotion(false)
    document.documentElement.dataset.motion = 'reduced'
    expect(preferredScrollBehavior()).toBe('auto')
  })
})

describe('scrollToElement', () => {
  it('scrolls and focuses the target, making it focusable first', () => {
    const target = document.createElement('div')
    target.scrollIntoView = vi.fn()
    const focus = vi.spyOn(target, 'focus')

    expect(scrollToElement(target, { behavior: 'auto' })).toBe(target)
    expect(target.getAttribute('tabindex')).toBe('-1')
    expect(target.scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'auto', block: 'start' }))
    expect(focus).toHaveBeenCalledWith({ preventScroll: true })
  })

  it('returns null for a missing target', () => {
    expect(scrollToElement('#does-not-exist')).toBeNull()
  })
})
