import { describe, expect, it } from 'vitest'
import { clearLcpShell } from '../../src/utils/lcpShell'

describe('pre-hydration LCP shell cleanup', () => {
  it('removes the shell image and copy without touching the app root', () => {
    document.body.innerHTML =
      '<p id="lcp-copy">Banksia</p>' +
      '<div id="q-app"><div class="q-page">App</div></div>' +
      '<img id="lcp-shell" src="/shell.jpg">'

    clearLcpShell(document)

    expect(document.getElementById('lcp-shell')).toBeNull()
    expect(document.getElementById('lcp-copy')).toBeNull()
    expect(document.getElementById('q-app')).not.toBeNull()
    expect(document.querySelector('#q-app .q-page')).not.toBeNull()
  })

  it('is a no-op without a document', () => {
    expect(() => clearLcpShell(null)).not.toThrow()
  })
})
