#!/usr/bin/env node
// Banksia Home — one-command self-hosted origin bundle.
//
// Zero dependencies. Generates a config, a mode-0600 .env with locally
// generated admin secrets, nginx configs adapted from deploy/nginx, and a
// docker-compose.yml using this repository as the build context. All paths are
// resolved locally; nothing signs, posts or broadcasts to Hive.

import { createHash, randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { constants as fsConstants, promises as fs } from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_PATH = fileURLToPath(import.meta.url)
const SCRIPT_DIR = path.dirname(SCRIPT_PATH)
const DEFAULT_REPO_ROOT = path.resolve(SCRIPT_DIR, '..', '..')
const TEMPLATE_PATH = path.join(SCRIPT_DIR, 'docker-compose.template.yml')

const CONFIG_FILE = '.banksia-home.json'
const ENV_FILE = '.env'
const COMPOSE_FILE = 'docker-compose.yml'
const MANIFEST_FILE = 'manifest.json'
const CONFIG_VERSION = 1
const DEFAULT_BACKUP_KEEP = 10
const BACKUP_PATTERN = /^banksia-home-\d{8}T\d{6}Z(?:-\d+)?\.tar\.gz$/
const DEFAULT_PORTS = {
  http: 8080,
  metadata: 8790,
  analytics: 8787,
  entitlements: 8786,
  relayPortal: 8792
}
const DOMAIN_RE = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/
const SELLER_RE = /^[a-z][a-z0-9-]{2,15}$/
const PLACEHOLDER_RE = /^(?:|change-?me|replace-?me|placeholder|todo|your[-_].*|<[^>]+>)$/i
const STALE_BACKUP_TEMP_RE = /^\.banksia-home-\d{8}T\d{6}Z(?:-\d+)?\.tar\.gz\.tmp-\d+-[0-9a-f]+$/

class CliError extends Error {}

function stem (text) {
  return String(text || '').replace(/\s+$/u, '')
}

function toDate (now) {
  const value = typeof now === 'function' ? now() : (now ?? new Date())
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) throw new CliError('Invalid clock value')
  return date
}

function toIso (now) {
  return toDate(now).toISOString()
}

function backupStamp (now) {
  return toDate(now).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}

function resolveRepoRoot (options = {}) {
  const configured = options.repoRoot || (options.env && options.env.BANKSIA_HOME_REPO_ROOT) || process.env.BANKSIA_HOME_REPO_ROOT
  return path.resolve(configured || DEFAULT_REPO_ROOT)
}

function resolveHome (options = {}) {
  const cwd = options.cwd || process.cwd()
  const dir = options.dir ?? options.homeDir ?? '.'
  return path.resolve(cwd, dir)
}

async function pathExists (file) {
  try {
    await fs.lstat(file)
    return true
  } catch (error) {
    if (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) return false
    throw error
  }
}

async function readIfExists (file) {
  try {
    return await fs.readFile(file, 'utf8')
  } catch (error) {
    if (error && error.code === 'ENOENT') return null
    throw error
  }
}

async function saveAtomic (file, content, mode = 0o644) {
  const dir = path.dirname(file)
  await fs.mkdir(dir, { recursive: true })
  const temp = path.join(dir, `.${path.basename(file)}.tmp-${process.pid}-${randomBytes(6).toString('hex')}`)
  try {
    await fs.writeFile(temp, content, { mode, flag: 'wx' })
    await fs.chmod(temp, mode)
    await fs.rename(temp, file)
    await fs.chmod(file, mode)
  } catch (error) {
    await fs.rm(temp, { force: true }).catch(() => {})
    throw error
  }
}

function writeTo (target, text) {
  if (!target) return
  if (typeof target === 'function') target(text)
  else if (typeof target.write === 'function') target.write(text)
}

function writeLine (target, line = '') {
  writeTo(target, `${line}\n`)
}

function normalizeDomain (value, label) {
  if (typeof value !== 'string') throw new CliError(`${label} must be a hostname`)
  const domain = value.trim().toLowerCase()
  if (!domain) throw new CliError(`${label} is required`)
  if (domain.includes('://') || domain.includes('/') || domain.includes(':') || /\s/.test(domain)) {
    throw new CliError(`${label} must be a bare hostname such as example.com`)
  }
  if (!DOMAIN_RE.test(domain)) throw new CliError(`${label} is not a valid hostname: ${value}`)
  return domain
}

function normalizeOrigin (value) {
  if (typeof value !== 'string' || !value.trim()) throw new CliError('origin is required')
  let url
  try {
    url = new URL(value.trim())
  } catch {
    throw new CliError(`origin is not a valid URL: ${value}`)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new CliError('origin must be http:// or https://')
  if (url.username || url.password) throw new CliError('origin must not include credentials')
  if (url.search || url.hash) throw new CliError('origin must not include a query string or fragment')
  if (url.pathname !== '/' && url.pathname !== '') throw new CliError('origin must not include a path')
  normalizeDomain(url.hostname, 'origin host')
  return url.origin
}

function normalizePort (value, label) {
  const port = Number(value)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new CliError(`${label} must be a port between 1 and 65535`)
  return port
}

function normalizeSeller (value) {
  if (typeof value !== 'string' || !value.trim() || isPlaceholder(value)) {
    throw new CliError('ENTITLEMENTS_SELLER is required when entitlements are enabled; pass --seller <hive-account> or set ENTITLEMENTS_SELLER in .env')
  }
  const seller = value.trim().toLowerCase()
  if (!SELLER_RE.test(seller)) throw new CliError(`ENTITLEMENTS_SELLER must be a Hive account name: ${value}`)
  return seller
}

function normalizeConfigDirectory (value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new CliError(`${label} is required`)
  if (path.isAbsolute(value) || value.split(/[\\/]/).includes('..')) {
    throw new CliError(`${label} must stay inside the home directory`)
  }
  return value.replace(/\\/g, '/').split('/').filter(part => part && part !== '.').join('/')
}

function pathsOverlap (left, right) {
  if (!left || !right) return true
  return left === right || left.startsWith(`${right}/`) || right.startsWith(`${left}/`)
}

function validateConfig (config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw new CliError('config must be a JSON object')
  if (config.version !== CONFIG_VERSION) throw new CliError(`Unsupported config version: ${config.version}`)
  config.domain = normalizeDomain(config.domain, 'domain')
  config.blogDomain = normalizeDomain(config.blogDomain, 'blogDomain')
  config.origin = normalizeOrigin(config.origin)
  if (!config.components || typeof config.components !== 'object') throw new CliError('config.components is required')
  for (const key of ['origin', 'metadata', 'analytics', 'entitlements', 'relayPortal']) {
    if (typeof config.components[key] !== 'boolean') throw new CliError(`config.components.${key} must be boolean`)
  }
  if (!config.components.origin || !config.components.metadata) throw new CliError('origin and metadata components are required')
  if (!config.ports || typeof config.ports !== 'object') throw new CliError('config.ports is required')
  const used = new Map()
  const enabledPorts = ['http', 'metadata']
  if (config.components.analytics) enabledPorts.push('analytics')
  if (config.components.entitlements) enabledPorts.push('entitlements')
  for (const key of ['http', 'metadata', 'analytics', 'entitlements', 'relayPortal']) {
    normalizePort(config.ports[key], `ports.${key}`)
  }
  for (const key of enabledPorts) {
    const port = config.ports[key]
    if (used.has(port)) throw new CliError(`Port ${port} is assigned to both ${used.get(port)} and ${key}`)
    used.set(port, key)
  }
  if (!config.generatedAt || Number.isNaN(Date.parse(config.generatedAt))) throw new CliError('config.generatedAt must be an ISO timestamp')
  const backupDir = normalizeConfigDirectory(config.backupDir, 'config.backupDir')
  if (!backupDir) throw new CliError('config.backupDir must not be the home directory')
  if (config.backupKeep !== undefined && (!Number.isInteger(config.backupKeep) || config.backupKeep < 1)) {
    throw new CliError('config.backupKeep must be a positive integer')
  }
  const dataDir = normalizeConfigDirectory(config.dataDir ?? 'data', 'config.dataDir')
  if (!dataDir) throw new CliError('config.dataDir must not be the home directory')
  const fixedBackupPaths = [CONFIG_FILE, ENV_FILE, COMPOSE_FILE, 'nginx', 'build', 'notes']
  for (const entry of fixedBackupPaths) {
    if (pathsOverlap(dataDir, entry)) throw new CliError(`config.dataDir (${config.dataDir}) must not overlap ${entry}`)
  }
  for (const entry of [...fixedBackupPaths, dataDir]) {
    if (pathsOverlap(backupDir, entry)) {
      throw new CliError(`config.backupDir (${config.backupDir}) must not overlap backed-up path ${entry}`)
    }
  }
  if (config.repoRoot !== undefined) {
    if (typeof config.repoRoot !== 'string' || !path.isAbsolute(config.repoRoot)) throw new CliError('config.repoRoot must be an absolute path')
  }
  return config
}

async function loadConfig (home) {
  const file = path.join(home, CONFIG_FILE)
  const text = await readIfExists(file)
  if (text === null) throw new CliError(`Config not found: ${file} (run init first)`)
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    throw new CliError(`Cannot parse ${file}: ${error.message}`)
  }
  validateConfig(parsed)
  return parsed
}

