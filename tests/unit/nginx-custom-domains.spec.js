import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(import.meta.dirname, '../..')
const APEX = readFileSync(resolve(ROOT, 'deploy/nginx/banksia.io.conf'), 'utf8')
const CUSTOM = readFileSync(resolve(ROOT, 'deploy/nginx/custom-domains.conf'), 'utf8')
const METADATA = readFileSync(resolve(ROOT, 'deploy/nginx/banksia-metadata.conf'), 'utf8')
const HEADERS = readFileSync(resolve(ROOT, 'deploy/nginx/snippets/banksia-custom-domain-headers.conf'), 'utf8')
const PROXY = readFileSync(resolve(ROOT, 'deploy/nginx/snippets/banksia-metadata-proxy-custom.conf'), 'utf8')
const HOST_CHECK = readFileSync(resolve(ROOT, 'scripts/check-nginx-host.sh'), 'utf8')

describe('custom-domain nginx vhost', () => {
  it('is a loopback-only catch-all behind Caddy', () => {
    expect(CUSTOM).toContain('listen 127.0.0.1:8080;')
    expect(CUSTOM).toContain('server_name _;')
    expect(CUSTOM).toContain('include snippets/banksia-metadata-proxy-custom.conf;')
    expect(CUSTOM).toContain('return 404;')
    expect(CUSTOM).not.toContain('ssl_certificate')
  })

  it('does not serve a service worker on a customer origin', () => {
    expect(CUSTOM).toMatch(/location = \/sw\.js \{\s*return 404;/)
  })

  it('preserves the customer host and marks the request as custom-domain traffic', () => {
    expect(PROXY).toContain('proxy_set_header Host $host;')
    expect(PROXY).toContain('proxy_set_header X-Forwarded-Proto https;')
    expect(PROXY).toContain('proxy_set_header X-Banksia-Custom-Domain 1;')
    expect(PROXY).toContain('proxy_cache_key "custom$host$request_uri";')
    expect(PROXY).toContain('proxy_cache_valid 200 30s;')
  })

  it('rate-limits each customer, not one shared loopback bucket', () => {
    expect(METADATA).toContain('map $http_x_real_ip $banksia_custom_client_ip')
    expect(METADATA).toContain('limit_req_zone $banksia_custom_client_ip zone=banksia_custom_rl')
    expect(PROXY).toContain('limit_req zone=banksia_custom_rl')
    expect(PROXY).not.toContain('limit_req zone=banksia_meta_rl2')
  })

  it('never sends the apex includeSubDomains/preload HSTS policy to a customer domain', () => {
    const hsts = HEADERS.split('\n').find(line => line.startsWith('add_header Strict-Transport-Security'))
    expect(hsts).toBe('add_header Strict-Transport-Security "max-age=31536000" always;')
    expect(hsts).not.toContain('includeSubDomains')
    expect(hsts).not.toContain('preload')
    expect(HEADERS).toContain('Content-Security-Policy')
  })

  it('exposes the control plane only on the apex', () => {
    expect(APEX).toContain('location = /api/domains {')
    expect(APEX).toContain('location ^~ /api/domains/ {')
    expect(APEX).toContain('include snippets/banksia-custom-domains-api.conf;')
    expect(CUSTOM).toContain('location = /api/domains {')
    expect(CUSTOM).toContain('return 404;')
  })

  it('has a metadata shell for /domains', () => {
    expect(APEX).toContain('location = /domains {')
    expect(APEX).toContain('set $page_path "/domains";')
  })

  it('fails the pre-deploy host check when the live vhost is missing a custom-domain route', () => {
    expect(HOST_CHECK).toContain("location = /domains'")
    expect(HOST_CHECK).toContain("location = /api/domains'")
    expect(HOST_CHECK).toContain('snippets/banksia-custom-domains-api.conf')
  })
})
