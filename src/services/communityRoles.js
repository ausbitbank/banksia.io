// Community role constants and permission rules.
//
// Kept separate from `communityOps` so pages that only need to display a role
// or decide whether a viewer can post do not pull in the operation builders,
// language list and URL validation.

export const COMMUNITY_ROLE_VALUES = {
  muted: -2,
  guest: 0,
  member: 2,
  mod: 4,
  admin: 6,
  owner: 8
}

export const COMMUNITY_ROLE_LABELS = {
  muted: 'Muted',
  guest: 'Guest',
  member: 'Member',
  mod: 'Moderator',
  admin: 'Admin',
  owner: 'Owner'
}

export const ASSIGNABLE_COMMUNITY_ROLES = ['muted', 'guest', 'member', 'mod', 'admin']

export function communityRoleValue (role) {
  const key = String(role || '').trim().toLowerCase()
  return Object.prototype.hasOwnProperty.call(COMMUNITY_ROLE_VALUES, key)
    ? COMMUNITY_ROLE_VALUES[key]
    : null
}

export function communityRoleLabel (role) {
  const key = String(role || '').trim().toLowerCase()
  return COMMUNITY_ROLE_LABELS[key] || ''
}

export function normalizeAssignableRole (role) {
  const key = String(role || '').trim().toLowerCase()
  if (key === 'none') return 'guest'
  if (!ASSIGNABLE_COMMUNITY_ROLES.includes(key)) {
    throw new Error('Role must be muted, guest, member, mod or admin.')
  }
  return key
}

export function canModerateCommunity (role) {
  return (communityRoleValue(role) ?? 0) >= COMMUNITY_ROLE_VALUES.mod
}

export function canAdminCommunity (role) {
  return (communityRoleValue(role) ?? 0) >= COMMUNITY_ROLE_VALUES.admin
}

export function canAssignCommunityRole (actorRole, targetRole) {
  const actor = communityRoleValue(actorRole)
  const target = communityRoleValue(targetRole)
  return actor !== null && actor >= COMMUNITY_ROLE_VALUES.mod && target !== null && actor > target
}

export function canPostInCommunity ({ typeId = 1, role = 'guest' } = {}) {
  const roleValue = communityRoleValue(role) ?? COMMUNITY_ROLE_VALUES.guest
  if (roleValue < COMMUNITY_ROLE_VALUES.guest) return false
  const type = Number(typeId) || 1
  if (type === 2 || type === 3) return roleValue >= COMMUNITY_ROLE_VALUES.member
  return true
}
