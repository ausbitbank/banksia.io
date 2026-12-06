// How many cards to show after the posts array is replaced. Appending a page
// and restoring a cached feed must not collapse the list back to the first four.
export function nextShownCount ({ previous, next, restored, shown }) {
  const list = Array.isArray(next) ? next : []
  if (restored) return list.length
  const prior = Array.isArray(previous) ? previous : []
  const sameHead = prior.length > 0 && list.length >= prior.length &&
    prior[0] && list[0] &&
    prior[0].author === list[0].author &&
    prior[0].permlink === list[0].permlink
  if (sameHead) return shown
  return Math.min(4, list.length || 4)
}
