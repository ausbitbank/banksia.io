// Curated examples for the public showcase.
//
// Keep this list small and intentional. A showcase is an editorial surface, not
// a directory: every entry should be a blog the owner is happy to point at, and
// the page should still look good with four cards.

import { t } from '../i18n/index.js'

export const SHOWCASE_BLOGS = Object.freeze([
  Object.freeze({
    account: 'banksia-demo',
    get title () { return t('showcase.blog.banksiaDemo.title') },
    get description () { return t('showcase.blog.banksiaDemo.description') },
    theme: 'Paper',
    tags: ['demo', 'guide']
  }),
  Object.freeze({
    account: 'ausbitbank',
    get title () { return t('showcase.blog.ausbitbank.title') },
    get description () { return t('showcase.blog.ausbitbank.description') },
    theme: 'Studio',
    tags: ['hive', 'infrastructure']
  }),
  Object.freeze({
    account: 'banksia-io',
    get title () { return t('showcase.blog.banksiaIo.title') },
    get description () { return t('showcase.blog.banksiaIo.description') },
    theme: 'Journal',
    tags: ['product', 'changelog']
  })
])
