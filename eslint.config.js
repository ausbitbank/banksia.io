import js from '@eslint/js'
import pluginVue from 'eslint-plugin-vue'
import globals from 'globals'

export default [
  {
    ignores: [
      'dist/**',
      '.quasar/**',
      'node_modules/**',
      'public/**',
      'src/statics/**',
      'coverage/**',
      'test-results/**',
      'playwright-report/**',
      'blob-report/**',
      '.devlog/**',
      '.tools/**',
      '.rp1/**'
    ]
  },
  js.configs.recommended,
  ...pluginVue.configs['flat/essential'],
  {
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.node,
        ga: 'readonly',
        __statics: 'readonly',
        __HIVE_BUILD_COMMIT__: 'readonly'
      }
    },
    rules: {
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-console': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-eval': 'error',
      'no-new-func': 'error',
      'vue/multi-word-component-names': 'off',
      // Raw HTML must go through the reviewed sanitizer boundary. The four
      // known-safe components are exempted below.
      'vue/no-v-html': 'error',
      'vue/attributes-order': 'off',
      'vue/require-default-prop': 'off',
      'vue/no-unused-components': 'warn',
      'vue/no-unused-vars': 'warn',
      'vue/prop-name-casing': 'off'
    }
  },
  {
    // These components render HTML that is already sanitized by
    // `sanitizeRichHtml`, the post renderer's DOMPurify pass, or
    // `simpleMarkdownToHtml` (which escapes before adding markup). Do not add
    // new files here without a matching sanitizer review.
    files: [
      'src/components/Render.vue',
      'src/components/CommunityHeader.vue',
      'src/pages/blog/BlogHome.vue',
      'src/components/offline/OfflineReader.vue'
    ],
    rules: {
      'vue/no-v-html': 'off'
    }
  }
]
