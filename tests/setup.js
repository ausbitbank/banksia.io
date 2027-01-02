// Vitest runs with `pool: 'vmThreads'` so one jsdom environment is reused per
// worker. The vm sandbox does not always expose Node's WebCrypto, which the
// hive-tx signing helpers rely on.
import { webcrypto } from 'node:crypto'
import { CompressionStream, DecompressionStream, ReadableStream } from 'node:stream/web'
import { config } from '@vue/test-utils'
import { formatDate, formatNumber, formatRelativeTime, t } from '../src/i18n/index.js'

if (typeof globalThis.ReadableStream === 'undefined') {
  globalThis.ReadableStream = ReadableStream
}
if (typeof globalThis.CompressionStream === 'undefined') {
  globalThis.CompressionStream = CompressionStream
}
if (typeof globalThis.DecompressionStream === 'undefined') {
  globalThis.DecompressionStream = DecompressionStream
}

if (typeof globalThis.crypto === 'undefined') {
  globalThis.crypto = webcrypto
} else if (!globalThis.crypto.subtle) {
  Object.defineProperty(globalThis.crypto, 'subtle', {
    value: webcrypto.subtle,
    configurable: true
  })
}

// Components read `$t` and locale-aware format helpers from the app's global
// properties. Unit tests mount them without running the boot file, so register
// the same helpers as defaults; individual specs can still override them.
config.global.mocks = {
  ...config.global.mocks,
  $t: t,
  $formatNumber: formatNumber,
  $formatDate: formatDate,
  $formatRelativeTime: formatRelativeTime
}
