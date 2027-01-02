// Viewer appearance preferences (site theme, profile skins, motion, contrast).
//
// This store is intentionally separate from `hive.user.settings`: appearance is
// a device preference that works signed out and must not be overwritten when the
// settings dialog saves voting or node settings.

import { defineStore } from 'pinia'
import { getTheme, DEFAULT_THEME_ID } from 'src/themes/registry'
import { validateTheme } from 'src/themes/schema'
import { backdropForTheme } from 'src/themes/backdrops'
import { quasarVarsFor, themeModeOf, tokensFor } from 'src/themes/tokens'
import { ignoreError } from 'src/utils/bestEffort'
import { t } from 'src/i18n'

export const APPEARANCE_STORAGE_KEY = 'ausbit:appearance'
export const APPEARANCE_BOOT_KEY = 'ausbit:appearance:boot'
export const APPEARANCE_SYNC_CHANNEL = 'banksia:appearance'
export const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)'

const APPEARANCE_SYNC_TYPE = 'appearance-sync'
const SYNC_FIELDS = [
  'themeId',
  'followSystem',
  'profileSkins',
  'skinEffects',
  'showSkinStatus',
  'showSkinExtras',
  'motion',
  'highContrast',
  'ignoredSkinAuthors',
  'customTheme'
]
const TAB_ID = 'tab-' + Math.random().toString(36).slice(2, 10)

export const DEFAULT_APPEARANCE = {
  themeId: DEFAULT_THEME_ID,
  followSystem: false,
  profileSkins: 'on',
  skinEffects: 'full',
  showSkinStatus: true,
  showSkinExtras: true,
  motion: 'system',
  highContrast: false,
  ignoredSkinAuthors: [],
  customTheme: null
}

function normalizeCustomTheme (value) {
  if (!value || typeof value !== 'object') return null
  const result = validateTheme(value)
  return result.ok ? result.theme : null
}

function normalizeAuthor (value) {
  return String(value || '').trim().toLowerCase().slice(0, 16)
}

function normalizeIgnoredAuthors (value) {
  if (!Array.isArray(value)) return []
  return [...new Set(value.map(normalizeAuthor).filter(Boolean))].slice(0, 200)
}

let quasarRef = null
let systemMedia = null
let systemListener = null
let syncStore = null
let syncChannel = null
let syncAttached = false
const syncMeta = new WeakMap()

function storage () {
  try {
    if (typeof localStorage !== 'undefined') return localStorage
  } catch {
    // Private mode or blocked storage.
    ignoreError()
  }
  return null
}

function normalizeAppearance (parsed) {
  if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_APPEARANCE }
  return {
    themeId: typeof parsed.themeId === 'string' ? parsed.themeId : DEFAULT_THEME_ID,
    followSystem: parsed.followSystem === true,
    profileSkins: ['on', 'profile', 'off'].includes(parsed.profileSkins) ? parsed.profileSkins : 'on',
    skinEffects: ['full', 'calm'].includes(parsed.skinEffects) ? parsed.skinEffects : 'full',
    showSkinStatus: parsed.showSkinStatus !== false,
    showSkinExtras: parsed.showSkinExtras !== false,
    motion: ['system', 'reduced', 'full'].includes(parsed.motion) ? parsed.motion : 'system',
    highContrast: parsed.highContrast === true,
    ignoredSkinAuthors: normalizeIgnoredAuthors(parsed.ignoredSkinAuthors),
    customTheme: normalizeCustomTheme(parsed.customTheme)
  }
}

function snapshotOf (state) {
  const normalized = normalizeAppearance(state)
  return {
    themeId: normalized.themeId,
    followSystem: normalized.followSystem,
    profileSkins: normalized.profileSkins,
    skinEffects: normalized.skinEffects,
    showSkinStatus: normalized.showSkinStatus,
    showSkinExtras: normalized.showSkinExtras,
    motion: normalized.motion,
    highContrast: normalized.highContrast,
    ignoredSkinAuthors: normalized.ignoredSkinAuthors,
    customTheme: normalized.customTheme
  }
}

