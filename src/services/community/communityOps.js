// Pure builders and validation for Hivemind community operations.
//
// Every community write is a `custom_json` with id `community` and a two-item
// JSON array: `[action, body]`. Keeping the builders here means the queue, the
// composer and the management console all emit exactly the same shape and
// enforce the same limits Hivemind does.

import { safeExternalUrl } from '../../utils/safeUrl'
import {
  communityTypeKey,
  isCommunityName,
  normalizeCommunityName
} from './communityIdentity'
import { normalizeAssignableRole } from './communityRoles'

export {
  ASSIGNABLE_COMMUNITY_ROLES,
  canAdminCommunity,
  canAssignCommunityRole,
  canModerateCommunity,
  canPostInCommunity,
  COMMUNITY_ROLE_LABELS,
  COMMUNITY_ROLE_VALUES,
  communityRoleLabel,
  communityRoleValue,
  normalizeAssignableRole
} from './communityRoles'

export const COMMUNITY_OP_ID = 'community'

const ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/
const PERMLINK_RE = /^[a-z0-9][a-z0-9-]{0,254}$/
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i

// ISO 639-1 codes accepted by Hivemind's community property validator.
const LANGUAGES = new Set((
  'ab,aa,af,ak,sq,am,ar,an,hy,as,av,ae,ay,az,bm,ba,eu,be,bn,bh,bi,' +
  'bs,br,bg,my,ca,ch,ce,ny,zh,cv,kw,co,cr,hr,cs,da,dv,nl,dz,en,eo,' +
  'et,ee,fo,fj,fi,fr,ff,gl,ka,de,el,gn,gu,ht,ha,he,hz,hi,ho,hu,ia,' +
  'id,ie,ga,ig,ik,io,is,it,iu,ja,jv,kl,kn,kr,ks,kk,km,ki,rw,ky,kv,' +
  'kg,ko,ku,kj,la,lb,lg,li,ln,lo,lt,lu,lv,gv,mk,mg,ms,ml,mt,mi,mr,' +
  'mh,mn,na,nv,nd,ne,ng,nb,nn,no,ii,nr,oc,oj,cu,om,or,os,pa,pi,fa,' +
  'pl,ps,pt,qu,rm,rn,ro,ru,sa,sc,sd,se,sm,sg,sr,gd,sn,si,sk,sl,so,' +
  'st,es,su,sw,ss,sv,ta,te,tg,th,ti,bo,tk,tl,tn,to,tr,ts,tt,tw,ty,' +
  'ug,uk,ur,uz,ve,vi,vo,wa,cy,wo,fy,xh,yi,yo,za'
).split(','))

export const COMMUNITY_LANGUAGES = [...LANGUAGES].sort()

export const COMMUNITY_PROP_KEYS = [
  'title',
  'about',
  'lang',
  'is_nsfw',
  'description',
  'flag_text',
  'settings',
  'type_id'
]

function trimText (value) {
  return String(value ?? '').trim()
}

function requireAccount (value, label = 'account') {
  const account = normalizeCommunityName(value)
  if (!ACCOUNT_RE.test(account)) throw new Error('A valid Hive ' + label + ' is required.')
  return account
}

function requireCommunity (value) {
  const community = normalizeCommunityName(value)
  if (!isCommunityName(community)) {
    throw new Error('A valid Hive community name is required (hive-[123] + 4 to 6 digits).')
  }
  return community
}

function requirePermlink (value) {
  const permlink = trimText(value).toLowerCase()
  if (!PERMLINK_RE.test(permlink)) throw new Error('A valid post permlink is required.')
  return permlink
}

function requireNote (value) {
  const note = trimText(value)
  if (!note) throw new Error('A moderation note is required.')
  if (note.length > 120) throw new Error('Moderation notes are limited to 120 characters.')
  return note
}

