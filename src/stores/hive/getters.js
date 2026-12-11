export function communityInfoFor (state) {
  return (community) => state.communityInfo[community]
}

/** Operations only, derived from the single queueEntries list. */
export function queue (state) {
  return state.queueEntries.map(entry => entry.action)
}

/** Per-operation status metadata, derived from the same list. */
export function queueMeta (state) {
  return state.queueEntries.map(entry => entry.meta)
}