function appearancesEqual (a, b) {
  return JSON.stringify(a) === JSON.stringify(b)
}

function parseAppearancePayload (raw) {
  if (typeof raw !== 'string' || !raw) return null
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const hasRevision = typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt)
    return {
      state: normalizeAppearance(parsed),
      updatedAt: hasRevision ? parsed.updatedAt : 0,
      writer: typeof parsed.writer === 'string' ? parsed.writer : '',
      hasRevision
    }
  } catch {
    return null
  }
}

function readStoredEnvelope () {
  const store = storage()
  if (!store) return null
  try {
    return parseAppearancePayload(store.getItem(APPEARANCE_STORAGE_KEY))
  } catch {
    return null
  }
}

function persistSnapshot (snapshot, updatedAt) {
  const store = storage()
  if (!store) return
  try {
    store.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({
      ...snapshot,
      updatedAt,
      writer: TAB_ID
    }))
  } catch {
    // Quota or private mode. The in-memory state still works.
    ignoreError()
  }
}

function applySnapshotToState (store, snapshot) {
  const normalized = normalizeAppearance(snapshot)
  store.themeId = normalized.themeId === 'custom' && normalized.customTheme
    ? 'custom'
    : getTheme(normalized.themeId).id
  store.followSystem = normalized.followSystem
  store.profileSkins = normalized.profileSkins
  store.skinEffects = normalized.skinEffects
  store.showSkinStatus = normalized.showSkinStatus
  store.showSkinExtras = normalized.showSkinExtras
  store.motion = normalized.motion
  store.highContrast = normalized.highContrast
  store.ignoredSkinAuthors = normalized.ignoredSkinAuthors
  store.customTheme = normalized.customTheme
}

function syncMetaFor (store) {
  let meta = syncMeta.get(store)
  if (!meta) {
    meta = { revision: 0, writer: '', snapshot: snapshotOf(store) }
    syncMeta.set(store, meta)
  }
  return meta
}

function isNewerRevision (updatedAt, writer, currentUpdatedAt, currentWriter) {
  if (updatedAt !== currentUpdatedAt) return updatedAt > currentUpdatedAt
  if (!writer || writer === currentWriter) return false
  return writer > currentWriter
}

// Three-way merge so a tab that missed a remote event cannot clobber a newer
// remote field, while a field changed locally keeps the local user's edit.
function mergeAppearances (base, local, remote) {
  const merged = {}
  for (const field of SYNC_FIELDS) {
    const localChanged = !appearancesEqual(local[field], base[field])
    const remoteChanged = !appearancesEqual(remote[field], base[field])
    merged[field] = localChanged || !remoteChanged ? local[field] : remote[field]
  }
  return merged
}

function applyRemoteAppearance (store, incomingState, updatedAt, writer, { force = false } = {}) {
  if (!store) return false
  const meta = syncMetaFor(store)
  if (!force && !isNewerRevision(updatedAt, writer, meta.revision, meta.writer)) return false
  const current = snapshotOf(store)
  const merged = mergeAppearances(meta.snapshot, current, incomingState)
  const changed = !appearancesEqual(current, merged)
  if (changed) {
    applySnapshotToState(store, merged)
    store.apply()
  }
  meta.revision = updatedAt
  meta.writer = writer
  meta.snapshot = snapshotOf(store)
  return changed
}

function broadcastAppearance (snapshot, updatedAt) {
  if (!syncChannel) return
  try {
    syncChannel.postMessage({
      type: APPEARANCE_SYNC_TYPE,
      writer: TAB_ID,
      updatedAt,
      state: snapshot
    })
  } catch {
    ignoreError()
  }
}