function parseEnv (text) {
  const values = {}
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const index = line.indexOf('=')
    if (index <= 0) continue
    const key = line.slice(0, index).trim()
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue
    let value = line.slice(index + 1).trim()
    if (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) {
      value = value.slice(1, -1)
    }
    values[key] = value
  }
  return values
}

async function readEnv (home) {
  const text = await readIfExists(path.join(home, ENV_FILE))
  return text === null ? {} : parseEnv(text)
}

function isPlaceholder (value) {
  return PLACEHOLDER_RE.test(String(value ?? '').trim())
}

function randomSecret () {
  return randomBytes(32).toString('hex')
}

function escapedRegexDirectory (domain) {
  return String(domain).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function escapeYamlDouble (value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\$/g, '$$')
}

function renderTemplate (template, vars, enabled) {
  const lines = template.split('\n')
  const out = []
  const stack = []
  for (const line of lines) {
    const open = line.match(/^# \{\{if:([A-Za-z0-9_]+)\}\}\s*$/)
    if (open) {
      stack.push(Boolean(enabled[open[1]]))
      continue
    }
    if (/^# \{\{endif\}\}\s*$/.test(line)) {
      if (!stack.length) throw new CliError('Unmatched template # {{endif}}')
      stack.pop()
      continue
    }
    if (stack.some(active => !active)) continue
    out.push(line.replace(/\{\{([A-Za-z0-9_]+)\}\}/g, (match, key) => {
      if (!(key in vars)) throw new CliError(`Unknown compose template placeholder: ${key}`)
      return vars[key]
    }))
  }
  if (stack.length) throw new CliError('Unclosed template conditional')
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n'
}

export async function renderCompose (config, options = {}) {
  validateConfig(config)
  const homeDir = path.resolve(options.homeDir || options.dir || '.')
  const repoRoot = path.resolve(options.repoRoot || config.repoRoot || resolveRepoRoot(options))
  const template = await fs.readFile(TEMPLATE_PATH, 'utf8')
  const vars = {
    repoRoot: escapeYamlDouble(repoRoot),
    home: escapeYamlDouble(homeDir),
    httpPort: String(config.ports.http),
    metadataPort: String(config.ports.metadata),
    analyticsPort: String(config.ports.analytics),
    entitlementsPort: String(config.ports.entitlements)
  }
  return renderTemplate(template, vars, {
    analytics: config.components.analytics,
    entitlements: config.components.entitlements,
    relayPortal: config.components.relayPortal
  })
}

function renderEnvText (config, existing = {}) {
  validateConfig(config)
  const values = { ...existing }
  const lines = [
    '# Banksia Home environment — generated by banksia-home.',
    '# Contains secrets. Keep mode 0600; backup archives include this file.',
    `# Domain: ${config.domain} | Origin: ${config.origin}`,
    ''
  ]
  const emitted = new Set()
  const put = (key, value) => {
    emitted.add(key)
    lines.push(`${key}=${value}`)
  }
  const secret = (key) => {
    const current = values[key]
    if (typeof current === 'string' && !isPlaceholder(current)) return current
    return randomSecret()
  }

  put('BANKSIA_HOME_VERSION', String(CONFIG_VERSION))
  put('BANKSIA_HOME_DOMAIN', config.domain)
  put('BANKSIA_HOME_BLOG_DOMAIN', config.blogDomain)
  put('BANKSIA_HOME_ORIGIN', config.origin)
  put('BANKSIA_HOME_HTTP_PORT', String(config.ports.http))
  put('BANKSIA_METADATA_PORT', String(config.ports.metadata))

  if (config.components.analytics || Object.keys(values).some(key => key.startsWith('ANALYTICS_'))) {
    lines.push('', '# Analytics collector (consent-gated). Admin token is generated locally.')
    put('ANALYTICS_ADMIN_TOKEN', secret('ANALYTICS_ADMIN_TOKEN'))
    put('BANKSIA_ANALYTICS_PORT', String(config.ports.analytics))
    put('ANALYTICS_OPERATOR_ACCOUNTS', values.ANALYTICS_OPERATOR_ACCOUNTS ?? '')
  }

  if (config.components.entitlements || Object.keys(values).some(key => key.startsWith('ENTITLEMENTS_'))) {
    lines.push('', '# Entitlement control plane. Admin token is generated locally.')
    put('ENTITLEMENTS_ADMIN_TOKEN', secret('ENTITLEMENTS_ADMIN_TOKEN'))
    put('BANKSIA_ENTITLEMENTS_PORT', String(config.ports.entitlements))
    put('ENTITLEMENTS_SELLER', config.components.entitlements ? normalizeSeller(values.ENTITLEMENTS_SELLER) : (values.ENTITLEMENTS_SELLER ?? ''))
    put('ENTITLEMENTS_ENABLED_PLANS', values.ENTITLEMENTS_ENABLED_PLANS ?? '')
    put('ENTITLEMENTS_DISABLED_PLANS', values.ENTITLEMENTS_DISABLED_PLANS ?? '')
  }

  lines.push('', '# Shared public Hive RPC list. Empty uses the service defaults.')
  put('HIVE_RPC_URLS', values.HIVE_RPC_URLS ?? '')
  lines.push('')
  lines.push('# Optional external credential, used only if your own DNS/TLS automation reads it.')
  lines.push('# Never required by the bundled containers.')
  put('CLOUDFLARE_API_TOKEN', values.CLOUDFLARE_API_TOKEN && !isPlaceholder(values.CLOUDFLARE_API_TOKEN) ? values.CLOUDFLARE_API_TOKEN : '')

  if (config.components.relayPortal) {
    lines.push('')
    lines.push('# REQUIRED OPERATOR INPUT for the separate relay portal stack (not bundled here):')
    lines.push('#   RELAY_PORTAL_ORIGIN=https://relay.example.com')
    lines.push('#   RELAY_POSTING_WIF=<provide only to relay bootstrap, never in this file or chat>')
    lines.push('# Follow the banksia-vault-relay repository and deploy/relay-portal/README.md.')
  }

  lines.push('')
  lines.push('# TLS is terminated by your reverse proxy, not by this bundle:')
  lines.push(`#   certificates for ${config.domain} and *.${config.blogDomain}, forwarding to 127.0.0.1:${config.ports.http}`)

  const extras = Object.keys(values)
    .filter(key => !emitted.has(key) && !key.startsWith('BANKSIA_'))
    .filter(key => /^[A-Za-z_][A-Za-z0-9_]*$/.test(key))
    .sort()
  if (extras.length) {
    lines.push('', '# Preserved operator settings.')
    for (const key of extras) lines.push(`${key}=${values[key]}`)
  }
  return lines.join('\n') + '\n'
}

function originDockerfile () {
  return `# Generated by banksia-home. Mirrors deploy/origin/Dockerfile, but builds the
# bundle from the repository context so a direct compose build works.
FROM oven/bun:1 AS bundle
WORKDIR /src
COPY jsconfig.json ./jsconfig.json
COPY deploy/origin ./deploy/origin
COPY deploy/custom-domains ./deploy/custom-domains
COPY deploy/shared ./deploy/shared
COPY src ./src
RUN mkdir -p /out && bun build deploy/origin/metadata-server.mjs --target=node --format=esm --outfile=/out/metadata-server.mjs

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production \\
    HOST=0.0.0.0 \\
    PORT=8790 \\
    APP_ROOT=/var/www/banksia.io \\
    CUSTOM_DOMAIN_STORE=/var/lib/banksia-custom-domains/domains.json \\
    CUSTOM_DOMAIN_GRACE_HOURS=24 \\
    CUSTOM_DOMAIN_CUTOFF_DAYS=7 \\
    CUSTOM_DOMAIN_RETAIN_DAYS=30 \\
    CACHE_MAX_BYTES=33554432
COPY --from=bundle /out/metadata-server.mjs ./metadata-server.mjs
USER node
EXPOSE 8790
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \\
  CMD node -e "fetch('http://127.0.0.1:8790/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "metadata-server.mjs"]
`
}

function analyticsDockerfile () {
  return `# Generated by banksia-home. Builds deploy/analytics/server.mjs from the
# repository context, matching deploy/analytics/Dockerfile's runtime image.
FROM oven/bun:1 AS bundle
WORKDIR /src
COPY jsconfig.json ./jsconfig.json
COPY deploy/analytics ./deploy/analytics
COPY deploy/custom-domains ./deploy/custom-domains
COPY deploy/entitlements ./deploy/entitlements
COPY deploy/shared ./deploy/shared
COPY src ./src
RUN mkdir -p /out && bun build deploy/analytics/server.mjs --target=node --format=esm --outfile=/out/server.bundle.mjs

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production \\
    HOST=0.0.0.0 \\
    ANALYTICS_HOST=0.0.0.0 \\
    ANALYTICS_PORT=8787 \\
    ANALYTICS_DATA=/data/analytics.sqlite
COPY --from=bundle /out/server.bundle.mjs ./server.mjs
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \\
  CMD node -e "fetch('http://127.0.0.1:8787/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.mjs"]
`
}

function entitlementsDockerfile () {
  return `# Generated by banksia-home. Builds deploy/entitlements/server.mjs from the
# repository context, matching deploy/entitlements/Dockerfile's runtime image.
FROM oven/bun:1 AS bundle
WORKDIR /src
COPY jsconfig.json ./jsconfig.json
COPY deploy/entitlements ./deploy/entitlements
COPY deploy/custom-domains ./deploy/custom-domains
COPY deploy/shared ./deploy/shared
COPY src ./src
RUN mkdir -p /out && bun build deploy/entitlements/server.mjs --target=node --format=esm --outfile=/out/server.bundle.mjs

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production \\
    HOST=0.0.0.0 \\
    ENTITLEMENTS_HOST=0.0.0.0 \\
    ENTITLEMENTS_PORT=8786 \\
    ENTITLEMENTS_DATA=/data/entitlements.json
COPY --from=bundle /out/server.bundle.mjs ./server.mjs
USER node
EXPOSE 8786
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \\
  CMD node -e "fetch('http://127.0.0.1:8786/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.mjs"]
`
}

function transformNginxSite (source, config) {
  let conf = source
  const { domain, blogDomain } = config
  const blogRegex = escapedRegexDirectory(blogDomain)

  conf = conf.replace(`"~^(?!www\\.)[a-z0-9-]+\\.banksia\\.io$"`, `"~^(?!www\\.)[a-z0-9-]+\\.${blogRegex}$"`)
  conf = conf.replace('server_name banksia.io www.banksia.io hive.ausbit.dev;', `server_name ${domain} www.${domain};`)
  conf = conf.replace(/[ \t]*if \(\$host = hive\.ausbit\.dev\) \{[\s\S]*?\n {4}\}\n/, '')
  conf = conf.replaceAll('if ($host = www.banksia.io)', `if ($host = www.${domain})`)
  conf = conf.replaceAll('https://banksia.io', `https://${domain}`)
  conf = conf.replace('server_name *.banksia.io;', `server_name *.${blogDomain};`)
  conf = conf.replaceAll('/var/www/banksia.io', '/usr/share/nginx/html')
  conf = conf.replace(/^[ \t]*include \/etc\/nginx\/cloudflare-realip\.conf;[ \t]*\r?\n/m, '')
  conf = conf.replaceAll('listen 127.0.0.1:443 ssl proxy_protocol;', 'listen 8080;')
  conf = conf.split('\n')
    .filter(line => !/^[ \t]*ssl_[a-z0-9_]+[ \t]+/.test(line))
    .filter(line => !/^[ \t]*include \/etc\/letsencrypt\//.test(line))
    .join('\n')
  conf = conf.replace(/\nserver \{\n {4}listen 80;[\s\S]*$/, '\n')

  const marker = '    server_tokens off;'
  const index = conf.indexOf(marker)
  if (index === -1) throw new CliError('deploy/nginx/banksia.io.conf is missing the expected server_tokens block')
  const health = `\n\n    location = /healthz {\n        access_log off;\n        default_type text/plain;\n        return 200 "ok";\n    }`
  conf = conf.slice(0, index + marker.length) + health + conf.slice(index + marker.length)

  if (!conf.includes('listen 8080;')) throw new CliError('Rendered nginx config has no container listener')
  return conf
}

function transformClientIpConfig (source) {
  return source
    .replace('geo $proxy_protocol_addr $banksia_from_cloudflare', 'geo $remote_addr $banksia_from_cloudflare')
    .replace('default $proxy_protocol_addr;', 'default $remote_addr;')
}

function transformMetadataConf (source) {
  return source
    .replace('include /etc/nginx/cloudflare-client-ip.conf;', 'include /etc/nginx/snippets/cloudflare-client-ip.conf;')
    .replace('server 127.0.0.1:8790;', 'server metadata:8790;')
}

function transformSnippet (name, source, config) {
  if (name === 'banksia-analytics-api.conf') {
    if (!config.components.analytics) {
      return '# Analytics API is disabled in .banksia-home.json.\nreturn 404;\n'
    }
    return source.replaceAll('http://127.0.0.1:8791', 'http://analytics:8787')
  }
  if (name === 'banksia-entitlements-api.conf') {
    if (!config.components.entitlements) {
      return '# Entitlement control plane is disabled in .banksia-home.json.\nreturn 404;\n'
    }
    return source.replaceAll('http://127.0.0.1:8786', 'http://entitlements:8786')
  }
  if (name === 'banksia-custom-domains-api.conf') {
    return '# The custom-domain control plane is not bundled in Banksia Home.\nreturn 404;\n'
  }
  return source.replaceAll('https://banksia.io/csp-report', `https://${config.domain}/csp-report`)
}

async function buildNginxFiles ({ homeDir, config, repoRoot }) {
  const nginxRepo = path.join(repoRoot, 'deploy', 'nginx')
  const siteSource = await fs.readFile(path.join(nginxRepo, 'banksia.io.conf'), 'utf8')
  const metadataSource = await fs.readFile(path.join(nginxRepo, 'banksia-metadata.conf'), 'utf8')
  const clientIpSource = await fs.readFile(path.join(nginxRepo, 'cloudflare-client-ip.conf'), 'utf8')
  const snippets = await fs.readdir(path.join(nginxRepo, 'snippets'))
  const files = []
  const add = (relative, content, mode = 0o644) => {
    files.push({ relative, path: path.join(homeDir, relative), content, mode })
  }
  add(path.join('nginx', 'conf.d', '00-banksia-metadata.conf'), transformMetadataConf(metadataSource))
  add(path.join('nginx', 'conf.d', 'banksia.io.conf'), transformNginxSite(siteSource, config))
  add(path.join('nginx', 'snippets', 'cloudflare-client-ip.conf'), transformClientIpConfig(clientIpSource))
  for (const entry of snippets.sort()) {
    if (!entry.endsWith('.conf')) continue
    const source = await fs.readFile(path.join(nginxRepo, 'snippets', entry), 'utf8')
    add(path.join('nginx', 'snippets', entry), transformSnippet(entry, source, config))
  }
  return files
}

function relayPortalNoteText () {
  return `Banksia relay portal is enabled in ${CONFIG_FILE}, but it is NOT part of this compose bundle.

The managed relay and portal live in a separate repository:
  https://github.com/ausbitbank/banksia-vault-relay

Use the reference deployment in deploy/relay-portal/:
  - deploy/relay-portal/README.md
  - deploy/relay-portal/docker-compose.example.yml
  - deploy/relay-portal/bootstrap.sh

The relay holds its own posting WIF and secrets file. Never copy the relay WIF or
relay tenant bundles into this home's .env or into a public chat. Keep the relay
admin port bound to loopback and expose only the portal through your TLS proxy.
`
}

async function buildHomeOutputs ({ homeDir, config, repoRoot, existingEnv, includeConfig = false }) {
  validateConfig(config)
  const resolvedHome = path.resolve(homeDir)
  const resolvedRepo = path.resolve(config.repoRoot || repoRoot || resolveRepoRoot())
  const env = existingEnv ?? await readEnv(resolvedHome)
  const files = []
  const add = (relative, content, mode = 0o644) => {
    files.push({ relative, path: path.join(resolvedHome, relative), content, mode })
  }
  add(ENV_FILE, renderEnvText(config, env), 0o600)
  add(COMPOSE_FILE, await renderCompose(config, { homeDir: resolvedHome, repoRoot: resolvedRepo }), 0o644)
  add(path.join('build', 'origin.Dockerfile'), originDockerfile(), 0o644)
  if (config.components.analytics) {
    add(path.join('build', 'analytics.Dockerfile'), analyticsDockerfile(), 0o644)
  }
  if (config.components.entitlements) {
    add(path.join('build', 'entitlements.Dockerfile'), entitlementsDockerfile(), 0o644)
  }
  files.push(...await buildNginxFiles({ homeDir: resolvedHome, config, repoRoot: resolvedRepo }))
  if (config.components.relayPortal) {
    add(path.join('notes', 'relay-portal.txt'), relayPortalNoteText(), 0o644)
  }
  if (includeConfig) add(CONFIG_FILE, JSON.stringify(config, null, 2) + '\n', 0o644)
  return {
    resolvedHome,
    files,
    removeRelayNote: config.components.relayPortal ? null : path.join(resolvedHome, 'notes', 'relay-portal.txt')
  }
}

async function writeHomeOutputs ({ resolvedHome, files, removeRelayNote }) {
  await fs.mkdir(resolvedHome, { recursive: true })
  for (const dir of ['data/nginx-cache', 'data/nginx-logs', 'data/custom-domains', 'data/analytics', 'data/entitlements', 'build']) {
    await fs.mkdir(path.join(resolvedHome, dir), { recursive: true })
  }
  for (const file of files) {
    await saveAtomic(file.path, file.content, file.mode)
  }
  if (removeRelayNote) await fs.rm(removeRelayNote, { force: true }).catch(() => {})
}

async function renderHome ({ homeDir, config, repoRoot, existingEnv, includeConfig = false }) {
  const staged = await buildHomeOutputs({ homeDir, config, repoRoot, existingEnv, includeConfig })
  await writeHomeOutputs(staged)
  return {
    config,
    envFile: path.join(staged.resolvedHome, ENV_FILE),
    composeFile: path.join(staged.resolvedHome, COMPOSE_FILE)
  }
}

export async function initHome (options = {}) {
  const cwd = options.cwd || process.cwd()
  const homeDir = path.resolve(cwd, options.dir ?? options.homeDir ?? '.')
  const repoRoot = resolveRepoRoot(options)
  const configFile = path.join(homeDir, CONFIG_FILE)
  if (await pathExists(configFile) && !options.force) {
    throw new CliError(`Refusing to overwrite existing ${CONFIG_FILE} in ${homeDir} (use --force)`)
  }
  const domain = normalizeDomain(options.domain ?? 'banksia.io', 'domain')
  const blogDomain = normalizeDomain(options.blogDomain ?? domain, 'blog-domain')
  const origin = normalizeOrigin(options.origin ?? `https://${domain}`)
  const config = {
    version: CONFIG_VERSION,
    domain,
    blogDomain,
    origin,
    components: {
      origin: true,
      metadata: true,
      analytics: Boolean(options.withAnalytics),
      entitlements: Boolean(options.withEntitlements),
      relayPortal: Boolean(options.withRelayPortal)
    },
    ports: { ...DEFAULT_PORTS },
    generatedAt: toIso(options.now),
    backupDir: 'backups',
    backupKeep: DEFAULT_BACKUP_KEEP,
    dataDir: 'data',
    repoRoot
  }
  validateConfig(config)
  const existingEnv = await pathExists(path.join(homeDir, ENV_FILE)) ? await readEnv(homeDir) : {}
  if (config.components.entitlements) {
    existingEnv.ENTITLEMENTS_SELLER = normalizeSeller(options.seller ?? existingEnv.ENTITLEMENTS_SELLER)
  } else if (options.seller !== undefined) {
    existingEnv.ENTITLEMENTS_SELLER = normalizeSeller(options.seller)
  }
  await renderHome({ homeDir, config, repoRoot, existingEnv, includeConfig: true })
  return { homeDir, config, files: await listGeneratedFiles(homeDir) }
}

async function listGeneratedFiles (homeDir) {
  const files = []
  async function walk (relative) {
    const full = path.join(homeDir, relative)
    let stat
    try {
      stat = await fs.lstat(full)
    } catch (error) {
      if (error.code === 'ENOENT') return
      throw error
    }
    if (stat.isDirectory()) {
      const entries = await fs.readdir(full)
      for (const entry of entries.sort()) await walk(path.join(relative, entry))
    } else {
      files.push(relative.split(path.sep).join('/'))
    }
  }
  for (const entry of [CONFIG_FILE, ENV_FILE, COMPOSE_FILE, 'nginx', 'build', 'notes']) await walk(entry)
  return files
}

async function renderExistingHome (options = {}) {
  const homeDir = resolveHome(options)
  const config = await loadConfig(homeDir)
  const repoRoot = resolveRepoRoot({ ...options, repoRoot: options.repoRoot || config.repoRoot })
  config.repoRoot = repoRoot
  validateConfig(config)
  const existingEnv = await readEnv(homeDir)
  await renderHome({ homeDir, config, repoRoot, existingEnv })
  return { homeDir, config }
}

export async function renderHomeBundle (options = {}) {
  return renderExistingHome(options)
}

function requiredEnvKeys (config) {
  const keys = ['BANKSIA_HOME_DOMAIN', 'BANKSIA_HOME_ORIGIN']
  if (config.components.analytics) keys.push('ANALYTICS_ADMIN_TOKEN')
  if (config.components.entitlements) keys.push('ENTITLEMENTS_ADMIN_TOKEN', 'ENTITLEMENTS_SELLER')
  return keys
}

function defaultExec (command, args = [], options = {}) {
  return new Promise(resolve => {
    let child
    try {
      child = spawn(command, args, {
        cwd: options.cwd,
        env: options.env || process.env,
        stdio: ['ignore', 'pipe', 'pipe']
      })
    } catch (error) {
      resolve({ ok: false, status: null, stdout: '', stderr: '', error })
      return
    }
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', chunk => { stdout += chunk })
    child.stderr.on('data', chunk => { stderr += chunk })
    child.on('error', error => {
      resolve({ ok: false, status: null, stdout, stderr, error })
    })
    child.on('close', code => {
      resolve({ ok: code === 0, status: code, stdout, stderr })
    })
  })
}

async function callExec (exec, command, args, options) {
  let result
  try {
    result = await exec(command, args, options)
  } catch (error) {
    return { ok: false, status: null, stdout: '', stderr: '', error }
  }
  if (!result) return { ok: false, status: null, stdout: '', stderr: '' }
  const status = result.status ?? result.code ?? (result.ok === false ? 1 : 0)
  const ok = result.ok === true || (result.ok === undefined && status === 0)
  return {
    ok: Boolean(ok && !result.error && (status === 0 || status === null && result.ok !== false)),
    status: status ?? null,
    stdout: typeof result.stdout === 'string' ? result.stdout : String(result.stdout ?? ''),
    stderr: typeof result.stderr === 'string' ? result.stderr : String(result.stderr ?? ''),
    error: result.error
  }
}

function defaultIsPortFree (port) {
  return new Promise(resolve => {
    const server = net.createServer()
    server.unref()
    server.once('error', () => resolve(false))
    server.listen({ port, host: '127.0.0.1', exclusive: true }, () => {
      server.close(() => resolve(true))
    })
  })
}

function enabledServices (config) {
  const services = [
    { name: 'origin', port: config.ports.http, path: '/healthz' },
    { name: 'metadata', port: config.ports.metadata, path: '/health' }
  ]
  if (config.components.analytics) services.push({ name: 'analytics', port: config.ports.analytics, path: '/health' })
  if (config.components.entitlements) services.push({ name: 'entitlements', port: config.ports.entitlements, path: '/health' })
  return services
}

async function checkHealth (fetchImpl, url, timeoutMs) {
  if (typeof fetchImpl !== 'function') return { ok: false, detail: 'fetch is unavailable' }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(url, { signal: controller.signal })
    const status = typeof response?.status === 'number' ? response.status : (response?.ok ? 200 : 0)
    const ok = response?.ok === true || (status >= 200 && status < 300)
    return { ok, detail: ok ? `HTTP ${status}` : `HTTP ${status || 'error'}` }
  } catch (error) {
    return { ok: false, detail: error?.name === 'AbortError' ? 'timeout' : 'unreachable' }
  } finally {
    clearTimeout(timer)
  }
}

export async function doctorHome (options = {}) {
  const homeDir = resolveHome(options)
  const exec = options.exec || defaultExec
  const isPortFree = options.isPortFree || defaultIsPortFree
  const fetchImpl = options.fetchImpl || globalThis.fetch
  const rows = []
  const add = (level, name, detail) => rows.push({ level, name, detail })
  let config = null
  let env = {}

  try {
    config = await loadConfig(homeDir)
    add('pass', 'config', `${CONFIG_FILE} is valid for ${config.domain}`)
  } catch (error) {
    add('fail', 'config', error.message)
  }

  const envPath = path.join(homeDir, ENV_FILE)
  const envExists = await pathExists(envPath)
  if (!envExists) {
    add('fail', 'env', `${ENV_FILE} is missing`)
  } else {
    try {
      env = parseEnv(await fs.readFile(envPath, 'utf8'))
      const mode = (await fs.stat(envPath)).mode & 0o777
      if (mode & 0o077) add('warn', 'env permissions', `${ENV_FILE} is mode ${mode.toString(8)}; run chmod 600 ${ENV_FILE}`)
      else add('pass', 'env', `${ENV_FILE} is readable (mode ${mode.toString(8)})`)
    } catch (error) {
      add('fail', 'env', `cannot read ${ENV_FILE}: ${error.message}`)
    }
  }

  if (config) {
    const missingKeys = requiredEnvKeys(config).filter(key => !(key in env) || isPlaceholder(env[key]))
    if (missingKeys.length) add('fail', 'env keys', `missing or placeholder: ${missingKeys.join(', ')}`)
    else add('pass', 'env keys', 'required keys are set (values not shown)')

    const repoRoot = path.resolve(config.repoRoot || resolveRepoRoot(options))
    const requiredFiles = [
      COMPOSE_FILE,
      'nginx/conf.d/banksia.io.conf',
      'nginx/conf.d/00-banksia-metadata.conf',
      'nginx/snippets/banksia-metadata-proxy.conf',
      'nginx/snippets/cloudflare-client-ip.conf',
      'build/origin.Dockerfile'
    ]
    if (config.components.analytics) {
      requiredFiles.push('build/analytics.Dockerfile', 'nginx/snippets/banksia-analytics-api.conf')
    }
    if (config.components.entitlements) {
      requiredFiles.push('build/entitlements.Dockerfile', 'nginx/snippets/banksia-entitlements-api.conf')
    }
    const missingFiles = []
    for (const relative of requiredFiles) {
      if (!await pathExists(path.join(homeDir, relative))) missingFiles.push(relative)
    }
    const distPath = path.join(repoRoot, 'dist', 'spa', 'index.html')
    if (!await pathExists(distPath)) missingFiles.push(`${distPath} (run bun run build)`)
    if (missingFiles.length) add('fail', 'files', `missing: ${missingFiles.join(', ')}`)
    else add('pass', 'files', 'generated files and built dist are present')

    const backupDir = path.resolve(homeDir, config.backupDir)
    try {
      await fs.mkdir(backupDir, { recursive: true, mode: 0o700 })
      await fs.access(backupDir, fsConstants.W_OK)
      add('pass', 'backup dir', `${backupDir} is writable`)
    } catch {
      add('fail', 'backup dir', `${backupDir} is not writable`)
    }
  }

  const dockerVersion = await callExec(exec, 'docker', ['--version'])
  if (dockerVersion.ok) add('pass', 'docker', 'docker is available')
  else add('fail', 'docker', 'docker is not available on PATH')
  const composeVersion = await callExec(exec, 'docker', ['compose', 'version'])
  if (composeVersion.ok) add('pass', 'docker compose', 'docker compose is available')
  else add('fail', 'docker compose', 'docker compose is not available')

  if (config) {
    const services = enabledServices(config)
    if (options.checkRunning) {
      add('warn', 'ports', 'port availability skipped because --check-running expects the stack to be up')
      for (const service of services) {
        const url = `http://127.0.0.1:${service.port}${service.path}`
        const result = await checkHealth(fetchImpl, url, options.timeoutMs ?? 2000)
        if (result.ok) add('pass', `health ${service.name}`, `${service.name} ${result.detail} at ${service.path}`)
        else add('fail', `health ${service.name}`, `${service.name} ${result.detail} at ${service.path}`)
      }
    } else {
      for (const service of services) {
        const free = await isPortFree(service.port)
        if (free) add('pass', `port ${service.name}`, `127.0.0.1:${service.port} is available`)
        else add('fail', `port ${service.name}`, `127.0.0.1:${service.port} is already in use`)
      }
    }

    const originUrl = (() => {
      try { return new URL(config.origin) } catch { return null }
    })()
    if (originUrl && originUrl.protocol !== 'https:') {
      add('warn', 'origin', 'origin uses http://; terminate TLS in front of the bundle before exposing it')
    }
    if (originUrl && ![config.domain, `www.${config.domain}`].includes(originUrl.hostname)) {
      add('warn', 'domain', `origin host ${originUrl.hostname} does not match ${config.domain} or www.${config.domain}`)
    }
    if (config.blogDomain !== config.domain) {
      add('warn', 'blog domain', `blogDomain ${config.blogDomain} differs from ${config.domain}; verify DNS, wildcard TLS and the SPA build`)
    }
    add('warn', 'tls', `TLS is not terminated here; proxy https://${config.domain} and *.${config.blogDomain} to 127.0.0.1:${config.ports.http}`)
    if (config.components.analytics && !config.components.entitlements) {
      add('warn', 'analytics', 'analytics is enabled without entitlements; creator summaries fail closed until an entitlement store exists')
    }
    if (config.components.relayPortal) {
      const note = path.join(homeDir, 'notes', 'relay-portal.txt')
      add('warn', 'relay portal', `enabled but not bundled; follow deploy/relay-portal/README.md (note: ${note})`)
    }
  }

  return {
    exitCode: rows.some(row => row.level === 'fail') ? 1 : 0,
    ok: !rows.some(row => row.level === 'fail'),
    rows
  }
}

async function manifestFileList (homeDir, entries, config) {
  const files = []
  const skipRoots = new Set([path.resolve(homeDir, config.backupDir)])
  async function walk (relative) {
    const full = path.join(homeDir, relative)
    if (skipRoots.has(full)) return
    let stat
    try {
      stat = await fs.lstat(full)
    } catch (error) {
      if (error.code === 'ENOENT') return
      throw error
    }
    const normalized = relative.split(path.sep).join('/')
    if (stat.isDirectory()) {
      const children = await fs.readdir(full)
      if (!children.length) files.push(`${normalized}/`)
      for (const child of children.sort()) await walk(path.join(relative, child))
    } else {
      files.push(normalized)
    }
  }
  for (const entry of entries) await walk(entry)
  return files
}

function backupEntries (config) {
  const entries = [CONFIG_FILE, ENV_FILE, COMPOSE_FILE, 'nginx', 'build', 'notes', config.dataDir || 'data']
  return [...new Set(entries)]
}

async function existingEntries (homeDir, entries, skipDir) {
  const result = []
  for (const entry of entries) {
    const full = path.join(homeDir, entry)
    if (skipDir && path.resolve(full) === path.resolve(skipDir)) continue
    if (await pathExists(full)) result.push(entry)
  }
  return result
}

function pidAlive (pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return Boolean(error && error.code === 'EPERM')
  }
}

async function cleanupStaleBackupTemps (dir, pattern = STALE_BACKUP_TEMP_RE) {
  let names
  try {
    names = await fs.readdir(dir)
  } catch {
    return
  }
  for (const name of names) {
    if (!pattern.test(name)) continue
    const match = name.match(/\.tmp-(\d+)-[0-9a-f]+$/)
    const pid = match ? Number(match[1]) : 0
    if (pid && (pid === process.pid || pidAlive(pid))) continue
    await fs.rm(path.join(dir, name), { force: true }).catch(() => {})
  }
}

async function pruneBackups (backupDir, keep) {
  let names
  try {
    names = await fs.readdir(backupDir)
  } catch {
    return []
  }
  const matching = names.filter(name => BACKUP_PATTERN.test(name)).sort().reverse()
  const removed = []
  for (const name of matching.slice(keep)) {
    await fs.rm(path.join(backupDir, name), { force: true })
    removed.push(name)
  }
  return removed
}

export async function backupHome (options = {}) {
  const cwd = options.cwd || process.cwd()
  const homeDir = resolveHome(options)
  const config = await loadConfig(homeDir)
  const exec = options.exec || defaultExec
  const now = toDate(options.now)
  const configPath = path.join(homeDir, CONFIG_FILE)
  const envPath = path.join(homeDir, ENV_FILE)
  if (!await pathExists(configPath)) throw new CliError(`Config not found: ${configPath}`)
  if (!await pathExists(envPath)) throw new CliError(`${ENV_FILE} is missing; run render or init first`)

  const backupDir = path.resolve(homeDir, config.backupDir)
  await fs.mkdir(backupDir, { recursive: true, mode: 0o700 })
  await fs.chmod(backupDir, 0o700)
  await cleanupStaleBackupTemps(backupDir)
  const stamp = backupStamp(now)
  let archivePath
  if (options.out) {
    archivePath = path.resolve(cwd, options.out)
    if (await pathExists(archivePath)) throw new CliError(`Backup already exists: ${archivePath}`)
    await fs.mkdir(path.dirname(archivePath), { recursive: true })
  } else {
    let candidate = null
    for (let index = 0; index < 1000; index++) {
      const suffix = index ? `-${index}` : ''
      const current = path.join(backupDir, `banksia-home-${stamp}${suffix}.tar.gz`)
      if (!await pathExists(current)) {
        candidate = current
        break
      }
    }
    if (!candidate) throw new CliError(`Could not allocate a unique backup name in ${backupDir}`)
    archivePath = candidate
  }

  const entries = await existingEntries(homeDir, backupEntries(config), null)
  const files = await manifestFileList(homeDir, entries, config)
  const configBytes = await fs.readFile(configPath)
  const manifest = {
    version: 1,
    createdAt: now.toISOString(),
    configHash: createHash('sha256').update(configBytes).digest('hex'),
    files
  }
  const manifestDir = await fs.mkdtemp(path.join(os.tmpdir(), 'banksia-home-manifest-'))
  const archiveBase = path.basename(archivePath)
  const tempArchive = path.join(path.dirname(archivePath), `.${archiveBase}.tmp-${process.pid}-${randomBytes(6).toString('hex')}`)
  await cleanupStaleBackupTemps(path.dirname(archivePath), new RegExp(`^\\.${escapedRegexDirectory(archiveBase)}\\.tmp-\\d+-[0-9a-f]+$`))
  try {
    await fs.writeFile(tempArchive, '', { mode: 0o600, flag: 'wx' })
    await fs.chmod(tempArchive, 0o600)
    const manifestPath = path.join(manifestDir, MANIFEST_FILE)
    await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 })
    const args = ['-czf', tempArchive, '-C', manifestDir, MANIFEST_FILE, '-C', homeDir, ...entries]
    const result = await callExec(exec, 'tar', args, { cwd: homeDir })
    if (!result.ok) {
      throw new CliError(`tar failed while creating backup${result.stderr ? `: ${stem(result.stderr)}` : ''}`)
    }
    await fs.chmod(tempArchive, 0o600)
    await fs.rename(tempArchive, archivePath)
    await fs.chmod(archivePath, 0o600)
  } catch (error) {
    await fs.rm(tempArchive, { force: true }).catch(() => {})
    throw error
  } finally {
    await fs.rm(manifestDir, { recursive: true, force: true }).catch(() => {})
  }
  const pruned = options.out ? [] : await pruneBackups(backupDir, config.backupKeep ?? DEFAULT_BACKUP_KEEP)
  return { homeDir, archive: archivePath, manifest, files, pruned }
}

