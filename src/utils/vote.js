// Shared vote direction helper.
//
// Condenser, bridge and cached/snapshot reads describe votes differently:
// `rshares`/`percent` may be numbers or numeric strings, an entry may be
// missing fields, and partially hydrated rows omit `active_votes`. `rshares`
// is authoritative when non-zero; `percent` is the fallback.

function finiteNumber (value) {
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

/** 1 for upvotes, -1 for downvotes, 0 for neutral/zero votes. */
export function voteDirection (vote) {
  if (!vote || typeof vote !== 'object') return 0
  const rshares = finiteNumber(vote.rshares)
  if (rshares) return Math.sign(rshares)
  const percent = finiteNumber(vote.percent)
  if (percent) return Math.sign(percent)
  return 0
}