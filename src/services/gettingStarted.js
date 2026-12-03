// Pure shaping for the dashboard's getting-started card.
//
// Only steps that can be checked from public chain data are included. Anything
// that would need a private key, a browser permission or a separate service is
// left as a link, not a fake checkbox.

import { hasProfileMetadata } from './accountOnboarding'

function count (value) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : 0
}

/**
 * Build the three-step starter checklist.
 *
 * `followCount` is the raw `condenser_api.get_follow_count` result. When it is
 * missing, the follow step is marked `unknown` rather than incomplete so the
 * card does not claim the user follows nobody.
 */
export function gettingStartedSummary ({ account = null, followCount = null } = {}) {
  const name = account?.name || ''
  const profile = hasProfileMetadata(account?.posting_json_metadata) ||
    hasProfileMetadata(account?.json_metadata)
  const posts = count(account?.post_count)
  const followingKnown = Boolean(followCount && typeof followCount === 'object')
  const following = count(followCount?.following_count)
  const followDone = followingKnown && following > 0

  const steps = [
    {
      id: 'profile',
      label: 'Complete your profile',
      detail: 'Add a name, about and avatar so people can find you.',
      done: profile,
      unknown: false,
      to: name ? '/@' + name : '/start',
      cta: profile ? 'View profile' : 'Open profile'
    },
    {
      id: 'post',
      label: 'Write your first post',
      detail: 'Share something with a community. Drafts save in this browser.',
      done: posts > 0,
      unknown: false,
      to: '/compose',
      cta: posts > 0 ? 'Write another' : 'Open composer'
    },
    {
      id: 'follow',
      label: 'Follow a few people',
      detail: 'Your feed gets better when you follow people you like.',
      done: followDone,
      unknown: !followingKnown,
      to: '/accounts',
      cta: followingKnown ? 'Find people' : 'Try the account directory'
    }
  ]

  const doneCount = steps.filter(step => step.done).length
  return {
    accountName: name,
    steps,
    doneCount,
    total: steps.length,
    percent: Math.round((doneCount / steps.length) * 100),
    complete: doneCount === steps.length,
    hasUnknown: steps.some(step => step.unknown),
    posts,
    following: followingKnown ? following : null,
    hasProfile: profile
  }
}

export default gettingStartedSummary