function validateArchiveMember (member) {
  if (!member || member.includes('\0')) throw new CliError('Archive contains an invalid member name')
  if (member.startsWith('/') || member.startsWith('\\') || /^[A-Za-z]:/.test(member)) {
    throw new CliError(`Archive member is an absolute path: ${member}`)
  }
  const parts = member.split(/[\\/]+/)
  if (parts.some(part => part === '..')) throw new CliError(`Archive member escapes the target directory: ${member}`)
  return member
}

async function assertRegularTree (root) {
  async function walk (dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true })
    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      const stat = await fs.lstat(full)
      if (stat.isSymbolicLink()) throw new CliError(`Archive contains a symbolic link: ${path.relative(root, full)}`)
      if (stat.isDirectory()) {
        await walk(full)
      } else if (!stat.isFile()) {
        throw new CliError(`Archive contains an unsupported entry: ${path.relative(root, full)}`)
      }
    }
  }
  await walk(root)
}

export async function restoreHome (options = {}) {
  const cwd = options.cwd || process.cwd()
  const homeDir = resolveHome(options)
  const exec = options.exec || defaultExec
  if (!options.file) throw new CliError('restore requires --file <archive>')
  const archivePath = path.resolve(cwd, options.file)
  if (!await pathExists(archivePath)) throw new CliError(`Backup archive not found: ${archivePath}`)

  const listing = await callExec(exec, 'tar', ['-tzf', archivePath], { cwd })
  if (!listing.ok) throw new CliError(`Cannot read backup archive${listing.stderr ? `: ${stem(listing.stderr)}` : ''}`)
  const members = listing.stdout.split('\n').map(line => line.replace(/\r$/, '')).filter(Boolean)
  if (!members.length) throw new CliError('Backup archive is empty')
  for (const member of members) validateArchiveMember(member)
  if (!members.includes(CONFIG_FILE) || !members.includes(MANIFEST_FILE)) {
    throw new CliError(`Backup archive must contain ${CONFIG_FILE} and ${MANIFEST_FILE}`)
  }
  const verbose = await callExec(exec, 'tar', ['-tvzf', archivePath], { cwd })
  if (!verbose.ok) throw new CliError(`Cannot inspect backup archive${verbose.stderr ? `: ${stem(verbose.stderr)}` : ''}`)
  for (const line of verbose.stdout.split('\n').filter(Boolean)) {
    const type = line[0]
    if (type !== '-' && type !== 'd') throw new CliError('Archive contains links or special files, refusing to restore')
  }

  const parentDir = path.dirname(homeDir)
  await fs.mkdir(parentDir, { recursive: true })
  const staging = await fs.mkdtemp(path.join(parentDir, '.banksia-home-restore-'))
  let oldDir = null
  let keepOldDir = false
  try {
    const extract = await callExec(exec, 'tar', ['--no-same-owner', '--no-same-permissions', '-xzf', archivePath, '-C', staging], { cwd })
    if (!extract.ok) throw new CliError(`Cannot extract backup archive${extract.stderr ? `: ${stem(extract.stderr)}` : ''}`)
    await assertRegularTree(staging)

    const manifestPath = path.join(staging, MANIFEST_FILE)
    const manifestText = await readIfExists(manifestPath)
    if (manifestText === null) throw new CliError(`Backup archive has no ${MANIFEST_FILE}`)
    let manifest
    try {
      manifest = JSON.parse(manifestText)
    } catch {
      throw new CliError('Backup manifest is not valid JSON')
    }
    if (!manifest || typeof manifest !== 'object' || typeof manifest.configHash !== 'string') {
      throw new CliError('Backup manifest is missing configHash')
    }
    const extractedConfigText = await readIfExists(path.join(staging, CONFIG_FILE))
    if (extractedConfigText === null) throw new CliError(`Backup archive has no ${CONFIG_FILE}`)
    const hash = createHash('sha256').update(Buffer.from(extractedConfigText)).digest('hex')
    if (hash !== manifest.configHash) throw new CliError('Backup config hash does not match the manifest')
    let extractedConfig
    try {
      extractedConfig = JSON.parse(extractedConfigText)
    } catch {
      throw new CliError('Backup config is not valid JSON')
    }
    validateConfig(extractedConfig)
    if (!await pathExists(path.join(staging, ENV_FILE))) throw new CliError(`Backup archive has no ${ENV_FILE}`)

    const entries = (await fs.readdir(staging)).filter(entry => entry !== MANIFEST_FILE).sort()
    if (!entries.length) throw new CliError('Backup archive has no restorable files')
    const existing = []
    for (const entry of entries) {
      if (await pathExists(path.join(homeDir, entry))) existing.push(entry)
    }
    if (existing.length && !options.force) {
      throw new CliError(`Refusing to overwrite existing files without --force: ${existing.join(', ')}`)
    }
    await fs.mkdir(homeDir, { recursive: true })
    oldDir = await fs.mkdtemp(path.join(parentDir, '.banksia-home-restore-old-'))
    const movedOld = []
    const installed = []
    try {
      for (const entry of entries) {
        const target = path.join(homeDir, entry)
        if (await pathExists(target)) {
          await fs.rename(target, path.join(oldDir, entry))
          movedOld.push(entry)
        }
        await fs.rename(path.join(staging, entry), target)
        installed.push(entry)
      }
    } catch (error) {
      const rollbackIssues = []
      for (const entry of installed.slice().reverse()) {
        try {
          await fs.rm(path.join(homeDir, entry), { recursive: true, force: true })
        } catch (rollbackError) {
          rollbackIssues.push(`remove ${entry}: ${rollbackError.message}`)
        }
      }
      for (const entry of movedOld.slice().reverse()) {
        try {
          await fs.rename(path.join(oldDir, entry), path.join(homeDir, entry))
        } catch (rollbackError) {
          rollbackIssues.push(`restore ${entry}: ${rollbackError.message}`)
        }
      }
      if (rollbackIssues.length) {
        keepOldDir = true
        throw new CliError(`Restore failed: ${error.message}. Rollback incomplete; original files kept at ${oldDir}: ${rollbackIssues.join('; ')}`)
      }
      throw error
    }
    await fs.chmod(path.join(homeDir, ENV_FILE), 0o600).catch(() => {})
    await fs.rm(staging, { recursive: true, force: true }).catch(() => {})
    await fs.rm(oldDir, { recursive: true, force: true }).catch(() => {})
    oldDir = null
    return { homeDir, manifest, restored: entries, archive: archivePath }
  } finally {
    await fs.rm(staging, { recursive: true, force: true }).catch(() => {})
    if (oldDir && !keepOldDir) await fs.rm(oldDir, { recursive: true, force: true }).catch(() => {})
  }
}

