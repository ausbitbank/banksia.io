import { describe, expect, it, vi } from 'vitest'
import { backgroundProbeReason, scheduleBackgroundProbe } from '../../src/services/backgroundProbe'

function fakeDoc (visibilityState = 'visible') {
  const listeners = new Map()
  return {
    visibilityState,
    addEventListener: vi.fn((name, handler) => listeners.set(name, handler)),
    removeEventListener: vi.fn((name) => listeners.delete(name)),
    emit (name) {
      listeners.get(name)?.()
    },
    get listenerCount () {
      return listeners.size
    }
  }
}

function fakeWin ({ connection = null, idle = true } = {}) {
  return {
    navigator: { connection },
    requestIdleCallback: idle ? vi.fn(fn => fn()) : undefined,
    setTimeout: vi.fn(fn => fn())
  }
}

describe('backgroundProbeReason', () => {
  it('allows probing on a normal visible connection', () => {
    expect(backgroundProbeReason({ connection: { effectiveType: '4g' } }, fakeDoc())).toBe('')
  })

  it('waits while the tab is hidden', () => {
    expect(backgroundProbeReason({}, fakeDoc('hidden'))).toBe('hidden')
  })

  it('skips metered connections', () => {
    expect(backgroundProbeReason({ connection: { saveData: true } }, fakeDoc())).toBe('save-data')
  })

  it('skips 2G-class connections', () => {
    expect(backgroundProbeReason({ connection: { effectiveType: '2g' } }, fakeDoc())).toBe('slow')
    expect(backgroundProbeReason({ connection: { effectiveType: 'slow-2g' } }, fakeDoc())).toBe('slow')
  })
})

describe('scheduleBackgroundProbe', () => {
  it('runs on the next idle slot when allowed', () => {
    const probe = vi.fn()
    const win = fakeWin()
    scheduleBackgroundProbe(probe, { win, doc: fakeDoc() })
    expect(probe).toHaveBeenCalledTimes(1)
  })

  it('waits for visibility before probing a hidden tab', () => {
    const probe = vi.fn()
    const doc = fakeDoc('hidden')
    scheduleBackgroundProbe(probe, { win: fakeWin(), doc })
    expect(probe).not.toHaveBeenCalled()

    doc.visibilityState = 'visible'
    doc.emit('visibilitychange')
    expect(probe).toHaveBeenCalledTimes(1)
  })

  it('does not probe a Save-Data connection and can be cancelled', () => {
    const probe = vi.fn()
    const doc = fakeDoc()
    const cancel = scheduleBackgroundProbe(probe, {
      win: fakeWin({ connection: { saveData: true } }),
      doc
    })
    cancel()
    doc.emit('visibilitychange')
    expect(probe).not.toHaveBeenCalled()
  })
})
