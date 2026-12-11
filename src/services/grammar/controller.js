// Main-thread client for the Harper grammar worker. The worker and its WASM
// binary are created only after the writer enables grammar checking.

import { bestEffort, ignoreError } from 'src/utils/bestEffort'

let nextId = 1

function defaultWorkerFactory () {
  return new Worker(new URL('./harper.worker.js', import.meta.url), { type: 'module' })
}

export class GrammarController {
  constructor ({ workerFactory = defaultWorkerFactory } = {}) {
    this.workerFactory = workerFactory
    this._worker = null
    this._ready = false
    this._readyPromise = null
    this._readyResolve = null
    this._readyReject = null
    this._pending = new Map()
  }

  _settleReady (error = null) {
    if (error) this._readyReject?.(error)
    else this._readyResolve?.()
    this._readyResolve = null
    this._readyReject = null
    this._readyPromise = null
  }

  _handleMessage (event) {
    const message = event.data || {}
    if (message.type === 'ready') {
      this._ready = true
      this._settleReady()
      return
    }
    if (message.type === 'status') return
    if (message.type === 'error') {
      const error = new Error(message.message || 'Grammar check failed.')
      if (!this._ready) {
        this._settleReady(error)
        return
      }
      const entry = this._pending.get(message.id)
      if (entry) {
        clearTimeout(entry.timer)
        this._pending.delete(message.id)
        entry.reject(error)
      }
      return
    }
    const entry = this._pending.get(message.id)
    if (!entry) return
    clearTimeout(entry.timer)
    this._pending.delete(message.id)
    if (message.type === 'lints') entry.resolve(message.lints || [])
  }

  _handleError (event) {
    const error = new Error(event.message || 'The grammar worker failed to start.')
    this._ready = false
    this._settleReady(error)
    for (const entry of this._pending.values()) {
      clearTimeout(entry.timer)
      entry.reject(error)
    }
    this._pending.clear()
    this._worker = null
  }

  _ensureWorker () {
    if (this._worker) return this._worker
    const worker = this.workerFactory()
    worker.addEventListener('message', event => this._handleMessage(event))
    worker.addEventListener('error', event => this._handleError(event))
    this._worker = worker
    return worker
  }

  async ensure () {
    if (this._ready) return
    if (this._readyPromise) return this._readyPromise
    this._readyPromise = new Promise((resolve, reject) => {
      this._readyResolve = resolve
      this._readyReject = reject
    })
    const worker = this._ensureWorker()
    worker.postMessage({ type: 'init' })

    let timer
    const timeout = new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('The grammar model took too long to load.')), 60_000)
    })
    try {
      await Promise.race([this._readyPromise, timeout])
    } catch (error) {
      this._ready = false
      this._settleReady(error)
      throw error
    } finally {
      clearTimeout(timer)
    }
  }

  async check (text, { timeoutMs = 20_000 } = {}) {
    await this.ensure()
    if (!this._worker) throw new Error('The grammar worker is not available.')
    const id = nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this._pending.delete(id)
        reject(new Error('Grammar check took too long.'))
      }, timeoutMs)
      this._pending.set(id, { resolve, reject, timer })
      this._worker.postMessage({ type: 'lint', id, text: String(text || '') })
    })
  }

  dispose () {
    const worker = this._worker
    this._worker = null
    this._ready = false
    this._readyPromise = null
    this._readyResolve = null
    this._readyReject = null
    for (const entry of this._pending.values()) {
      clearTimeout(entry.timer)
      entry.reject(new Error('The grammar worker was disposed.'))
    }
    this._pending.clear()
    if (!worker) return
    try { worker.postMessage({ type: 'dispose' }) } catch { ignoreError() }
    setTimeout(() => {
      bestEffort(() => worker.terminate())
    }, 50)
  }
}

export const grammarController = new GrammarController()