export async function rollbackHome (options = {}) {
  const cwd = options.cwd || process.cwd()
  const homeDir = resolveHome(options)
  let backupDir = 'backups'
  try {
    const config = await loadConfig(homeDir)
    backupDir = config.backupDir || backupDir
  } catch (error) {
    if (options.to) throw error
  }
  const resolvedBackupDir = path.resolve(homeDir, backupDir)
  let archivePath
  if (options.to) {
    const direct = path.resolve(cwd, options.to)
    if (await pathExists(direct)) {
      archivePath = direct
    } else {
      const candidate = path.resolve(resolvedBackupDir, options.to)
      if (await pathExists(candidate)) archivePath = candidate
      else throw new CliError(`Backup not found: ${options.to}`)
    }
  } else {
    let names
    try {
      names = await fs.readdir(resolvedBackupDir)
    } catch {
      names = []
    }
    const matching = names.filter(name => BACKUP_PATTERN.test(name)).sort().reverse()
    if (!matching.length) throw new CliError(`No backups found in ${resolvedBackupDir}`)
    archivePath = path.join(resolvedBackupDir, matching[0])
  }
  const result = await restoreHome({ ...options, dir: homeDir, file: archivePath, force: true })
  return { ...result, selectedBackup: archivePath }
}

export async function statusHome (options = {}) {
  const homeDir = resolveHome(options)
  const config = await loadConfig(homeDir)
  const backupDir = path.resolve(homeDir, config.backupDir)
  let names
  try {
    names = await fs.readdir(backupDir)
  } catch {
    names = []
  }
  const backups = names.filter(name => BACKUP_PATTERN.test(name)).sort().reverse()
  return {
    homeDir,
    config,
    components: Object.entries(config.components).filter(([, enabled]) => enabled).map(([name]) => name),
    backups: { dir: backupDir, count: backups.length, latest: backups[0] || null },
    files: {
      config: await pathExists(path.join(homeDir, CONFIG_FILE)),
      env: await pathExists(path.join(homeDir, ENV_FILE)),
      compose: await pathExists(path.join(homeDir, COMPOSE_FILE))
    }
  }
}

