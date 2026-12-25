import { defineBoot } from '#q-app'
import { hive, selectHiveNode, setHiveNode } from 'src/services/hive/hive'
import { DEFAULT_HIVE_NODE, HIVE_ENGINE_NODES, MAGI_NODES } from 'src/services/hive/hiveNodes'
import { pickFastestHiveEngineNode, setHiveEngineNode } from 'src/services/hive/hiveEngine'
import { probeMagiNode, setMagiEndpoint } from 'src/services/magi'
import { pickFastestHealthy } from 'src/services/network'
import { loadNodePrefs } from 'src/services/nodeHistory'
import { scheduleBackgroundProbe } from 'src/services/backgroundProbe'
import { useHiveStore } from 'src/stores/hive'

export default defineBoot(({ app }) => {
  const store = useHiveStore()
  const configuredNode = store.user?.settings?.apiNode || DEFAULT_HIVE_NODE

  // Mount against the configured node immediately. Node probing is a network
  // operation and must never block first paint; improve the node later if a
  // healthy fallback is faster.
  setHiveNode(configuredNode)
  app.config.globalProperties.$hive = hive

  // A relative node is a same-origin fixture (the local demo). Probing the
  // public roster would leak traffic and compete with the fixture.
  if (configuredNode.startsWith('/')) return

  const fastestOf = async (urls, probe) => {
    const results = await Promise.all([...new Set(urls.filter(Boolean))].map(url => probe(url)))
    return pickFastestHealthy(results)
  }

  const selectLayer2 = async () => {
    const prefs = loadNodePrefs()
    // Hive-Engine's transport honours autoFailover per request, and Magi
    // already falls back per request. Boot only picks a faster node when the
    // user opted into autoSelectFastest, and never persists that choice.
    if (!prefs.autoSelectFastest) return
    const settings = store.user?.settings || {}
    const heConfigured = settings.heApiNode || HIVE_ENGINE_NODES[0]
    const magiConfigured = settings.magiApiNode || MAGI_NODES[0]

    const [heFastestUrl, magiFastest] = await Promise.all([
      pickFastestHiveEngineNode([heConfigured, ...HIVE_ENGINE_NODES]),
      fastestOf([magiConfigured, ...MAGI_NODES], probeMagiNode)
    ])

    if (heFastestUrl && heFastestUrl !== heConfigured) setHiveEngineNode(heFastestUrl)
    if (magiFastest?.url && magiFastest.url !== magiConfigured) setMagiEndpoint(magiFastest.url)
  }

  const probeAndSwitch = () => {
    selectHiveNode(configuredNode)
      .then(node => {
        if (node && node !== configuredNode) setHiveNode(node)
      })
      .catch(() => {})
      .finally(() => {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return
        selectLayer2().catch(() => {})
      })
  }
  if (typeof window === 'undefined') return
  // Wait for an idle slot, wait out a hidden tab, and skip the optimisation
  // entirely on Save-Data or a 2G-class connection.
  scheduleBackgroundProbe(probeAndSwitch, { timeout: 4000 })
})

export { hive }
