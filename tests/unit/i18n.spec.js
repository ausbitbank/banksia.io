import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  SUPPORTED_LOCALES,
  applyDocumentLang,
  formatDate,
  formatNumber,
  formatRelativeTime,
  locale,
  localeDirection,
  localeTag,
  resolveBrowserLocale,
  resolveLocale,
  setLocale,
  t
} from '../../src/i18n'
import en from '../../src/i18n/messages/en'

const catalogs = import.meta.glob('../../src/i18n/messages/*.js', { eager: true })
const placeholders = value => [...String(value).matchAll(/\{(\w+)\}/g)].map(([, name]) => name).sort().join(',')

function valuesOf (entry) {
  return typeof entry === 'string' ? [entry] : Object.values(entry)
}

afterEach(async () => {
  vi.unstubAllGlobals()
  await setLocale('en')
})

describe('i18n locale selection', () => {
  it('ships English plus fifteen translated locales', () => {
    const values = SUPPORTED_LOCALES.map(({ value }) => value)
    expect(values).toEqual(['en', 'es', 'fr', 'de', 'pt', 'ja', 'ko', 'zh', 'ru', 'uk', 'tr', 'id', 'it', 'nl', 'pl', 'vi'])
    expect(new Set(values).size).toBe(values.length)
    for (const option of SUPPORTED_LOCALES) {
      expect(option.label).toBeTruthy()
      expect(option.htmlLang).toBeTruthy()
    }
  })

  it('maps regional and legacy tags to the closest supported locale', () => {
    expect(resolveLocale('es-MX')).toBe('es')
    expect(resolveLocale('ES')).toBe('es')
    expect(resolveLocale('fr-FR')).toBe('fr')
    expect(resolveLocale('de-AT')).toBe('de')
    expect(resolveLocale('pt-BR')).toBe('pt')
    expect(resolveLocale('pt-PT')).toBe('pt')
    expect(resolveLocale('zh-CN')).toBe('zh')
    expect(resolveLocale('zh-Hans')).toBe('zh')
    expect(resolveLocale('zh-TW')).toBe('en')
    expect(resolveLocale('zh-Hant-TW')).toBe('en')
    expect(resolveLocale('ru-RU')).toBe('ru')
    expect(resolveLocale('uk-UA')).toBe('uk')
    expect(resolveLocale('tr-TR')).toBe('tr')
    expect(resolveLocale('id-ID')).toBe('id')
    expect(resolveLocale('in')).toBe('id')
    expect(resolveLocale('it-CH')).toBe('it')
    expect(resolveLocale('nl-BE')).toBe('nl')
    expect(resolveLocale('pl-PL')).toBe('pl')
    expect(resolveLocale('vi-VN')).toBe('vi')
    expect(resolveLocale('xx-YY')).toBe('en')
    expect(resolveLocale('')).toBe('en')
  })

  it('reports the BCP 47 tag used for Intl and the document', () => {
    expect(localeTag('pt')).toBe('pt-BR')
    expect(localeTag('zh-CN')).toBe('zh-Hans')
    expect(localeTag('unknown')).toBe('en')
    expect(localeDirection('en')).toBe('ltr')
  })

  it('picks the first supported browser language from the preference list', () => {
    expect(resolveBrowserLocale(['xx-YY', 'es-MX', 'en-US'])).toBe('es')
    expect(resolveBrowserLocale(['fr-CA'])).toBe('fr')
    expect(resolveBrowserLocale(['zh-TW', 'ja-JP'])).toBe('en')
    expect(resolveBrowserLocale(['xx-YY'])).toBe('en')
    expect(resolveBrowserLocale([])).toBe('en')
    expect(resolveBrowserLocale('de-AT')).toBe('de')
  })
})