export function parseArgs (argv = []) {
  const args = Array.from(argv)
  if (!args.length) return { command: 'help', options: {} }
  let command = args.shift()
  if (command === '--help' || command === '-h') return { command: 'help', options: {} }
  if (command === '--version' || command === '-v') return { command: 'version', options: {} }
  const schemas = {
    init: {
      values: ['dir', 'domain', 'blog-domain', 'origin', 'seller'],
      booleans: ['with-analytics', 'with-relay-portal', 'with-entitlements', 'no-interactive', 'force', 'help']
    },
    doctor: { values: ['dir'], booleans: ['check-running', 'help'] },
    render: { values: ['dir'], booleans: ['help'] },
    up: { values: ['dir'], booleans: ['dry-run', 'help'] },
    backup: { values: ['dir', 'out'], booleans: ['help'] },
    restore: { values: ['dir', 'file'], booleans: ['force', 'help'] },
    rollback: { values: ['dir', 'to'], booleans: ['help'] },
    status: { values: ['dir'], booleans: ['help'] },
    help: { values: [], booleans: [] }
  }
  if (!(command in schemas)) throw new CliError(`Unknown command: ${command}`)
  const schema = schemas[command]
  const options = {}
  const camel = name => name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())
  const valueSet = new Set(schema.values)
  const booleanSet = new Set(schema.booleans)
  while (args.length) {
    const token = args.shift()
    if (token === '--help' || token === '-h') {
      options.help = true
      continue
    }
    if (!token.startsWith('--')) throw new CliError(`Unexpected argument: ${token}`)
    const body = token.slice(2)
    const equals = body.indexOf('=')
    const flag = equals === -1 ? body : body.slice(0, equals)
    const inline = equals === -1 ? undefined : body.slice(equals + 1)
    if (booleanSet.has(flag)) {
      if (inline !== undefined) throw new CliError(`Flag --${flag} does not take a value`)
      options[camel(flag)] = true
      continue
    }
    if (!valueSet.has(flag)) throw new CliError(`Unknown flag for ${command}: --${flag}`)
    let value = inline
    if (value === undefined) {
      if (!args.length || args[0].startsWith('--')) throw new CliError(`Flag --${flag} requires a value`)
      value = args.shift()
    }
    if (value === '') throw new CliError(`Flag --${flag} requires a non-empty value`)
    options[camel(flag)] = value
  }
  return { command, options }
}

