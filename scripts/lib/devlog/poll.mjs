import {
  POLL_CHOICE_MAX,
  POLL_MAX_CHOICES,
  POLL_MIN_CHOICES,
  POLL_PROTOCOL_DEFAULTS,
  POLL_QUESTION,
  POLL_QUESTION_MAX,
  POLL_SUGGESTED_CHOICES,
  SECTION_POLL_LABELS
} from './config.mjs'

function cleanChoices (values) {
  const seen = new Set()
  const choices = []
  for (const value of values) {
    const choice = String(value || '').trim()
    if (!choice || seen.has(choice.toLowerCase())) continue
    seen.add(choice.toLowerCase())
    choices.push(choice)
    if (choices.length >= POLL_SUGGESTED_CHOICES) break
  }
  return choices
}

/**
 * Build the poll definition for a range post. Sections supply the choices
 * unless a per-post override names them. The result is already in the
 * Hive Open Polls json_metadata shape.
 */
export function makePoll (sections = [], override = {}) {
  const source = override && typeof override === 'object' ? override : {}
  const question = String(source.question || POLL_QUESTION).trim()
  const supplied = Array.isArray(source.choices) ? source.choices : []
  const choices = cleanChoices(supplied.length
    ? supplied
    : sections.map(section => SECTION_POLL_LABELS[section.key] || section.title))
  if (choices.length < POLL_MIN_CHOICES) {
    for (const fallback of ['Something else']) {
      if (choices.length >= POLL_MIN_CHOICES) break
      if (!choices.includes(fallback)) choices.push(fallback)
    }
  }
  return {
    ...POLL_PROTOCOL_DEFAULTS,
    ...source,
    question,
    choices
  }
}

/** Protocol limits that would make a node or indexer reject the poll. */
export function pollProblems (poll) {
  if (!poll || typeof poll !== 'object') return ['No poll definition.']
  const problems = []
  const question = String(poll.question || '').trim()
  if (!question) problems.push('Poll question is empty.')
  else if (question.length > POLL_QUESTION_MAX) problems.push(`Poll question is ${question.length}/${POLL_QUESTION_MAX} characters.`)
  const choices = Array.isArray(poll.choices) ? poll.choices : []
  if (choices.length < POLL_MIN_CHOICES) problems.push(`Poll has ${choices.length} choices; add at least ${POLL_MIN_CHOICES}.`)
  if (choices.length > POLL_MAX_CHOICES) problems.push(`Poll has ${choices.length} choices; the protocol allows ${POLL_MAX_CHOICES}.`)
  const seen = new Set()
  for (const value of choices) {
    const choice = String(value || '').trim()
    if (!choice) problems.push('Poll has an empty choice.')
    else if (choice.length > POLL_CHOICE_MAX) problems.push(`Choice "${choice}" is ${choice.length}/${POLL_CHOICE_MAX} characters.`)
    if (seen.has(choice.toLowerCase())) problems.push(`Duplicate poll choice: "${choice}".`)
    seen.add(choice.toLowerCase())
  }
  return problems
}
