// Shared keyboard and pointer helpers for the accessible chart alternatives.
// Charts keep their visual plots and expose the same selected point to a
// focusable surface, a live readout and a data table.

function pointCount (count) {
  return Math.max(0, Number.isFinite(Number(count)) ? Math.floor(Number(count)) : 0)
}

export function isChartNavigationKey (key) {
  return key === 'ArrowRight' ||
    key === 'ArrowLeft' ||
    key === 'ArrowUp' ||
    key === 'ArrowDown' ||
    key === 'Home' ||
    key === 'End'
}

/**
 * Return the next point index for a keyboard event, or -1 when the key does
 * not navigate points. With no current selection ArrowRight/ArrowDown start
 * at the first point and ArrowLeft/ArrowUp start at the last point.
 */
export function stepPointIndex (index, count, key, { wrap = true } = {}) {
  const total = pointCount(count)
  if (!total) return -1
  const current = Number.isInteger(index) && index >= 0 && index < total ? index : -1
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      if (current < 0) return 0
      if (current + 1 < total) return current + 1
      return wrap ? 0 : total - 1
    case 'ArrowLeft':
    case 'ArrowUp':
      if (current < 0) return total - 1
      if (current > 0) return current - 1
      return wrap ? total - 1 : 0
    case 'Home':
      return 0
    case 'End':
      return total - 1
    default:
      return -1
  }
}

/** Index of the value closest to `target`, or -1 for an empty list. */
export function nearestIndexByValue (values, target) {
  if (!Array.isArray(values) || !values.length) return -1
  const wanted = Number(target)
  if (!Number.isFinite(wanted)) return -1
  let best = -1
  let distance = Infinity
  for (let index = 0; index < values.length; index += 1) {
    const value = Number(values[index])
    if (!Number.isFinite(value)) continue
    const next = Math.abs(value - wanted)
    if (next < distance) {
      best = index
      distance = next
    }
  }
  return best
}

/** Index of the point nearest a pointer x coordinate inside a bounding rect. */
export function nearestIndexFromClientX (clientX, rect, values) {
  const points = Array.isArray(values) ? values : []
  if (!points.length || !rect || !(Number(rect.width) > 0)) return -1
  const left = Number(rect.left) || 0
  const width = Number(rect.width) || 0
  if (!(width > 0)) return -1
  const x = Number(clientX)
  if (!Number.isFinite(x)) return -1
  const scaled = ((x - left) / width) * Number(rect.viewWidth || 1)
  return nearestIndexByValue(points, scaled)
}

export function pointPositionLabel (index, count) {
  const total = pointCount(count)
  if (index < 0 || !total) return ''
  return `Point ${index + 1} of ${total}`
}