function handleStorageEvent (event) {
  if (!syncStore) return
  if (event.key !== null && event.key !== APPEARANCE_STORAGE_KEY) return
  const meta = syncMetaFor(syncStore)
  if (event.key === null || event.newValue === null) {
    applyRemoteAppearance(syncStore, { ...DEFAULT_APPEARANCE }, Math.max(Date.now(), meta.revision + 1), '', { force: true })
    return
  }
  const incoming = parseAppearancePayload(event.newValue)
  if (!incoming) return
  if (incoming.writer === TAB_ID) return
  const updatedAt = incoming.hasRevision ? incoming.updatedAt : Math.max(Date.now(), meta.revision + 1)
  applyRemoteAppearance(syncStore, incoming.state, updatedAt, incoming.writer)
}

function handleBroadcastMessage (event) {
  const data = event?.data
  if (!syncStore || !data || data.type !== APPEARANCE_SYNC_TYPE) return
  if (data.writer === TAB_ID) return
  const updatedAt = Number(data.updatedAt)
  if (!Number.isFinite(updatedAt)) return
  applyRemoteAppearance(
    syncStore,
    normalizeAppearance(data.state),
    updatedAt,
    typeof data.writer === 'string' ? data.writer : ''
  )
}

export function startAppearanceSync (store) {
  if (!store) return
  syncStore = store
  syncMetaFor(store)
  if (syncAttached) return
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return
  syncAttached = true
  window.addEventListener('storage', handleStorageEvent)
  if (typeof BroadcastChannel === 'function') {
    try {
      syncChannel = new BroadcastChannel(APPEARANCE_SYNC_CHANNEL)
      syncChannel.onmessage = handleBroadcastMessage
    } catch {
      syncChannel = null
    }
  }
}

function cleanupSystemListener () {
  if (!systemListener) return
  try {
    if (systemMedia && typeof systemMedia.removeEventListener === 'function') {
      systemMedia.removeEventListener('change', systemListener)
    } else if (systemMedia && typeof systemMedia.removeListener === 'function') {
      systemMedia.removeListener(systemListener)
    }
  } catch {
    ignoreError()
  }
  systemMedia = null
  systemListener = null
}

export function cleanupAppearanceSync () {
  if (syncAttached && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
    window.removeEventListener('storage', handleStorageEvent)
  }
  syncAttached = false
  if (syncChannel) {
    try {
      syncChannel.onmessage = null
      syncChannel.close()
    } catch {
      ignoreError()
    }
    syncChannel = null
  }
  syncStore = null
  cleanupSystemListener()
}

function writeBootCache (theme, { highContrast = false } = {}) {
  const store = storage()
  if (!store) return
  try {
    const backdrop = backdropForTheme(theme, { highContrast })
    store.setItem(APPEARANCE_BOOT_KEY, JSON.stringify({
      id: theme.id,
      mode: theme.mode,
      bg: theme.tokens.bg,
      text: theme.tokens.text,
      primary: theme.tokens.primary,
      backdrop: backdrop ? backdrop.id : 'none'
    }))
  } catch {
    // Ignore.
    ignoreError()
  }
}

function setDocumentVar (name, value) {
  if (typeof document === 'undefined') return
  document.documentElement.style.setProperty(name, value)
}

function setMetaThemeColor (color) {
  if (typeof document === 'undefined') return
  let meta = document.querySelector('meta[name="theme-color"]')
  if (!meta) {
    meta = document.createElement('meta')
    meta.setAttribute('name', 'theme-color')
    document.head.appendChild(meta)
  }
  meta.setAttribute('content', color)
}

function systemPrefersDark () {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true
  return window.matchMedia(SYSTEM_DARK_QUERY).matches
}

