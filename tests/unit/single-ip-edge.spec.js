import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(import.meta.dirname, '../..')
const read = path => readFileSync(resolve(ROOT, path), 'utf8')

const HAPROXY = read('deploy/custom-domains/haproxy.cfg')
// CI has no operator inventory, so the tracked example is the testable contract.
const KNOWN = read('deploy/custom-domains/known-hosts.example.txt')
const CADDY = read('deploy/custom-domains/Caddyfile')
const CADDY_DIRECT = read('deploy/custom-domains/Caddyfile.direct')
const NGINX = read('deploy/nginx/banksia.io.conf')
const FILES = read('deploy/nginx/files.banksia.io.conf')
const DEFAULT_80 = read('deploy/nginx/default-custom-domain-80.conf')

describe('single-public-IP edge', () => {
  it('splits public TLS by SNI and keeps empty SNI on nginx', () => {
    expect(HAPROXY).toContain('bind __PUBLIC_IP__:443')
    expect(HAPROXY).toContain('acl has_sni req_ssl_sni -m found')
    expect(HAPROXY).toContain('use_backend caddy_https if has_sni !known_sni !banksia_sni')
    expect(HAPROXY).toContain('default_backend nginx_https')
    expect(HAPROXY).toContain('server nginx 127.0.0.1:443 send-proxy-v2')
    expect(HAPROXY).toContain('server caddy 127.0.0.1:8444 send-proxy-v2')
  })

  it('restores the customer IP through Caddy instead of collapsing to loopback', () => {
    expect(CADDY).toContain('proxy_protocol {')
    expect(CADDY).toContain('allow 127.0.0.1/32')
    expect(CADDY).toContain('tls')
    // The dedicated-IP profile owns the socket directly, so it must not expect
    // a PROXY header from a proxy that is not there.
    expect(CADDY_DIRECT).not.toContain('proxy_protocol')
  })

  it('keeps all existing hosts and the domains target on nginx', () => {
    for (const host of [
      'banksia.io',
      'www.banksia.io',
      'domains.banksia.io',
      'hive.ausbit.dev',
      'ausbit.dev',
      'api.ausbit.dev',
      'arty.ausbit.dev',
      'files.ausbit.dev',
      'pc.ausbit.dev',
      'relay.ausbit.dev',
      'relay.banksia.io',
      'files.banksia.io'
    ]) {
      expect(KNOWN.split('\n')).toContain(host)
    }
  })

  it('binds Caddy only to loopback and never to 443', () => {
    expect(CADDY).toContain('https_port 8444')
    expect(CADDY).toContain('bind 127.0.0.1')
    expect(CADDY).toContain('ask http://127.0.0.1:8785/ask')
    expect(CADDY).not.toContain('bind {$CUSTOM_DOMAIN_EDGE_IP}')
    expect(CADDY_DIRECT).toContain('bind {$CUSTOM_DOMAIN_EDGE_IP}')
  })

  it('moves nginx 443 to loopback with PROXY protocol while keeping port 80', () => {
    expect(NGINX).toContain('listen 127.0.0.1:443 ssl proxy_protocol;')
    expect(NGINX).not.toMatch(/^\s*listen 443/m)
    expect(FILES).toContain('listen 127.0.0.1:443 ssl proxy_protocol;')
    // docs/SECURITY.md keeps every origin listener on HTTP/1.1.
    expect(FILES).not.toMatch(/^\s*listen\b[^;]*\bhttp2\b/m)
  })

  it('redirects unknown HTTP hosts to HTTPS', () => {
    expect(DEFAULT_80).toContain('listen 80 default_server;')
    expect(DEFAULT_80).toContain('return 301 https://$host$request_uri;')
    expect(DEFAULT_80).not.toContain('root /var/www/html')
  })
})
