import { describe, expect, it } from 'vitest'
import {
  compareFrontend,
  parseFrontendMetadata,
  parsePostReference,
  validatePost
} from '../../scripts/verify-post-metadata.mjs'

function content (metadata = {}, extra = {}) {
  return {
    author: 'ausbitbank',
    permlink: 'hive-recovery-guide',
    category: 'banksia',
    title: 'Hive Recovery Guide',
    body: 'A post body.',
    json_metadata: {
      app: 'banksia.io',
      format: 'markdown',
      tags: ['banksia', 'recovery', 'security'],
      description: 'Account recovery without sharing a key.',
      ...metadata
    },
    ...extra
  }
}

describe('post metadata verification', () => {
  it('parses handles and post URLs', () => {
    expect(parsePostReference('@ausbitbank/hive-recovery-guide'))
      .toEqual({ author: 'ausbitbank', permlink: 'hive-recovery-guide' })
    expect(parsePostReference('https://banksia.io/banksia/@ausbitbank/hive-recovery-guide'))
      .toEqual({ author: 'ausbitbank', permlink: 'hive-recovery-guide' })
    expect(parsePostReference('https://peakd.com/@ausbitbank/hive-recovery-guide'))
      .toEqual({ author: 'ausbitbank', permlink: 'hive-recovery-guide' })
    expect(parsePostReference('not a post')).toBeNull()
  })

  it('accepts the metadata contract the composer writes', () => {
    const result = validatePost(content({
      image: ['https://files.banksia.io/cover.png'],
      users: ['hive.blog'],
      ai_tools: { writing_edit: true },
      portfolio: true,
      countdown: '2026-12-31T23:59:59Z'
    }))
    expect(result.problems).toEqual([])
    expect(result.tags).toEqual(['banksia', 'recovery', 'security'])
  })

  it('reports first-tag, disclosure and cross-post drift', () => {
    const result = validatePost(content({
      tags: ['other', 'recovery'],
      ai_tools: { writing_edit: true },
      ai_authorship: 'human',
      original_author: 'alice',
      original_permlink: 'original-post'
    }, { category: 'banksia' }))
    expect(result.problems).toContain('The first tag "other" does not match the post category "banksia".')
    expect(result.problems).toContain('A post cannot claim 100% human authorship and carry ai_tools.')
    expect(result.problems).toContain('Cross-post original fields require cross_post: true.')
  })

  it('reads another frontend meta tags and compares the visible summary', () => {
    const meta = parseFrontendMetadata(`
      <meta name="description" content="Account recovery without sharing a key.">
      <meta property="og:image" content="https://images.hive.blog/1200x630/https:/files.banksia.io/cover.png">
    `)
    expect(meta.description).toBe('Account recovery without sharing a key.')
    expect(compareFrontend({
      description: 'Account recovery without sharing a key.',
      image: ['https://files.banksia.io/cover.png']
    }, meta).warnings).toEqual([])
    expect(compareFrontend({
      description: 'Account recovery without sharing a key.',
      image: ['https://files.banksia.io/other.png']
    }, meta).warnings).toHaveLength(1)
  })
})
