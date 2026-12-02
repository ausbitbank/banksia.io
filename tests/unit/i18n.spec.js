import { afterEach, describe, expect, it, vi } from 'vitest'
import { locale, resolveLocale, setLocale, t } from '../../src/i18n'

afterEach(() => {
  vi.unstubAllGlobals()
  setLocale('en')
})

describe('i18n locale and messages', () => {
  it('maps Spanish browser tags to Spanish and everything else to English', () => {
    expect(resolveLocale('es-MX')).toBe('es')
    expect(resolveLocale('ES')).toBe('es')
    expect(resolveLocale('fr-FR')).toBe('en')
    expect(resolveLocale('')).toBe('en')
  })

  it('translates the scoped home strings and falls back to English', () => {
    setLocale('es')
    expect(locale.value).toBe('es')
    expect(t('guest.title')).toBe('¿Nuevo en Hive?')
    expect(t('home.links.browse')).toBe('Explorar publicaciones')
    expect(t('missing.key')).toBe('missing.key')

    setLocale('en')
    expect(t('guest.title')).toBe('New to Hive?')
  })

  it('persists the chosen locale and coerces unknown values to English', () => {
    const setItem = vi.fn()
    vi.stubGlobal('localStorage', { getItem: vi.fn(() => null), setItem })
    expect(setLocale('es')).toBe('es')
    expect(setItem).toHaveBeenCalledWith('banksia_locale', 'es')
    expect(setLocale('de')).toBe('en')
    expect(setItem).toHaveBeenLastCalledWith('banksia_locale', 'en')
  })
})
