// Admin bearer-token auth shared by the Banksia control-plane workers.
//
// Each worker disables its admin routes when the token is unset, so isAdmin()
// returning false for an empty token is part of the contract. The comparison is
// constant-time to avoid leaking the configured token through timing.

import { timingSafeEqual } from 'node:crypto'

export function safeEqual (actual, expected) {
  const a = Buffer.from(String(actual || ''))
  const b = Buffer.from(String(expected || ''))
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

export function bearerToken (req) {
  const header = String(req.headers.authorization || '')
  const match = header.match(/^Bearer[ \t]+(\S+)$/i)
  return match ? match[1] : ''
}

export function isAdmin (req, token) {
  if (!token) return false
  return safeEqual(bearerToken(req), token)
}
