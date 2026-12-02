import { watch } from 'vue'
import { defineBoot } from '#q-app'
import {
  applyDocumentLang,
  formatDate,
  formatNumber,
  formatRelativeTime,
  loadLocale,
  locale,
  t
} from 'src/i18n'

export default defineBoot(async ({ app }) => {
  await loadLocale(locale.value)
  applyDocumentLang()
  watch(locale, applyDocumentLang)

  app.config.globalProperties.$t = t
  app.config.globalProperties.$locale = locale
  app.config.globalProperties.$formatNumber = formatNumber
  app.config.globalProperties.$formatDate = formatDate
  app.config.globalProperties.$formatRelativeTime = formatRelativeTime
})