describe('i18n messages', () => {
  it('translates the same key set in every locale', async () => {
    const keys = Object.keys(en)
    for (const { value } of SUPPORTED_LOCALES) {
      await setLocale(value)
      for (const key of keys) {
        const translated = t(key, { count: 2, account: 'alice', user: 'alice', tag: 'hive', query: 'test', time: 'now', target: 'Home', total: 10 })
        expect(translated, value + ':' + key).not.toBe('')
        expect(translated, value + ':' + key).not.toBe(key)
      }
    }
  })

  it('keeps every locale catalog complete and structurally compatible', () => {
    const keys = Object.keys(en)
    expect(Object.keys(catalogs)).toHaveLength(16)
    for (const [path, module] of Object.entries(catalogs)) {
      const dictionary = module.default
      expect(Object.keys(dictionary), path).toEqual(keys)
      for (const key of keys) {
        expect(typeof dictionary[key], path + ':' + key).toBe(typeof en[key])
        const expected = placeholders(valuesOf(en[key])[0])
        for (const value of valuesOf(dictionary[key])) {
          expect(placeholders(value), path + ':' + key).toBe(expected)
        }
      }
    }
  })

  it('translates the home and onboarding copy and falls back to English', async () => {
    await setLocale('es')
    expect(locale.value).toBe('es')
    expect(t('guest.title')).toBe('¿Eres nuevo en Hive?')
    expect(t('home.title')).toBe('Hive de un vistazo')
    expect(t('home.links.browse')).toBe('Explorar publicaciones')
    expect(t('missing.key')).toBe('missing.key')

    await setLocale('zh')
    expect(t('settings.title')).toBe('设置')
    expect(t('nav.footer.withLove')).toBeTruthy()

    await setLocale('en')
    expect(t('guest.title')).toBe('New to Hive?')
  })

  it('selects plural forms with Intl.PluralRules', async () => {
    await setLocale('en')
    expect(t('common.items', { count: 1 })).toBe('Cart, 1 item')
    expect(t('common.items', { count: 2 })).toBe('Cart, 2 items')

    await setLocale('ru')
    expect(t('common.minutes', { count: 1 })).toContain('1')
    expect(t('common.minutes', { count: 3 })).toContain('3')
    expect(t('common.minutes', { count: 5 })).toContain('5')

    await setLocale('ja')
    expect(t('common.items', { count: 2 })).toContain('2')
  })

  it('interpolates named parameters and never leaves placeholders behind', async () => {
    await setLocale('en')
    expect(t('palette.account.wallet.label', { user: 'alice' })).toBe('Wallet · @alice')
    expect(t('dataNotice.saved', { time: '2 minutes ago' })).toBe('saved 2 minutes ago')
    expect(t('common.items', { count: 2 })).not.toContain('{')
  })
})

describe('i18n formatting and persistence', () => {
  it('formats numbers, dates and relative times with the active locale', async () => {
    await setLocale('de')
    expect(formatNumber(1234.5)).toMatch(/1\.234,5/)
    expect(formatDate(new Date('2026-12-02T12:00:00Z'), { dateStyle: 'short' })).toBeTruthy()
    expect(formatDate('not-a-date')).toBe('')

    const now = new Date('2026-12-02T12:00:00Z').getTime()
    const relative = formatRelativeTime(now - 3 * 60 * 1000, { now })
    expect(relative).toContain('3')
  })

  it('applies the locale to the document element', async () => {
    await setLocale('pt')
    expect(document.documentElement.lang).toBe('pt-BR')
    expect(document.documentElement.dir).toBe('ltr')
    applyDocumentLang()
    expect(document.documentElement.lang).toBe('pt-BR')
  })

  it('persists the chosen locale and coerces unknown values to English', async () => {
    const setItem = vi.fn()
    vi.stubGlobal('localStorage', { getItem: vi.fn(() => null), setItem })
    await expect(setLocale('es')).resolves.toBe('es')
    expect(setItem).toHaveBeenCalledWith('banksia_locale', 'es')
    await expect(setLocale('de')).resolves.toBe('de')
    expect(setItem).toHaveBeenLastCalledWith('banksia_locale', 'de')
    await expect(setLocale('de-DE')).resolves.toBe('de')
    await expect(setLocale('xx')).resolves.toBe('en')
    expect(setItem).toHaveBeenLastCalledWith('banksia_locale', 'en')
  })
})
