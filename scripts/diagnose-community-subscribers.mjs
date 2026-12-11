#!/usr/bin/env node
// Record how each configured Hive node answers bridge.list_subscribers for one
// community. The app previously sent `last: ''`; Hivemind asserts instead of
// treating an empty string as the first page, so both shapes are recorded to
// separate a node outage from a request-shape failure.
//
// Usage: node scripts/diagnose-community-subscribers.mjs [community]

import { HIVE_API_NODES } from '../src/services/hive/hiveNodes.js'

const community = process.argv[2] || 'hive-13323'
const shapes = [
  { label: 'empty-last', params: { community, last: '', limit: 100 } },
  { label: 'omitted-last', params: { community, limit: 100 } }
]

async function probe (node, shape) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  const started = Date.now()
  try {
    const response = await fetch(node, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'bridge.list_subscribers',
        params: shape.params
      }),
      signal: controller.signal
    })
    const body = await response.text()
    return { node, shape: shape.label, status: response.status, ms: Date.now() - started, body }
  } catch (error) {
    return {
      node,
      shape: shape.label,
      ms: Date.now() - started,
      error: error?.name === 'AbortError' ? 'timeout' : String(error?.message || error)
    }
  } finally {
    clearTimeout(timer)
  }
}

for (const node of HIVE_API_NODES) {
  for (const shape of shapes) {
    console.log(JSON.stringify(await probe(node, shape)))
  }
}
