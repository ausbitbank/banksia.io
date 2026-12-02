<template>
  <q-dialog v-model="open" aria-labelledby="shortcut-dialog-title">
    <q-card class="shortcuts-card">
      <q-card-section class="shortcuts-card__head">
        <div>
          <div class="home-eyebrow">Keyboard</div>
          <h2 id="shortcut-dialog-title" class="home-panel__title">Keyboard shortcuts</h2>
        </div>
        <q-btn flat round dense icon="close" aria-label="Close keyboard shortcuts" title="Close" @click="open = false" />
      </q-card-section>
      <q-separator />
      <div class="shortcuts-grid">
        <div v-for="shortcut in shortcuts" :key="shortcut.keys + shortcut.label" class="shortcut-row">
          <kbd class="shortcut-keys">{{ shortcut.keys }}</kbd>
          <span>{{ shortcut.label }}</span>
        </div>
      </div>
      <q-card-section class="home-panel__footer">
        <span>Shortcuts are ignored while typing in a field.</span>
        <span>Press ? to reopen this list</span>
      </q-card-section>
    </q-card>
  </q-dialog>

  <transition name="shortcut-hint">
    <div v-if="pendingG" class="shortcut-hint" aria-hidden="true">
      <span class="shortcut-hint__lead"><kbd>g</kbd> then…</span>
      <span v-for="target in goTargets" :key="target.key" class="shortcut-hint__item">
        <kbd>{{ target.key }}</kbd> {{ target.label }}
      </span>
    </div>
  </transition>
</template>

<script>
import {
  GO_TARGETS,
  focusAdjacentPost,
  hasOpenDialog,
  isEditableTarget
} from 'src/config/keyboard'

const BASE_SHORTCUTS = [
  { keys: 'Ctrl / ⌘ K', label: 'Open search and jump' },
  { keys: '/', label: 'Open search and jump' },
  { keys: 'f', label: 'Open the full search page' },
  { keys: 'j / k', label: 'Focus the next / previous post in a feed' },
  { keys: 'Ctrl / ⌘ S', label: 'Save the current draft' },
  { keys: 'Ctrl / ⌘ ↵', label: 'Queue a post for signing' },
  { keys: 'Ctrl / ⌘ B', label: 'Bold (in the composer)' },
  { keys: 'Ctrl / ⌘ I', label: 'Italic (in the composer)' },
  { keys: 'Ctrl / ⌘ K', label: 'Insert a link (in the composer)' }
]

export default {
  name: 'KeyboardShortcuts',
  data () {
    return {
      open: false,
      pendingG: false,
      goHintTimer: null
    }
  },
  computed: {
    goTargets () {
      return Object.entries(GO_TARGETS).map(([key, target]) => ({ key, ...target }))
    },
    shortcuts () {
      return [
        ...BASE_SHORTCUTS,
        ...this.goTargets.map(target => ({
          keys: 'g then ' + target.key,
          label: 'Go to ' + target.label
        })),
        { keys: '?', label: 'Show this shortcut list' }
      ]
    }
  },
  mounted () {
    window.addEventListener('keydown', this.onKeydown)
    window.addEventListener('hive:open-shortcuts', this.openShortcuts)
  },
  beforeUnmount () {
    window.removeEventListener('keydown', this.onKeydown)
    window.removeEventListener('hive:open-shortcuts', this.openShortcuts)
    if (this.goHintTimer) clearTimeout(this.goHintTimer)
  },
  methods: {
    openShortcuts () {
      this.open = true
    },
    onKeydown (event) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      if (isEditableTarget(event.target)) return
      // Leave keys to the dialog that is on top. The command palette and the
      // shortcut list handle their own navigation and Escape.
      if (hasOpenDialog()) return

      if (event.key === '?') {
        event.preventDefault()
        this.open = true
        return
      }
      if (event.key === '/') {
        event.preventDefault()
        this.openPalette()
        return
      }
      if (event.key === 'f') {
        event.preventDefault()
        this.openSearch()
        return
      }
      if (event.key === 'j' || event.key === 'k') {
        const direction = event.key === 'j' ? 1 : -1
        if (focusAdjacentPost(direction)) event.preventDefault()
        return
      }

      const key = event.key.toLowerCase()
      if (key === 'g') {
        this.showGoHint()
        return
      }

      if (this.pendingG) {
        this.clearGoHint()
        if (GO_TARGETS[key]) {
          event.preventDefault()
          this.$router.push(GO_TARGETS[key].path).catch(() => {})
        }
      }
    },
    showGoHint () {
      this.pendingG = true
      if (this.goHintTimer) clearTimeout(this.goHintTimer)
      this.goHintTimer = setTimeout(() => {
        this.pendingG = false
      }, 1600)
    },
    clearGoHint () {
      this.pendingG = false
      if (this.goHintTimer) clearTimeout(this.goHintTimer)
      this.goHintTimer = null
    },
    openPalette () {
      window.dispatchEvent(new CustomEvent('hive:open-command-palette'))
    },
    openSearch () {
      this.$router.push('/search').catch(() => {})
    }
  }
}
</script>

<style scoped>
.shortcuts-card {
  width: 540px;
  max-width: 94vw;
  overflow: hidden;
  background: var(--c-surface-1);
}

.shortcuts-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  padding: 0.8rem 1rem 0.7rem;
  border-bottom: 1px solid var(--border-subtle);
}

.shortcuts-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  gap: 0.4rem 1rem;
  padding: 0.8rem 1rem;
}

.shortcut-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.shortcut-keys {
  flex: none;
  min-width: 76px;
  padding: 0.12rem 0.35rem;
  border: 1px solid var(--border-subtle);
  border-radius: 4px;
  background: color-mix(in srgb, var(--c-text) 5%, transparent);
  color: var(--c-text);
  font-family: monospace;
  font-size: var(--fs-2xs);
  text-align: center;
}

.shortcut-hint {
  position: fixed;
  left: 50%;
  bottom: max(18px, env(safe-area-inset-bottom));
  z-index: 9000;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.35rem 0.7rem;
  width: min(680px, calc(100vw - 24px));
  padding: 0.55rem 0.8rem;
  transform: translateX(-50%);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
  box-shadow: var(--shadow-card);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  pointer-events: none;
}

.shortcut-hint__lead {
  color: var(--c-text);
  font-weight: 600;
}

.shortcut-hint__item {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
  white-space: nowrap;
}

.shortcut-hint kbd {
  padding: 0.02rem 0.3rem;
  border: 1px solid var(--border-subtle);
  border-radius: 4px;
  background: color-mix(in srgb, var(--c-text) 5%, transparent);
  color: var(--c-text);
  font-family: monospace;
}

.shortcut-hint-enter-active,
.shortcut-hint-leave-active {
  transition: opacity 0.14s ease, transform 0.14s ease;
}

.shortcut-hint-enter-from,
.shortcut-hint-leave-to {
  opacity: 0;
  transform: translate(-50%, 6px);
}

@media (prefers-reduced-motion: reduce) {
  .shortcut-hint-enter-active,
  .shortcut-hint-leave-active {
    transition: none;
  }
}
</style>