export function applyThemeToDocument (theme, { highContrast = false, motion = 'system', q = null } = {}) {
  const quasar = q || quasarRef
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const tokens = tokensFor(theme, { highContrast })
  const quasarVars = quasarVarsFor(theme)
  if (highContrast) {
    quasarVars['--q-primary'] = tokens['--c-primary']
    quasarVars['--q-secondary'] = tokens['--c-secondary']
    quasarVars['--q-positive'] = tokens['--c-positive']
    quasarVars['--q-negative'] = tokens['--c-negative']
    quasarVars['--q-warning'] = tokens['--c-warning']
    quasarVars['--q-info'] = tokens['--c-info']
    quasarVars['--q-dark'] = tokens['--c-surface']
    quasarVars['--q-dark-page'] = tokens['--c-bg']
  }
  for (const [name, value] of Object.entries(tokens)) setDocumentVar(name, value)
  for (const [name, value] of Object.entries(quasarVars)) setDocumentVar(name, value)

  const mode = themeModeOf(theme)
  root.dataset.theme = theme.id
  root.dataset.mode = mode
  root.dataset.texture = theme.effects?.texture || 'none'
  root.dataset.backdrop = backdropForTheme(theme, { highContrast })?.id || 'none'
  root.dataset.motion = motion === 'reduced' ? 'reduced' : 'full'
  root.dataset.contrast = highContrast ? 'high' : 'normal'
  root.style.colorScheme = mode

  if (quasar) quasar.dark.set(mode === 'dark')
  setMetaThemeColor(theme.tokens.bg)
  writeBootCache(theme, { highContrast })
}

