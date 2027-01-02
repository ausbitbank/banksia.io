import { watch } from 'vue'
import { defineBoot } from '#q-app'
import {
  LOCALE_STORAGE_KEY,
  applyDocumentLang,
  formatDate,
  formatNumber,
  formatRelativeTime,
  loadLocale,
  locale,
  setLocale,
  t
} from 'src/i18n'
import { syncQuasarLanguage } from 'src/i18n/quasar'

export default defineBoot(async ({ app }) => {
  await loadLocale(locale.value)
  applyDocumentLang()
  await syncQuasarLanguage(locale.value)
  watch(locale, (value) => {
    applyDocumentLang()
    void syncQuasarLanguage(value)
  })
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key !== LOCALE_STORAGE_KEY) return
      void setLocale(event.newValue || 'en', { persist: false })
    })
  }

  app.config.globalProperties.$t = t
  app.config.globalProperties.$locale = locale
  app.config.globalProperties.$formatNumber = formatNumber
  app.config.globalProperties.$formatDate = formatDate
  app.config.globalProperties.$formatRelativeTime = formatRelativeTime
})
