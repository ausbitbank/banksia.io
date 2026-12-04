import { describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { GrammarController } from '../../src/services/grammar/controller'

class FakeWorker {
  constructor () {
    this.listeners = {}
    this.messages = []
    this.terminated = false
  }

  addEventListener (type, handler) {
    this.listeners[type] = handler
  }

  postMessage (message) {
    this.messages.push(message)
    if (message.type === 'init') queueMicrotask(() => this.emit({ type: 'ready' }))
  }

  emit (data) {
    this.listeners.message?.({ data })
  }

  terminate () {
    this.terminated = true
  }
}

function makeController () {
  const worker = new FakeWorker()
  const controller = new GrammarController({ workerFactory: () => worker })
  return { controller, worker }
}

describe('grammar controller', () => {
  it('does not create a worker until grammar checking is requested', () => {
    const workerFactory = vi.fn(() => new FakeWorker())
    const controller = new GrammarController({ workerFactory })
    expect(workerFactory).not.toHaveBeenCalled()
    controller.dispose()
  })

  it('initialises once and resolves lint results by request id', async () => {
    const { controller, worker } = makeController()
    const promise = controller.check('This is an test.')
    await flushPromises()
    const request = worker.messages.find(message => message.type === 'lint')
    expect(request).toMatchObject({ type: 'lint', text: 'This is an test.' })

    worker.emit({
      type: 'lints',
      id: request.id,
      lints: [{ message: 'Incorrect article', start: 8, end: 10, suggestions: [] }]
    })

    await expect(promise).resolves.toEqual([
      { message: 'Incorrect article', start: 8, end: 10, suggestions: [] }
    ])
    expect(worker.messages.filter(message => message.type === 'init')).toHaveLength(1)
    controller.dispose()
  })

  it('rejects a check when the worker reports an error', async () => {
    const { controller, worker } = makeController()
    const promise = controller.check('text')
    await flushPromises()
    const request = worker.messages.find(message => message.type === 'lint')
    worker.emit({ type: 'error', id: request.id, message: 'WASM failed' })

    await expect(promise).rejects.toThrow('WASM failed')
    controller.dispose()
  })

  it('rejects setup when the worker fails to start', async () => {
    const { controller, worker } = makeController()
    const promise = controller.ensure()
    worker.listeners.error?.({ message: 'worker crashed' })

    await expect(promise).rejects.toThrow('worker crashed')
    controller.dispose()
  })

  it('asks the worker to dispose when the feature is turned off', async () => {
    const { controller, worker } = makeController()
    await controller.ensure()
    controller.dispose()
    expect(worker.messages).toContainEqual({ type: 'dispose' })
  })
})