const HELP = `Banksia Home — self-hosted Banksia origin bundle

Usage:
  banksia-home init [--dir <path>] [--domain <host>] [--blog-domain <host>] [--origin <url>]
                    [--with-analytics] [--with-relay-portal] [--with-entitlements]
                    [--seller <hive-account>] [--no-interactive] [--force]
  banksia-home doctor [--dir <path>] [--check-running]
  banksia-home render [--dir <path>]
  banksia-home up [--dir <path>] [--dry-run]
  banksia-home backup [--dir <path>] [--out <file>]
  banksia-home restore [--dir <path>] --file <file> [--force]
  banksia-home rollback [--dir <path>] [--to <backup>]
  banksia-home status [--dir <path>]
  banksia-home help | version

init is flags-driven and never prompts. Secrets are generated into .env (mode 0600)
and are never printed. backup archives include .env; store them privately.`

function printDoctorRows (stdout, rows) {
  for (const row of rows) {
    const tag = row.level === 'pass' ? 'PASS' : row.level === 'warn' ? 'WARN' : 'FAIL'
    writeLine(stdout, `[${tag}] ${row.name}: ${row.detail}`)
  }
}

async function runCliCommand (argv, context) {
  const { cwd, stdout, stderr, exec, env, now, repoRoot } = context
  const { command, options } = parseArgs(argv)
  const shared = { cwd, exec, env, now, repoRoot }

  if (options.help || command === 'help') {
    writeLine(stdout, HELP)
    return 0
  }
  if (command === 'version') {
    writeLine(stdout, `banksia-home ${CONFIG_VERSION}`)
    return 0
  }
  if (command === 'init') {
    const result = await initHome({
      ...shared,
      dir: options.dir,
      domain: options.domain,
      blogDomain: options.blogDomain,
      origin: options.origin,
      withAnalytics: Boolean(options.withAnalytics),
      withRelayPortal: Boolean(options.withRelayPortal),
      withEntitlements: Boolean(options.withEntitlements),
      seller: options.seller,
      noInteractive: Boolean(options.noInteractive),
      force: Boolean(options.force)
    })
    const components = Object.entries(result.config.components).filter(([, enabled]) => enabled).map(([name]) => name).join(', ')
    writeLine(stdout, `Initialised Banksia Home in ${result.homeDir}`)
    writeLine(stdout, `  domain: ${result.config.domain}`)
    writeLine(stdout, `  blog domain: ${result.config.blogDomain}`)
    writeLine(stdout, `  origin: ${result.config.origin}`)
    writeLine(stdout, `  components: ${components}`)
    writeLine(stdout, `  config: ${CONFIG_FILE}`)
    writeLine(stdout, `  secrets: ${ENV_FILE} (mode 0600; not printed)`)
    writeLine(stdout, 'Next: run `bun run build` in the repository, then `banksia-home doctor` and `banksia-home up`.')
    return 0
  }
  if (command === 'render') {
    const result = await renderExistingHome({ ...shared, dir: options.dir })
    writeLine(stdout, `Rendered ${COMPOSE_FILE}, ${ENV_FILE} (existing secrets preserved) and nginx/build files in ${result.homeDir}`)
    return 0
  }
  if (command === 'doctor') {
    const result = await doctorHome({ ...shared, dir: options.dir, checkRunning: Boolean(options.checkRunning) })
    printDoctorRows(stdout, result.rows)
    if (result.exitCode !== 0) writeLine(stderr, 'Doctor found failures.')
    return result.exitCode
  }
  if (command === 'up') {
    const homeDir = resolveHome({ ...shared, dir: options.dir })
    await loadConfig(homeDir)
    if (!await pathExists(path.join(homeDir, COMPOSE_FILE))) {
      throw new CliError(`${COMPOSE_FILE} is missing; run render first`)
    }
    if (options.dryRun) {
      writeLine(stdout, `dry-run: cd ${homeDir} && docker compose up -d`)
      return 0
    }
    const result = await callExec(exec || defaultExec, 'docker', ['compose', 'up', '-d'], {
      cwd: homeDir,
      env: { ...process.env, ...(env || {}) }
    })
    if (result.stdout) writeTo(stdout, result.stdout)
    if (result.stderr) writeTo(stderr, result.stderr)
    if (!result.ok) {
      if (!result.stdout && !result.stderr) writeLine(stderr, 'docker compose up -d failed')
      return result.status && result.status > 0 ? result.status : 1
    }
    return 0
  }
  if (command === 'backup') {
    const result = await backupHome({ ...shared, dir: options.dir, out: options.out })
    writeLine(stdout, `Backup written: ${result.archive}`)
    writeLine(stdout, `Files: ${result.files.length} (manifest included; archive contains ${ENV_FILE} secrets)`)
    if (result.pruned.length) writeLine(stdout, `Pruned ${result.pruned.length} old backup(s)`)
    return 0
  }
  if (command === 'restore') {
    const result = await restoreHome({ ...shared, dir: options.dir, file: options.file, force: Boolean(options.force) })
    writeLine(stdout, `Restored ${result.restored.length} item(s) into ${result.homeDir}`)
    writeLine(stdout, `Manifest created: ${result.manifest.createdAt || 'unknown'}`)
    return 0
  }
  if (command === 'rollback') {
    const result = await rollbackHome({ ...shared, dir: options.dir, to: options.to })
    writeLine(stdout, `Rolled back ${result.homeDir} from ${result.selectedBackup}`)
    return 0
  }
  if (command === 'status') {
    const result = await statusHome({ ...shared, dir: options.dir })
    writeLine(stdout, `Banksia Home: ${result.homeDir}`)
    writeLine(stdout, `  domain: ${result.config.domain}`)
    writeLine(stdout, `  blog domain: ${result.config.blogDomain}`)
    writeLine(stdout, `  origin: ${result.config.origin}`)
    writeLine(stdout, `  components: ${result.components.join(', ')}`)
    writeLine(stdout, `  ports: http=${result.config.ports.http} metadata=${result.config.ports.metadata}` +
      (result.config.components.analytics ? ` analytics=${result.config.ports.analytics}` : '') +
      (result.config.components.entitlements ? ` entitlements=${result.config.ports.entitlements}` : ''))
    writeLine(stdout, `  files: config=${result.files.config ? 'yes' : 'no'} env=${result.files.env ? 'yes' : 'no'} compose=${result.files.compose ? 'yes' : 'no'}`)
    writeLine(stdout, `  backups: ${result.backups.count} in ${result.backups.dir}${result.backups.latest ? ` (latest ${result.backups.latest})` : ''}`)
    return 0
  }
  throw new CliError(`Unhandled command: ${command}`)
}

export async function runCli (argv = [], options = {}) {
  const context = {
    cwd: options.cwd || process.cwd(),
    stdout: options.stdout || process.stdout,
    stderr: options.stderr || process.stderr,
    exec: options.exec || defaultExec,
    env: options.env || process.env,
    now: options.now,
    repoRoot: options.repoRoot
  }
  try {
    return await runCliCommand(argv, context)
  } catch (error) {
    writeLine(context.stderr, `error: ${error instanceof Error ? error.message : String(error)}`)
    return 1
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : ''
if (invokedPath === path.resolve(SCRIPT_PATH)) {
  runCli(process.argv.slice(2)).then(code => {
    process.exitCode = code
  }).catch(error => {
    process.stderr.write(`error: ${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  })
}

export {
  CONFIG_FILE,
  ENV_FILE,
  COMPOSE_FILE,
  MANIFEST_FILE,
  DEFAULT_PORTS,
  DEFAULT_REPO_ROOT
}