export const useAppearanceStore = defineStore('appearance', {
  state: () => ({
    ...DEFAULT_APPEARANCE,
    hydrated: false,
    systemDark: systemPrefersDark()
  }),
  getters: {
    effectiveThemeId (state) {
      if (state.followSystem) return state.systemDark ? 'hive-dark' : 'hive-light'
      return state.themeId
    },
    theme (state) {
      if (!state.followSystem && state.themeId === 'custom' && state.customTheme) return state.customTheme
      return getTheme(this.effectiveThemeId)
    },
    customThemeActive (state) {
      return !state.followSystem && state.themeId === 'custom' && Boolean(state.customTheme)
    },
    isDark () {
      return this.theme.mode === 'dark'
    },
    effectiveMotion (state) {
      if (state.motion === 'reduced') return 'reduced'
      if (state.motion === 'full') return 'full'
      if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduced' : 'full'
      }
      return 'full'
    },
    skinsEnabled (state) {
      return state.profileSkins !== 'off'
    },
    skinCalm (state) {
      return state.skinEffects === 'calm' || this.effectiveMotion === 'reduced'
    }
  },
  actions: {
    attachQuasar (q) {
      quasarRef = q || null
    },
    hydrate (q) {
      if (q) this.attachQuasar(q)
      const envelope = readStoredEnvelope()
      Object.assign(this, envelope ? envelope.state : { ...DEFAULT_APPEARANCE })
      this.themeId = this.themeId === 'custom' && this.customTheme ? 'custom' : getTheme(this.themeId).id
      this.systemDark = systemPrefersDark()
      this.hydrated = true
      const meta = syncMetaFor(this)
      meta.revision = envelope ? envelope.updatedAt : 0
      meta.writer = envelope ? envelope.writer : ''
      meta.snapshot = snapshotOf(this)
      this.setupSystemListener()
      this.apply()
      startAppearanceSync(this)
    },
    setupSystemListener () {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
      if (systemListener) return
      systemMedia = window.matchMedia(SYSTEM_DARK_QUERY)
      systemListener = event => {
        this.systemDark = event.matches
        if (this.followSystem) this.apply()
      }
      if (typeof systemMedia.addEventListener === 'function') {
        systemMedia.addEventListener('change', systemListener)
      } else if (typeof systemMedia.addListener === 'function') {
        systemMedia.addListener(systemListener)
      }
    },
    apply (q = null) {
      if (q) this.attachQuasar(q)
      applyThemeToDocument(this.theme, {
        highContrast: this.highContrast,
        motion: this.effectiveMotion,
        q: q || quasarRef
      })
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('hive:theme-change', {
          detail: { theme: this.theme, isDark: this.isDark, motion: this.effectiveMotion }
        }))
      }
    },
    commit () {
      const meta = syncMetaFor(this)
      const remote = readStoredEnvelope()
      if (remote && isNewerRevision(remote.updatedAt, remote.writer, meta.revision, meta.writer)) {
        const merged = mergeAppearances(meta.snapshot, snapshotOf(this), remote.state)
        applySnapshotToState(this, merged)
        meta.revision = remote.updatedAt
        meta.writer = remote.writer
      }
      const snapshot = snapshotOf(this)
      const updatedAt = Math.max(Date.now(), meta.revision + 1, remote ? remote.updatedAt + 1 : 0)
      persistSnapshot(snapshot, updatedAt)
      meta.revision = updatedAt
      meta.writer = TAB_ID
      meta.snapshot = snapshot
      broadcastAppearance(snapshot, updatedAt)
      this.apply()
    },
    setTheme (id) {
      this.themeId = getTheme(id).id
      this.followSystem = false
      this.commit()
    },
    adoptCustomTheme (theme, source = '') {
      const result = validateTheme({
        schema: 'banksia.io/theme@1',
        scope: 'site',
        id: 'custom',
        name: theme?.name || t('appearanceStore.adoptedPaletteName'),
        mood: source
          ? t('appearanceStore.adoptedFrom', { source })
          : t('appearanceStore.adoptedOnDevice'),
        description: theme?.description || '',
        author: 'local',
        remixedFrom: null,
        tags: ['custom', ...(Array.isArray(theme?.tags) ? theme.tags : [])].slice(0, 8),
        mode: theme?.mode === 'light' ? 'light' : 'dark',
        tokens: theme?.tokens,
        type: theme?.type,
        shape: theme?.shape,
        effects: theme?.effects,
        profile: theme?.profile,
        variants: theme?.variants
      })
      if (!result.ok) return { ok: false, errors: result.errors }
      this.customTheme = result.theme
      this.themeId = 'custom'
      this.followSystem = false
      this.commit()
      return { ok: true, theme: result.theme, errors: [] }
    },
    clearCustomTheme () {
      this.customTheme = null
      if (this.themeId === 'custom') this.themeId = DEFAULT_THEME_ID
      this.commit()
    },
    setFollowSystem (value) {
      this.followSystem = Boolean(value)
      this.commit()
    },
    setProfileSkins (value) {
      this.profileSkins = ['on', 'profile', 'off'].includes(value) ? value : 'on'
      this.commit()
    },
    setMotion (value) {
      this.motion = ['system', 'reduced', 'full'].includes(value) ? value : 'system'
      this.commit()
    },
    setSkinEffects (value) {
      this.skinEffects = ['full', 'calm'].includes(value) ? value : 'full'
      this.commit()
    },
    setShowSkinStatus (value) {
      this.showSkinStatus = Boolean(value)
      this.commit()
    },
    setShowSkinExtras (value) {
      this.showSkinExtras = Boolean(value)
      this.commit()
    },
    setHighContrast (value) {
      this.highContrast = Boolean(value)
      this.commit()
    },
    ignoreSkinAuthor (author) {
      const name = normalizeAuthor(author)
      if (!name) return
      if (!this.ignoredSkinAuthors.includes(name)) {
        this.ignoredSkinAuthors = [...this.ignoredSkinAuthors, name]
      }
      this.commit()
    },
    unignoreSkinAuthor (author) {
      const name = normalizeAuthor(author)
      this.ignoredSkinAuthors = this.ignoredSkinAuthors.filter(item => item !== name)
      this.commit()
    },
    reset () {
      Object.assign(this, DEFAULT_APPEARANCE)
      this.commit()
    }
  }
})
