import { describe, expect, it } from 'vitest'
import { aiDisclosureKind, hasAiToolFlags, postAiToolLabels } from '../../src/utils/aiDisclosure'

describe('AI disclosure classification', () => {
  it('classifies human, AI-assisted and undeclared posts', () => {
    expect(aiDisclosureKind({ json_metadata: { ai_authorship: 'human' } })).toBe('human')
    expect(aiDisclosureKind({ json_metadata: { ai_tools: { research: true } } })).toBe('ai')
    expect(aiDisclosureKind({ json_metadata: {} })).toBe('none')
  })

  it('lets AI flags win over a human claim', () => {
    expect(aiDisclosureKind({
      json_metadata: { ai_authorship: 'human', ai_tools: { research: true } }
    })).toBe('ai')
  })

  it('reads string metadata and labels known and unknown tools', () => {
    const metadata = JSON.stringify({
      ai_tools: { research: true, media_generation: true, custom_tool: true, translation: false }
    })
    expect(hasAiToolFlags(JSON.parse(metadata))).toBe(true)
    expect(postAiToolLabels({ json_metadata: metadata })).toEqual([
      'AI-assisted research',
      'AI-generated media',
      'custom tool'
    ])
    expect(postAiToolLabels({ json_metadata: {} })).toEqual([])
  })
})
