import { t } from '../i18n'
import { postMetadata } from './hiveMetadata'

export const AI_TOOL_LABELS = {
  get media_generation () { return t('aiDisclosure.toolMediaGeneration') },
  get translation () { return t('aiDisclosure.toolTranslation') },
  get post_draft () { return t('aiDisclosure.toolPostDraft') },
  get writing_edit () { return t('aiDisclosure.toolWritingEdit') },
  get research () { return t('aiDisclosure.toolResearch') },
  get other () { return t('aiDisclosure.toolOther') }
}

/** Any truthy tool flag means the author disclosed AI usage. */
export function hasAiToolFlags (metadata) {
  const tools = metadata && metadata.ai_tools
  return Boolean(tools && typeof tools === 'object' && Object.keys(tools).some(key => tools[key]))
}

/**
 * Classify a post's authorship declaration. AI flags win over a stale human
 * claim so a conflicted post never under-discloses AI usage.
 */
export function aiDisclosureKind (post) {
  const metadata = postMetadata(post)
  if (hasAiToolFlags(metadata)) return 'ai'
  return metadata.ai_authorship === 'human' ? 'human' : 'none'
}

/** Human-readable tool labels for a post's AI disclosure tooltip. */
export function postAiToolLabels (post) {
  const metadata = postMetadata(post)
  const tools = metadata.ai_tools
  if (!tools || typeof tools !== 'object') return []
  return Object.keys(tools)
    .filter(key => tools[key])
    .map(key => AI_TOOL_LABELS[key] || key.replace(/_/g, ' '))
}