function validateSettings (settings) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new Error('Community settings must be an object.')
  }
  const out = { ...settings }
  for (const key of ['avatar_url', 'cover_url']) {
    if (!Object.prototype.hasOwnProperty.call(out, key)) continue
    const value = trimText(out[key])
    if (!value) {
      out[key] = ''
      continue
    }
    if (value.length >= 1024) throw new Error('Community ' + key.replace('_url', '') + ' URL is too long.')
    const safe = safeExternalUrl(value)
    if (!safe) throw new Error('Community ' + key.replace('_url', '') + ' must be an http(s) URL.')
    out[key] = safe
  }
  for (const key of ['bg_color', 'bg_color2']) {
    if (!Object.prototype.hasOwnProperty.call(out, key)) continue
    const value = trimText(out[key])
    if (value && !HEX_COLOR_RE.test(value)) throw new Error('Community colours must be #RRGGBB.')
    out[key] = value
  }
  return out
}

/**
 * Validate and normalise an `updateProps` payload.
 *
 * The returned object only contains keys the caller supplied. Settings keep
 * every unknown key so a save cannot silently delete another client's display
 * data. Returns `{ props, errors }` rather than throwing so forms can show all
 * problems at once.
 */
export function validateCommunityProps (input = {}) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const errors = []
  const props = {}

  for (const key of Object.keys(source)) {
    if (!COMMUNITY_PROP_KEYS.includes(key)) {
      errors.push('Unknown community property: ' + key)
    }
  }

  if (Object.prototype.hasOwnProperty.call(source, 'title')) {
    const title = trimText(source.title)
    if (title.length < 3) errors.push('Community title must be at least 3 characters.')
    else if (title.length > 20) errors.push('Community title is limited to 20 characters.')
    else if (/^[@#]/.test(title)) errors.push('Community title cannot start with @ or #.')
    else props.title = title
  }

  if (Object.prototype.hasOwnProperty.call(source, 'about')) {
    const about = trimText(source.about)
    if (about.length > 120) errors.push('Community about text is limited to 120 characters.')
    else props.about = about
  }

  if (Object.prototype.hasOwnProperty.call(source, 'lang')) {
    const lang = trimText(source.lang).toLowerCase()
    if (!LANGUAGES.has(lang)) errors.push('Choose a valid two-letter language code.')
    else props.lang = lang
  }

  if (Object.prototype.hasOwnProperty.call(source, 'is_nsfw')) {
    if (typeof source.is_nsfw !== 'boolean') errors.push('NSFW must be true or false.')
    else props.is_nsfw = source.is_nsfw
  }

  if (Object.prototype.hasOwnProperty.call(source, 'description')) {
    const description = trimText(source.description)
    if (description.length > 1000) errors.push('Community description is limited to 1,000 characters.')
    else props.description = description
  }

  if (Object.prototype.hasOwnProperty.call(source, 'flag_text')) {
    const flagText = trimText(source.flag_text)
    if (flagText.length > 1000) errors.push('Community rules are limited to 1,000 characters.')
    else props.flag_text = flagText
  }

  if (Object.prototype.hasOwnProperty.call(source, 'type_id')) {
    const typeId = Number(source.type_id)
    if (![1, 2, 3].includes(typeId)) errors.push('Community type must be Topic, Journal or Council.')
    else props.type_id = typeId
  }

  if (Object.prototype.hasOwnProperty.call(source, 'settings')) {
    try {
      props.settings = validateSettings(source.settings)
    } catch (error) {
      errors.push(error.message)
    }
  }

  if (!errors.length && Object.keys(props).length === 0) {
    errors.push('No community properties were provided.')
  }

  return { props, errors }
}

function customJson (actor, action, body) {
  const account = requireAccount(actor, 'signing account')
  return ['custom_json', {
    required_auths: [],
    required_posting_auths: [account],
    id: COMMUNITY_OP_ID,
    json: JSON.stringify([action, body])
  }]
}

export function communityOperationBody (operation) {
  if (!Array.isArray(operation) || operation[0] !== 'custom_json') return null
  const data = operation[1] || {}
  if (data.id !== COMMUNITY_OP_ID) return null
  try {
    const parsed = JSON.parse(data.json)
    return Array.isArray(parsed) && parsed.length === 2 ? parsed : null
  } catch {
    return null
  }
}

export function subscribeCommunityOperation (actor, community) {
  return customJson(actor, 'subscribe', { community: requireCommunity(community) })
}

export function unsubscribeCommunityOperation (actor, community) {
  return customJson(actor, 'unsubscribe', { community: requireCommunity(community) })
}

export function updateCommunityPropsOperation (actor, community, props) {
  const { props: valid, errors } = validateCommunityProps(props)
  if (errors.length) throw new Error(errors[0])
  return customJson(actor, 'updateProps', {
    community: requireCommunity(community),
    props: valid
  })
}

export function setCommunityRoleOperation (actor, community, account, role) {
  return customJson(actor, 'setRole', {
    community: requireCommunity(community),
    account: requireAccount(account, 'member account'),
    role: normalizeAssignableRole(role)
  })
}

export function setCommunityUserTitleOperation (actor, community, account, title) {
  const value = trimText(title)
  if (value.length > 32) throw new Error('Community user titles are limited to 32 characters.')
  return customJson(actor, 'setUserTitle', {
    community: requireCommunity(community),
    account: requireAccount(account, 'member account'),
    title: value
  })
}

export function muteCommunityPostOperation (actor, community, account, permlink, notes) {
  return customJson(actor, 'mutePost', {
    community: requireCommunity(community),
    account: requireAccount(account, 'post author'),
    permlink: requirePermlink(permlink),
    notes: requireNote(notes)
  })
}

export function unmuteCommunityPostOperation (actor, community, account, permlink, notes) {
  return customJson(actor, 'unmutePost', {
    community: requireCommunity(community),
    account: requireAccount(account, 'post author'),
    permlink: requirePermlink(permlink),
    notes: requireNote(notes)
  })
}

export function pinCommunityPostOperation (actor, community, account, permlink) {
  return customJson(actor, 'pinPost', {
    community: requireCommunity(community),
    account: requireAccount(account, 'post author'),
    permlink: requirePermlink(permlink)
  })
}

export function unpinCommunityPostOperation (actor, community, account, permlink) {
  return customJson(actor, 'unpinPost', {
    community: requireCommunity(community),
    account: requireAccount(account, 'post author'),
    permlink: requirePermlink(permlink)
  })
}

export function flagCommunityPostOperation (actor, community, account, permlink, notes) {
  return customJson(actor, 'flagPost', {
    community: requireCommunity(community),
    account: requireAccount(account, 'post author'),
    permlink: requirePermlink(permlink),
    notes: requireNote(notes)
  })
}

export function communityOperationSummary (operation) {
  const parsed = communityOperationBody(operation)
  if (!parsed) return ''
  const [action, body = {}] = parsed
  const community = body.community ? '@' + body.community : 'community'
  switch (action) {
    case 'subscribe':
      return 'Subscribe to ' + community
    case 'unsubscribe':
      return 'Unsubscribe from ' + community
    case 'updateProps':
      return 'Update ' + community + ' settings'
    case 'setRole':
      return 'Set @' + (body.account || 'member') + ' as ' + (body.role || 'member') + ' in ' + community
    case 'setUserTitle':
      return 'Set @' + (body.account || 'member') + ' title in ' + community
    case 'mutePost':
      return 'Mute @' + (body.account || 'author') + '/' + (body.permlink || 'post') + ' in ' + community
    case 'unmutePost':
      return 'Unmute @' + (body.account || 'author') + '/' + (body.permlink || 'post') + ' in ' + community
    case 'pinPost':
      return 'Pin @' + (body.account || 'author') + '/' + (body.permlink || 'post') + ' in ' + community
    case 'unpinPost':
      return 'Unpin @' + (body.account || 'author') + '/' + (body.permlink || 'post') + ' in ' + community
    case 'flagPost':
      return 'Flag @' + (body.account || 'author') + '/' + (body.permlink || 'post') + ' in ' + community
    default:
      return ''
  }
}

/** Whether a community record/type lets this role publish a top-level post. */
export function communityTypePostingRequirement (record) {
  const type = communityTypeKey(record?.type_id ?? record?.type)
  return type === 'topic' ? 'Anyone not muted can post.' : 'Only members can post.'
}
