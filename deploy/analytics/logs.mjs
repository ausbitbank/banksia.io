// Append-only log reader with a byte cursor.
//
// nginx rotates access logs; a cursor records the inode and byte offset. A new
// inode restarts at byte 0 for the new file. The first run starts at EOF unless
// an explicit backfill is requested, so a deploy never ingests months of history
// in one tick.

import { open, stat } from 'node:fs/promises'

const DEFAULT_MAX_BYTES = 2 * 1024 * 1024

/**
 * Read complete newline-terminated lines after `cursor`.
 *
 * The returned offset always points just after the last complete line, so a
 * partially written line is retried on the next tick.
 *
 * @returns {{ inode: number, offset: number, lines: string[], error?: string }}
 */
export async function readNewLines (file, cursor, {
  maxBytes = DEFAULT_MAX_BYTES,
  backfill = false
} = {}) {
  let info
  try {
    info = await stat(file)
  } catch (error) {
    return { inode: 0, offset: 0, lines: [], error: error && error.message ? error.message : 'stat-failed' }
  }
  if (!info.isFile()) return { inode: 0, offset: 0, lines: [], error: 'not-a-file' }

  const inode = Number(info.ino) || 0
  const hasCursor = cursor && Number(cursor.inode) > 0
  let offset
  if (hasCursor && Number(cursor.inode) !== inode) {
    // The file rotated: read the new file from the beginning.
    offset = 0
  } else if (hasCursor) {
    offset = Math.min(Math.max(0, Number(cursor.offset) || 0), info.size)
  } else {
    offset = backfill ? 0 : info.size
  }
  if (offset >= info.size) return { inode, offset, lines: [] }

  const length = Math.min(info.size - offset, Math.max(1, Number(maxBytes) || DEFAULT_MAX_BYTES))
  const handle = await open(file, 'r')
  try {
    const buffer = Buffer.alloc(length)
    const { bytesRead } = await handle.read(buffer, 0, length, offset)
    if (bytesRead <= 0) return { inode, offset, lines: [] }
    const lastNewline = buffer.lastIndexOf(10, bytesRead - 1)
    if (lastNewline < 0) return { inode, offset, lines: [] }
    const complete = buffer.subarray(0, lastNewline + 1).toString('utf8')
    const lines = complete.split('\n').filter(line => line.trim())
    return { inode, offset: offset + lastNewline + 1, lines }
  } catch (error) {
    return { inode, offset, lines: [], error: error && error.message ? error.message : 'read-failed' }
  } finally {
    await handle.close()
  }
}
