// Quasar CLI (Vite) configuration
// https://v2.quasar.dev/quasar-cli-vite/quasar-config-file
import { defineConfig } from '#q-app'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { gitShortSha } from './scripts/build-commit.mjs'

const root = dirname(fileURLToPath(import.meta.url))
const src = (...parts) => resolve(root, 'src', ...parts)

// Emit a small source-to-chunk map so scripts/prerender.mjs can warm the
// layout and page chunks of each static route without preloading every lazy
// chunk in the application.
function routeChunkManifest () {
  return {
    name: 'banksia-route-chunk-manifest',
    apply: 'build',
    generateBundle (_outputOptions, bundle) {
      const map = {}
      for (const [fileName, chunk] of Object.entries(bundle)) {
        if (chunk.type !== 'chunk') continue
        const moduleIds = chunk.moduleIds || Object.keys(chunk.modules || {})
        for (const id of moduleIds) {
          const normalized = String(id).replaceAll('\\', '/')
          const index = normalized.lastIndexOf('/src/')
          if (index < 0) continue
          const key = normalized.slice(index + 5)
          if (key.includes('?')) continue
          if (key === 'layouts/MainLayout.vue' || key.startsWith('pages/')) {
            map[key] = {
              file: '/' + fileName.replace(/^\/+/, ''),
              imports: (chunk.imports || []).map(file => '/' + file.replace(/^\/+/, ''))
            }
          }
        }
      }
      this.emitFile({
        type: 'asset',
        fileName: 'asset-manifest.json',
        source: JSON.stringify(map)
      })
    }
  }
}

export default defineConfig(() => ({
  // Prefetch the current route's chunks first so layout/page downloads start
  // before the async i18n and store boot steps.
  boot: ['prefetch', 'i18n', 'theme', 'hivejs', 'hiveStore', 'imageProxy', 'smartlock', 'pwa', 'shareLaunch', 'ttsCleanup', 'chunkRecovery', 'safetyFloor', 'routeFocus', 'recipes'],

  // The Material Icons font is self-hosted and subset to the icons the app
  // uses; see scripts/subset-icons.mjs and src/css/material-icons.scss.
  // Animate.css is vendored too, so @quasar/extras is not a dependency.
  css: ['material-icons.scss', 'animations.css', 'app.scss', 'tokens.scss'],

  build: {
    vueRouterMode: 'history',
    // Source maps are only generated for explicit bundle analysis builds.
    sourcemap: process.env.PERF_SOURCE_MAP === '1',
    // Bake the commit into the bundle so the footer and About page can compare
    // the running code with /version.json without guessing from asset hashes.
    define: {
      __HIVE_BUILD_COMMIT__: JSON.stringify(gitShortSha())
    },
    // Quasar exposes QCLI_* to the client by default. The app documents VITE_*
    // build-time values (Giphy, swap partners), so expose both. Only public
    // values that may ship in the bundle belong here.
    env: {
      clientPrefix: ['VITE_', 'QCLI_']
    },
    // The app is written with the Vue Options API; Quasar disables it by default in v3.
    vueOptionsAPI: true,
    target: {
      browser: 'baseline-widely-available'
    },
    alias: {
      src: src(),
      assets: src('assets'),
      boot: src('boot'),
      components: src('components'),
      layouts: src('layouts'),
      pages: src('pages'),
      stores: src('stores'),
      // The app only needs these three Node built-ins. Explicit aliases keep
      // the build off vite-plugin-node-polyfills and its crypto-browserify tree.
      buffer: 'buffer/',
      crypto: src('shims/crypto.js'),
      querystring: src('shims/querystring.js'),
      'remarkable/linkify': src('utils/remarkableLinkify.js')
    },
    extendViteConf () {
      // The browser target already supports modulepreload; the injected
      // polyfill is dead weight in the initial shell. Merging tiny shared
      // chunks also trims the request count on first load.
      return {
        build: { modulePreload: { polyfill: false } },
        plugins: [routeChunkManifest()]
      }
    }
  },

  devServer: {
    port: 8080,
    open: true
  },

  framework: {
    iconSet: 'material-icons',
    lang: 'en-US',
    plugins: ['LocalStorage', 'SessionStorage', 'Meta', 'Notify', 'Dialog'],
    config: {
      dark: true,
      // i18n boot owns <html lang> and <html dir>; keep Quasar's Lang plugin
      // from overwriting them with its own pack tags.
      lang: { noHtmlAttrs: true }
    }
  }
}))
