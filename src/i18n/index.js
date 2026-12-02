// Scoped i18n foundation.
//
// This is deliberately a small preview, not a full translation of the app:
// English and Spanish for the home onboarding and quick links. Posts always
// stay in the language their author wrote. A saved choice wins; otherwise a
// Spanish browser gets Spanish. Components mark translated regions with
// `lang="es"` so a screen reader does not read Spanish as English.

import { ref } from 'vue'

export const SUPPORTED_LOCALES = [
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Español' }
]

const STORAGE_KEY = 'banksia_locale'

const MESSAGES = {
  en: {
    'home.eyebrow': 'Hive network dashboard',
    'home.title': 'Hive at a glance',
    'home.tagline': 'Live blocks, markets, governance and community posts — read straight from the Hive blockchain.',
    'home.links.browse': 'Browse posts',
    'home.links.blogs': 'Blogs',
    'home.links.shorts': 'Short posts',
    'home.links.blocks': 'Blocks',
    'home.links.witnesses': 'Witnesses',
    'home.links.markets': 'Markets',
    'home.links.proposals': 'Proposals',
    'home.links.customise': 'Customise',
    'guest.title': 'New to Hive?',
    'guest.body': 'Hive is a social blockchain where your posts, followers and wallet belong to you.',
    'guest.about': 'See how it works',
    'guest.dismiss': 'Not now',
    'guest.cta': 'Create a free account'
  },
  es: {
    'home.eyebrow': 'Panel de la red Hive',
    'home.title': 'Hive de un vistazo',
    'home.tagline': 'Bloques, mercados, gobernanza y publicaciones de la comunidad en vivo — leídos directamente de la cadena de bloques de Hive.',
    'home.links.browse': 'Explorar publicaciones',
    'home.links.blogs': 'Blogs',
    'home.links.shorts': 'Publicaciones cortas',
    'home.links.blocks': 'Bloques',
    'home.links.witnesses': 'Testigos',
    'home.links.markets': 'Mercados',
    'home.links.proposals': 'Propuestas',
    'home.links.customise': 'Personalizar',
    'guest.title': '¿Nuevo en Hive?',
    'guest.body': 'Hive es una cadena de bloques social donde tus publicaciones, seguidores y cartera te pertenecen.',
    'guest.about': 'Descubre cómo funciona',
    'guest.dismiss': 'Ahora no',
    'guest.cta': 'Crear una cuenta gratis'
  }
}

/** A supported locale for any input, defaulting to English. */
export function resolveLocale (value) {
  const code = String(value || '').trim().toLowerCase()
  return code.startsWith('es') ? 'es' : 'en'
}

function detectLocale () {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) return resolveLocale(stored)
  } catch {
    // Storage may be unavailable; fall through to the browser language.
  }
  const browser = typeof navigator !== 'undefined' ? navigator.language : 'en'
  return resolveLocale(browser)
}

export const locale = ref(detectLocale())

/** Persist and apply a locale. Unknown values fall back to English. */
export function setLocale (value) {
  const next = resolveLocale(value)
  locale.value = next
  try {
    localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // The in-memory locale still applies for this page.
  }
  return next
}

/** Translate a key, with `{name}` interpolation and English fallback. */
export function t (key, params = {}) {
  const dictionary = MESSAGES[locale.value] || MESSAGES.en
  const template = dictionary[key] ?? MESSAGES.en[key] ?? key
  return String(template).replace(/\{(\w+)\}/g, (_, name) => (
    params[name] === undefined ? '' : String(params[name])
  ))
}
