import { execFileSync } from 'node:child_process'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  backupHome,
  doctorHome,
  initHome,
  parseArgs,
  renderHomeBundle,
  restoreHome,
  rollbackHome,
  runCli,
  statusHome
} from '../../deploy/home/banksia-home.mjs'

const tempDirs = []
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

async function makeTemp () {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'banksia-home-test-'))
  tempDirs.push(dir)
  return dir
}

async function makeRepo (root) {
  const repo = path.join(root, 'repo')
  await fs.mkdir(path.join(repo, 'dist', 'spa'), { recursive: true })
  await fs.writeFile(path.join(repo, 'dist', 'spa', 'index.html'), '<!doctype html>\n')
  await fs.cp(path.join(REPO_ROOT, 'deploy', 'nginx'), path.join(repo, 'deploy', 'nginx'), { recursive: true })
  await fs.copyFile(path.join(REPO_ROOT, 'jsconfig.json'), path.join(repo, 'jsconfig.json'))
  return repo
}

function createStream () {
  let text = ''
  return {
    write (chunk) { text += String(chunk) },
    read () { return text }
  }
}

function envValue (text, key) {
  const prefix = `${key}=`
  const line = String(text).split('\n').find(item => item.startsWith(prefix))
  return line === undefined ? undefined : line.slice(prefix.length)
}

async function readConfig (home) {
  return JSON.parse(await fs.readFile(path.join(home, '.banksia-home.json'), 'utf8'))
}

async function writeConfig (home, config) {
  await fs.writeFile(path.join(home, '.banksia-home.json'), JSON.stringify(config, null, 2) + '\n')
}

const okExec = async () => ({ ok: true, status: 0, stdout: '', stderr: '' })

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(tempDirs.splice(0).map(dir => fs.rm(dir, { recursive: true, force: true })))
})

describe('banksia-home CLI', () => {
  it('parses arguments deterministically and rejects malformed flags', () => {
    expect(parseArgs([])).toEqual({ command: 'help', options: {} })
    expect(parseArgs(['init', '--dir', '/tmp/home', '--domain=example.com', '--with-analytics', '--no-interactive'])).toEqual({
      command: 'init',
      options: { dir: '/tmp/home', domain: 'example.com', withAnalytics: true, noInteractive: true }
    })
    expect(parseArgs(['init', '--seller', 'alice-seller'])).toEqual({
      command: 'init',
      options: { seller: 'alice-seller' }
    })
    expect(parseArgs(['backup', '--dir', '/tmp/home', '--out', '/tmp/backup.tar.gz'])).toEqual({
      command: 'backup',
      options: { dir: '/tmp/home', out: '/tmp/backup.tar.gz' }
    })
    expect(() => parseArgs(['unknown'])).toThrow(/Unknown command/)
    expect(() => parseArgs(['init', '--domain'])).toThrow(/requires a value/)
    expect(() => parseArgs(['init', '--with-analytics=yes'])).toThrow(/does not take a value/)
    expect(() => parseArgs(['init', '--bogus'])).toThrow(/Unknown flag/)
  })

  it('init writes config, 0600 env, compose and nginx without printing secrets', async () => {
    const root = await makeTemp()
    const repo = await makeRepo(root)
    const home = path.join(root, 'home')
    const out = createStream()
    const err = createStream()
    const code = await runCli(
      ['init', '--dir', home, '--domain', 'Example.COM', '--blog-domain', 'blogs.example.com', '--origin', 'https://example.com', '--with-analytics', '--with-entitlements', '--seller', 'Alice-Seller', '--no-interactive'],
      { cwd: root, repoRoot: repo, stdout: out, stderr: err, now: new Date('2026-02-03T04:05:06Z') }
    )

    expect(code).toBe(0)
    expect(err.read()).toBe('')

    const config = await readConfig(home)
    expect(config).toMatchObject({
      version: 1,
      domain: 'example.com',
      blogDomain: 'blogs.example.com',
      origin: 'https://example.com',
      generatedAt: '2026-02-03T04:05:06.000Z',
      backupDir: 'backups',
      repoRoot: repo
    })
    expect(config.components).toEqual({ origin: true, metadata: true, analytics: true, entitlements: true, relayPortal: false })
    expect(config.ports).toEqual({ http: 8080, metadata: 8790, analytics: 8787, entitlements: 8786, relayPortal: 8792 })

    const envPath = path.join(home, '.env')
    expect((await fs.stat(envPath)).mode & 0o777).toBe(0o600)
    const envText = await fs.readFile(envPath, 'utf8')
    const analyticsToken = envValue(envText, 'ANALYTICS_ADMIN_TOKEN')
    const entitlementsToken = envValue(envText, 'ENTITLEMENTS_ADMIN_TOKEN')
    expect(analyticsToken).toMatch(/^[a-f0-9]{64}$/)
    expect(entitlementsToken).toMatch(/^[a-f0-9]{64}$/)
    expect(analyticsToken).not.toBe(entitlementsToken)
    expect(envValue(envText, 'ENTITLEMENTS_SELLER')).toBe('alice-seller')
    expect(out.read()).not.toContain(analyticsToken)
    expect(out.read()).not.toContain(entitlementsToken)

    const compose = await fs.readFile(path.join(home, 'docker-compose.yml'), 'utf8')
    expect(compose).toContain('  origin:')
    expect(compose).toContain('  metadata:')
    expect(compose).toContain('  analytics:')
    expect(compose).toContain('  entitlements:')
    expect(compose).toContain('127.0.0.1:8080:8080')

    const nginx = await fs.readFile(path.join(home, 'nginx', 'conf.d', 'banksia.io.conf'), 'utf8')
    expect(nginx).toContain('listen 8080;')
    expect(nginx).toContain('root /usr/share/nginx/html;')
    expect(nginx).toContain('server_name example.com www.example.com;')
    expect(nginx).not.toContain('listen 127.0.0.1:443')
    expect(nginx).not.toContain('listen 80;')
    for (const name of ['origin.Dockerfile', 'analytics.Dockerfile', 'entitlements.Dockerfile']) {
      const dockerfile = await fs.readFile(path.join(home, 'build', name), 'utf8')
      expect(dockerfile).toContain('COPY jsconfig.json ./jsconfig.json')
    }
    const analyticsSnippet = await fs.readFile(path.join(home, 'nginx', 'snippets', 'banksia-analytics-api.conf'), 'utf8')
    expect(analyticsSnippet).toContain('proxy_pass http://analytics:8787;')
    expect(analyticsSnippet).not.toMatch(/proxy_pass\s+http:\/\/127\.0\.0\.1/)
    const entitlementsSnippet = await fs.readFile(path.join(home, 'nginx', 'snippets', 'banksia-entitlements-api.conf'), 'utf8')
    expect(entitlementsSnippet).toContain('proxy_pass http://entitlements:8786;')
    expect(entitlementsSnippet).not.toMatch(/proxy_pass\s+http:\/\/127\.0\.0\.1/)
    const customDomainsSnippet = await fs.readFile(path.join(home, 'nginx', 'snippets', 'banksia-custom-domains-api.conf'), 'utf8')
    expect(customDomainsSnippet).toContain('return 404;')
    expect(customDomainsSnippet).not.toContain('proxy_pass')
    for (const name of ['banksia-security-headers.conf', 'banksia-custom-domain-headers.conf']) {
      const headers = await fs.readFile(path.join(home, 'nginx', 'snippets', name), 'utf8')
      expect(headers).toContain('https://example.com/csp-report')
      expect(headers).not.toContain('https://banksia.io/csp-report')
    }
  })

  it('copies the repository jsconfig so bun build resolves src aliases', async () => {
    const root = await makeTemp()
    const repo = await makeRepo(root)
    const home = path.join(root, 'home')
    await initHome({ cwd: root, dir: home, repoRoot: repo, withAnalytics: true, withEntitlements: true, seller: 'alice' })
    expect(await fs.readFile(path.join(repo, 'jsconfig.json'), 'utf8').catch(() => null)).not.toBeNull()
    for (const name of ['origin.Dockerfile', 'analytics.Dockerfile', 'entitlements.Dockerfile']) {
      const dockerfile = await fs.readFile(path.join(home, 'build', name), 'utf8')
      expect(dockerfile).toContain('COPY jsconfig.json ./jsconfig.json')
    }
    const fixture = path.join(root, 'alias-fixture')
    await fs.mkdir(path.join(fixture, 'src'), { recursive: true })
    await fs.writeFile(path.join(fixture, 'src', 'value.js'), 'export const value = 42\n')
    await fs.writeFile(path.join(fixture, 'entry.js'), "import { value } from 'src/value.js'\nconsole.log(value)\n")
    await fs.copyFile(path.join(REPO_ROOT, 'jsconfig.json'), path.join(fixture, 'jsconfig.json'))
    execFileSync('bun', ['build', 'entry.js', '--target=node', '--outfile=out.js'], { cwd: fixture, stdio: 'pipe' })
    expect(await fs.readFile(path.join(fixture, 'out.js'), 'utf8')).toContain('42')
  })

  it('renders explicit 404s for disabled or unavailable API services', async () => {
    const root = await makeTemp()
    const repo = await makeRepo(root)
    const home = path.join(root, 'home')
    await initHome({ cwd: root, dir: home, repoRoot: repo, domain: 'example.com' })
    for (const name of ['banksia-analytics-api.conf', 'banksia-entitlements-api.conf', 'banksia-custom-domains-api.conf']) {
      const snippet = await fs.readFile(path.join(home, 'nginx', 'snippets', name), 'utf8')
      expect(snippet).toContain('return 404;')
      expect(snippet).not.toContain('proxy_pass')
      expect(snippet).not.toContain('127.0.0.1')
    }
  })

  it('requires an operator-provided entitlements seller and never defaults to banksia-io', async () => {
    const root = await makeTemp()
    const repo = await makeRepo(root)
    const missing = path.join(root, 'missing')
    await expect(initHome({ cwd: root, dir: missing, repoRoot: repo, withEntitlements: true })).rejects.toThrow(/ENTITLEMENTS_SELLER is required.*--seller/)
    expect(await fs.stat(missing).catch(() => null)).toBeNull()
    await expect(initHome({ cwd: root, dir: path.join(root, 'bad-seller'), repoRoot: repo, withEntitlements: true, seller: 'bad seller' })).rejects.toThrow(/Hive account name/)

    const home = path.join(root, 'home')
    await initHome({ cwd: root, dir: home, repoRoot: repo, withEntitlements: true, seller: 'Alice-Seller' })
    const envPath = path.join(home, '.env')
    expect(envValue(await fs.readFile(envPath, 'utf8'), 'ENTITLEMENTS_SELLER')).toBe('alice-seller')

    const envWithoutSeller = (await fs.readFile(envPath, 'utf8')).split('\n').filter(line => !line.startsWith('ENTITLEMENTS_SELLER=')).join('\n')
    await fs.writeFile(envPath, envWithoutSeller)
    const composeBefore = await fs.readFile(path.join(home, 'docker-compose.yml'), 'utf8')
    const nginxBefore = await fs.readFile(path.join(home, 'nginx', 'conf.d', 'banksia.io.conf'), 'utf8')
    await expect(renderHomeBundle({ cwd: root, dir: home, repoRoot: repo })).rejects.toThrow(/ENTITLEMENTS_SELLER is required/)
    expect(await fs.readFile(envPath, 'utf8')).toBe(envWithoutSeller)
    expect(await fs.readFile(path.join(home, 'docker-compose.yml'), 'utf8')).toBe(composeBefore)
    expect(await fs.readFile(path.join(home, 'nginx', 'conf.d', 'banksia.io.conf'), 'utf8')).toBe(nginxBefore)
  })

  it('records optional components and keeps the separate relay portal out of compose', async () => {
    const root = await makeTemp()
    const repo = await makeRepo(root)
    const home = path.join(root, 'home')
    await initHome({ cwd: root, dir: home, repoRoot: repo, domain: 'example.com', withAnalytics: true, withRelayPortal: true })

    const config = await readConfig(home)
    expect(config.components).toMatchObject({ origin: true, metadata: true, analytics: true, entitlements: false, relayPortal: true })

    const compose = await fs.readFile(path.join(home, 'docker-compose.yml'), 'utf8')
    expect(compose).toContain('  analytics:')
    expect(compose).not.toContain('  entitlements:')
    expect(compose).not.toMatch(/^ {2}relay:/m)

    const note = await fs.readFile(path.join(home, 'notes', 'relay-portal.txt'), 'utf8')
    expect(note).toContain('banksia-vault-relay')
    expect(await fs.readFile(path.join(home, '.env'), 'utf8')).toContain('REQUIRED OPERATOR INPUT')

    const report = await doctorHome({ dir: home, exec: okExec, isPortFree: async () => true })
    const relayRow = report.rows.find(row => row.name === 'relay portal')
    expect(relayRow).toMatchObject({ level: 'warn' })
    expect(report.exitCode).toBe(0)
  })

  it('refuses to overwrite an existing home without --force and preserves secrets with --force', async () => {
    const root = await makeTemp()
    const repo = await makeRepo(root)
    const home = path.join(root, 'home')
    await initHome({ cwd: root, dir: home, repoRoot: repo, domain: 'first.example', withAnalytics: true })
    const envPath = path.join(home, '.env')
    const token = envValue(await fs.readFile(envPath, 'utf8'), 'ANALYTICS_ADMIN_TOKEN')

    const out = createStream()
    const err = createStream()
    const refused = await runCli(['init', '--dir', home, '--domain', 'second.example', '--no-interactive'], {
      cwd: root,
      repoRoot: repo,
      stdout: out,
      stderr: err
    })
    expect(refused).toBe(1)
    expect(err.read()).toContain('Refusing to overwrite')
    expect(err.read()).not.toContain(token)
    expect((await readConfig(home)).domain).toBe('first.example')

    const forcedOut = createStream()
    const forcedErr = createStream()
    const forced = await runCli(['init', '--dir', home, '--domain', 'second.example', '--with-analytics', '--force'], {
      cwd: root,
      repoRoot: repo,
      stdout: forcedOut,
      stderr: forcedErr
    })
    expect(forced).toBe(0)
    expect(forcedErr.read()).toBe('')
    expect((await readConfig(home)).domain).toBe('second.example')
    const newEnv = await fs.readFile(envPath, 'utf8')
    expect(envValue(newEnv, 'ANALYTICS_ADMIN_TOKEN')).toBe(token)
    expect(newEnv).toContain('BANKSIA_HOME_DOMAIN=second.example')
    expect((await fs.stat(envPath)).mode & 0o777).toBe(0o600)
    expect(forcedOut.read()).not.toContain(token)
  })

  it('validates domains, origins, ports and malformed config', async () => {
    const root = await makeTemp()
    const repo = await makeRepo(root)
    const cases = [
      [{ domain: 'bad domain' }, /bare hostname/],
      [{ domain: 'https://example.com' }, /bare hostname/],
      [{ domain: 'not-a-domain' }, /not a valid hostname/],
      [{ domain: 'example.com', origin: 'https://example.com/path' }, /must not include a path/],
      [{ domain: 'example.com', origin: 'https://user:pass@example.com' }, /must not include credentials/],
      [{ domain: 'example.com', origin: 'ftp://example.com' }, /must be http:\/\/ or https:\/\//]
    ]

    for (const [index, [options, pattern]] of cases.entries()) {
      const dir = path.join(root, `invalid-${index}`)
      await expect(initHome({ cwd: root, dir, repoRoot: repo, ...options })).rejects.toThrow(pattern)
      await expect(fs.access(path.join(dir, '.banksia-home.json'))).rejects.toThrow()
    }

    const home = path.join(root, 'home')
    await initHome({ cwd: root, dir: home, repoRoot: repo, domain: 'example.com' })
    const configPath = path.join(home, '.banksia-home.json')
    const config = await readConfig(home)
    config.ports.http = 70000
    await writeConfig(home, config)
    await expect(renderHomeBundle({ cwd: root, dir: home, repoRoot: repo })).rejects.toThrow(/port between 1 and 65535/)

    const renderOut = createStream()
    const renderErr = createStream()
    expect(await runCli(['render', '--dir', home], { cwd: root, repoRoot: repo, stdout: renderOut, stderr: renderErr })).toBe(1)
    expect(renderErr.read()).toContain('port between 1 and 65535')

    await fs.writeFile(configPath, '{not-json')
    const report = await doctorHome({ dir: home, exec: okExec, isPortFree: async () => true })
    expect(report.exitCode).toBe(1)
    const configRow = report.rows.find(row => row.name === 'config')
    expect(configRow.level).toBe('fail')
    expect(configRow.detail).toContain('Cannot parse')
  })

  it('render preserves existing secrets and operator values, and generates added service secrets', async () => {
    const root = await makeTemp()
    const repo = await makeRepo(root)
    const home = path.join(root, 'home')
    await initHome({ cwd: root, dir: home, repoRoot: repo, domain: 'example.com', withAnalytics: true })
    const envPath = path.join(home, '.env')
    const originalEnv = await fs.readFile(envPath, 'utf8')
    const token = envValue(originalEnv, 'ANALYTICS_ADMIN_TOKEN')
    expect(envValue(originalEnv, 'ENTITLEMENTS_ADMIN_TOKEN')).toBeUndefined()
    await fs.appendFile(envPath, '\nENTITLEMENTS_SELLER=operator-seller\nHIVE_RPC_URLS=https://rpc.example\nCUSTOM_OPERATOR_FLAG=keep-me\n')

    const config = await readConfig(home)
    config.components.entitlements = true
    await writeConfig(home, config)

    const out = createStream()
    const err = createStream()
    const code = await runCli(['render', '--dir', home], { cwd: root, repoRoot: repo, stdout: out, stderr: err })
    expect(code).toBe(0)
    expect(err.read()).toBe('')

    const renderedEnv = await fs.readFile(envPath, 'utf8')
    const entitlementsToken = envValue(renderedEnv, 'ENTITLEMENTS_ADMIN_TOKEN')
    expect(envValue(renderedEnv, 'ANALYTICS_ADMIN_TOKEN')).toBe(token)
    expect(entitlementsToken).toMatch(/^[a-f0-9]{64}$/)
    expect(entitlementsToken).not.toBe(token)
    expect(envValue(renderedEnv, 'ENTITLEMENTS_SELLER')).toBe('operator-seller')
    expect(envValue(renderedEnv, 'HIVE_RPC_URLS')).toBe('https://rpc.example')
    expect(envValue(renderedEnv, 'CUSTOM_OPERATOR_FLAG')).toBe('keep-me')
    expect((await fs.stat(envPath)).mode & 0o777).toBe(0o600)
    expect(out.read()).not.toContain(token)
    expect(out.read()).not.toContain(entitlementsToken)
    const compose = await fs.readFile(path.join(home, 'docker-compose.yml'), 'utf8')
    expect(compose).toContain('  entitlements:')
    expect(compose).toContain('HIVE_RPC_URLS: "${HIVE_RPC_URLS:-}"')
    expect(compose).toMatch(/metadata:[\s\S]*env_file:[\s\S]*\.env/)

    await renderHomeBundle({ cwd: root, dir: home, repoRoot: repo })
    const rerendered = await fs.readFile(envPath, 'utf8')
    expect(envValue(rerendered, 'ANALYTICS_ADMIN_TOKEN')).toBe(token)
    expect(envValue(rerendered, 'ENTITLEMENTS_ADMIN_TOKEN')).toBe(entitlementsToken)
  })

  it('does not overwrite existing outputs when nginx rendering fails', async () => {
    const root = await makeTemp()
    const repo = await makeRepo(root)
    const home = path.join(root, 'home')
    await initHome({ cwd: root, dir: home, repoRoot: repo, domain: 'example.com', withAnalytics: true })
    const envPath = path.join(home, '.env')
    const composePath = path.join(home, 'docker-compose.yml')
    const dockerfilePath = path.join(home, 'build', 'origin.Dockerfile')
    const nginxPath = path.join(home, 'nginx', 'conf.d', 'banksia.io.conf')
    const before = await Promise.all([envPath, composePath, dockerfilePath, nginxPath].map(file => fs.readFile(file, 'utf8')))
    const siteSourcePath = path.join(repo, 'deploy', 'nginx', 'banksia.io.conf')
    const siteSource = await fs.readFile(siteSourcePath, 'utf8')
    await fs.writeFile(siteSourcePath, siteSource.replaceAll('    server_tokens off;', '    # marker removed'))

    await expect(renderHomeBundle({ cwd: root, dir: home, repoRoot: repo })).rejects.toThrow(/missing the expected server_tokens block/)
    const after = await Promise.all([envPath, composePath, dockerfilePath, nginxPath].map(file => fs.readFile(file, 'utf8')))
    expect(after).toEqual(before)
  })

  it('doctor reports healthy checks and probes running services without leaking secrets', async () => {
    const root = await makeTemp()
    const repo = await makeRepo(root)
    const home = path.join(root, 'home')
    await initHome({ cwd: root, dir: home, repoRoot: repo, domain: 'example.com', withAnalytics: true })
    const token = envValue(await fs.readFile(path.join(home, '.env'), 'utf8'), 'ANALYTICS_ADMIN_TOKEN')

    const healthy = await doctorHome({ dir: home, exec: okExec, isPortFree: async () => true })
    expect(healthy.exitCode).toBe(0)
    expect(healthy.rows.filter(row => row.level === 'fail')).toEqual([])
    expect(healthy.rows.find(row => row.name === 'config').level).toBe('pass')
    expect(healthy.rows.find(row => row.name === 'files').level).toBe('pass')
    expect(healthy.rows.find(row => row.name === 'env keys').level).toBe('pass')
    expect(JSON.stringify(healthy.rows)).not.toContain(token)

    const running = await doctorHome({
      dir: home,
      exec: okExec,
      checkRunning: true,
      fetchImpl: async () => ({ ok: true, status: 200 })
    })
    expect(running.exitCode).toBe(0)
    expect(running.rows.filter(row => row.name.startsWith('health ')).map(row => row.name)).toEqual([
      'health origin',
      'health metadata',
      'health analytics'
    ])
    expect(running.rows.some(row => row.name.startsWith('port '))).toBe(false)

    const down = await doctorHome({
      dir: home,
      exec: okExec,
      checkRunning: true,
      fetchImpl: async () => { throw new Error('boom') }
    })
    expect(down.exitCode).toBe(1)
    expect(down.rows.find(row => row.name === 'health origin')).toMatchObject({
      level: 'fail',
      detail: expect.stringContaining('unreachable')
    })
  })

  it('doctor fails on missing env/files, occupied ports and unavailable docker', async () => {
    const root = await makeTemp()
    const repo = await makeRepo(root)
    const home = path.join(root, 'home')
    await initHome({ cwd: root, dir: home, repoRoot: repo, domain: 'example.com', withAnalytics: true })
    await fs.rm(path.join(home, '.env'))
    await fs.rm(path.join(home, 'docker-compose.yml'))

    const failedExec = async () => ({ ok: false, status: 1, stdout: '', stderr: 'not found' })
    const report = await doctorHome({ dir: home, exec: failedExec, isPortFree: async () => false })
    expect(report.exitCode).toBe(1)
    expect(report.rows.find(row => row.name === 'env')).toMatchObject({ level: 'fail' })
    expect(report.rows.find(row => row.name === 'env keys').level).toBe('fail')
    const filesRow = report.rows.find(row => row.name === 'files')
    expect(filesRow.level).toBe('fail')
    expect(filesRow.detail).toContain('docker-compose.yml')
    expect(report.rows.find(row => row.name === 'docker').level).toBe('fail')
    expect(report.rows.find(row => row.name === 'docker compose').level).toBe('fail')
    for (const name of ['origin', 'metadata', 'analytics']) {
      const portRow = report.rows.find(row => row.name === `port ${name}`)
      expect(portRow.level).toBe('fail')
      expect(portRow.detail).toContain('already in use')
    }
  })

  it('doctor flags placeholder required env values without printing them', async () => {
    const root = await makeTemp()
    const repo = await makeRepo(root)
    const home = path.join(root, 'home')
    await initHome({ cwd: root, dir: home, repoRoot: repo, domain: 'example.com', withAnalytics: true })
    const envPath = path.join(home, '.env')
    const envText = (await fs.readFile(envPath, 'utf8')).replace(/^ANALYTICS_ADMIN_TOKEN=.*$/m, 'ANALYTICS_ADMIN_TOKEN=change-me')
    await fs.writeFile(envPath, envText)

    const report = await doctorHome({ dir: home, exec: okExec, isPortFree: async () => true })
    expect(report.exitCode).toBe(1)
    const keysRow = report.rows.find(row => row.name === 'env keys')
    expect(keysRow.level).toBe('fail')
    expect(keysRow.detail).toContain('ANALYTICS_ADMIN_TOKEN')
    expect(keysRow.detail).not.toContain('change-me')
  })

  it('rejects backup directories that overlap backed-up data', async () => {
    const root = await makeTemp()
    const repo = await makeRepo(root)
    const home = path.join(root, 'home')
    await initHome({ cwd: root, dir: home, repoRoot: repo, domain: 'example.com' })
    const valid = await readConfig(home)
    for (const backupDir of ['data', 'data/analytics', '.banksia-home.json', 'nginx']) {
      await writeConfig(home, { ...valid, backupDir })
      await expect(backupHome({ dir: home })).rejects.toThrow(/config\.backupDir .*must not overlap backed-up path/)
      await expect(renderHomeBundle({ cwd: root, dir: home, repoRoot: repo })).rejects.toThrow(/config\.backupDir .*must not overlap backed-up path/)
    }
  })

  it('precreates backup temp files at 0600 and cleans stale temp files', async () => {
    const root = await makeTemp()
    const repo = await makeRepo(root)
    const home = path.join(root, 'home')
    await initHome({ cwd: root, dir: home, repoRoot: repo, domain: 'example.com' })
    const backupDir = path.join(home, 'backups')
    await fs.mkdir(backupDir, { recursive: true, mode: 0o755 })
    await fs.chmod(backupDir, 0o755)
    const stale = path.join(backupDir, '.banksia-home-20200101T000000Z.tar.gz.tmp-99999999-deadbeef')
    const active = path.join(backupDir, `.banksia-home-20200101T000000Z.tar.gz.tmp-${process.pid}-cafebabe`)
    await fs.writeFile(stale, 'stale\n')
    await fs.writeFile(active, 'active\n')

    let tempMode = null
    const backup = await backupHome({
      dir: home,
      now: new Date('2026-01-02T03:04:05Z'),
      exec: async (command, args) => {
        if (command === 'tar' && args[0] === '-czf') {
          tempMode = (await fs.stat(args[1])).mode & 0o777
        }
        return okExec()
      }
    })
    expect(tempMode).toBe(0o600)
    expect((await fs.stat(backup.archive)).mode & 0o777).toBe(0o600)
    expect((await fs.stat(backupDir)).mode & 0o777).toBe(0o700)
    expect(await fs.stat(stale).catch(() => null)).toBeNull()
    expect((await fs.stat(active)).isFile()).toBe(true)
  })

  it('backup and restore round-trip while refusing overwrite without --force', async () => {
    const root = await makeTemp()
    const repo = await makeRepo(root)
    const home = path.join(root, 'home')
    await initHome({ cwd: root, dir: home, repoRoot: repo, domain: 'example.com', withAnalytics: true })
    const token = envValue(await fs.readFile(path.join(home, '.env'), 'utf8'), 'ANALYTICS_ADMIN_TOKEN')
    const dataDir = path.join(home, 'data', 'analytics')
    await fs.mkdir(dataDir, { recursive: true })
    const dataFile = path.join(dataDir, 'events.jsonl')
    await fs.writeFile(dataFile, 'snapshot\n')

    const backup = await backupHome({ dir: home, now: new Date('2026-01-02T03:04:05Z') })
    expect(path.basename(backup.archive)).toBe('banksia-home-20260102T030405Z.tar.gz')
    expect((await fs.stat(path.join(home, 'backups'))).mode & 0o777).toBe(0o700)
    expect((await fs.stat(backup.archive)).mode & 0o777).toBe(0o600)
    expect(backup.manifest).toMatchObject({ version: 1, createdAt: '2026-01-02T03:04:05.000Z' })
    expect(backup.manifest.configHash).toMatch(/^[a-f0-9]{64}$/)
    expect(backup.manifest.files).toContain('.env')
    expect(backup.manifest.files).toContain('data/analytics/events.jsonl')
    expect(JSON.stringify(backup.manifest)).not.toContain(token)
    const archivedManifest = execFileSync('tar', ['-xOzf', backup.archive, 'manifest.json'], { encoding: 'utf8' })
    expect(archivedManifest).not.toContain(token)

    await fs.writeFile(dataFile, 'changed\n')
    await fs.writeFile(path.join(home, 'data', 'extra.txt'), 'extra\n')
    await expect(restoreHome({ dir: home, file: backup.archive })).rejects.toThrow(/Refusing to overwrite/)
    expect(await fs.readFile(dataFile, 'utf8')).toBe('changed\n')

    const restored = await restoreHome({ dir: home, file: backup.archive, force: true })
    expect(restored.restored).toEqual(expect.arrayContaining(['.banksia-home.json', '.env', 'data']))
    expect(await fs.readFile(dataFile, 'utf8')).toBe('snapshot\n')
    expect(envValue(await fs.readFile(path.join(home, '.env'), 'utf8'), 'ANALYTICS_ADMIN_TOKEN')).toBe(token)
    expect((await fs.stat(path.join(home, '.env'))).mode & 0o777).toBe(0o600)
    expect(await fs.stat(path.join(home, 'data', 'extra.txt')).catch(() => null)).toBeNull()
  })

  it('rotates old backups and rolls back to latest or selected backup', async () => {
    const root = await makeTemp()
    const repo = await makeRepo(root)
    const home = path.join(root, 'home')
    await initHome({ cwd: root, dir: home, repoRoot: repo, domain: 'example.com', withAnalytics: true })
    const token = envValue(await fs.readFile(path.join(home, '.env'), 'utf8'), 'ANALYTICS_ADMIN_TOKEN')
    const config = await readConfig(home)
    config.backupKeep = 2
    await writeConfig(home, config)

    const dataFile = path.join(home, 'data', 'state.txt')
    await fs.mkdir(path.dirname(dataFile), { recursive: true })
    await fs.writeFile(dataFile, 'v1\n')
    const first = await backupHome({ dir: home, now: new Date('2026-01-01T00:00:00Z') })
    await fs.writeFile(dataFile, 'v2\n')
    const second = await backupHome({ dir: home, now: new Date('2026-01-02T00:00:00Z') })
    await fs.writeFile(dataFile, 'v3\n')
    const third = await backupHome({ dir: home, now: new Date('2026-01-03T00:00:00Z') })

    const names = (await fs.readdir(path.join(home, 'backups'))).filter(name => name.endsWith('.tar.gz')).sort()
    expect(names).toEqual([path.basename(second.archive), path.basename(third.archive)])
    expect(await fs.stat(first.archive).catch(() => null)).toBeNull()

    await fs.writeFile(dataFile, 'v4\n')
    const selected = await rollbackHome({ dir: home, to: path.basename(second.archive) })
    expect(selected.selectedBackup).toContain(path.basename(second.archive))
    expect(await fs.readFile(dataFile, 'utf8')).toBe('v2\n')
    expect(envValue(await fs.readFile(path.join(home, '.env'), 'utf8'), 'ANALYTICS_ADMIN_TOKEN')).toBe(token)

    await fs.writeFile(dataFile, 'v5\n')
    const latest = await rollbackHome({ dir: home })
    expect(latest.selectedBackup).toContain(path.basename(third.archive))
    expect(await fs.readFile(dataFile, 'utf8')).toBe('v3\n')
  })

  it('keeps the original directory when restore rollback fails', async () => {
    const root = await makeTemp()
    const repo = await makeRepo(root)
    const home = path.join(root, 'home')
    await initHome({ cwd: root, dir: home, repoRoot: repo, domain: 'example.com' })
    const backup = await backupHome({ dir: home, now: new Date('2026-01-02T03:04:05Z') })
    const configPath = path.join(home, '.banksia-home.json')
    const envPath = path.join(home, '.env')
    const originalConfig = await fs.readFile(configPath, 'utf8')
    await fs.writeFile(envPath, 'CHANGED=1\n')

    const originalRename = fs.rename.bind(fs)
    let installFailed = false
    vi.spyOn(fs, 'rename').mockImplementation(async (from, to) => {
      const source = String(from)
      if (!installFailed && source.includes('.banksia-home-restore-') && !source.includes('.banksia-home-restore-old-') && path.basename(source) === '.env') {
        installFailed = true
        throw new Error('injected install failure')
      }
      if (installFailed && source.includes('.banksia-home-restore-old-')) {
        throw new Error('injected rollback failure')
      }
      return originalRename(from, to)
    })

    let failure = null
    try {
      await restoreHome({ dir: home, file: backup.archive, force: true })
    } catch (error) {
      failure = error
    }
    expect(failure).toBeInstanceOf(Error)
    expect(failure.message).toContain('Rollback incomplete; original files kept at')
    const match = failure.message.match(/original files kept at (.*?): /)
    expect(match).not.toBeNull()
    const keptOldDir = match[1]
    expect(await fs.readFile(path.join(keptOldDir, '.banksia-home.json'), 'utf8')).toBe(originalConfig)
    expect(await fs.readFile(path.join(keptOldDir, '.env'), 'utf8')).toBe('CHANGED=1\n')
  })

  it('rejects backup archives containing path traversal', async () => {
    const root = await makeTemp()
    const repo = await makeRepo(root)
    const home = path.join(root, 'home')
    await initHome({ cwd: root, dir: home, repoRoot: repo, domain: 'example.com' })

    const source = path.join(root, 'tar-src')
    await fs.mkdir(path.join(source, 'payload'), { recursive: true })
    await fs.writeFile(path.join(source, 'payload', 'pwn.txt'), 'nope\n')
    const evil = path.join(root, 'evil.tar.gz')
    execFileSync('tar', ['-czf', evil, '--transform=s|^payload|../escape|', '-C', source, 'payload'])

    const outside = path.join(root, 'escape')
    await expect(restoreHome({ dir: home, file: evil, force: true })).rejects.toThrow(/escapes the target directory/)
    expect(await fs.stat(outside).catch(() => null)).toBeNull()
  })

  it('status reports summary and backup count without printing secrets', async () => {
    const root = await makeTemp()
    const repo = await makeRepo(root)
    const home = path.join(root, 'home')
    await initHome({ cwd: root, dir: home, repoRoot: repo, domain: 'example.com', withAnalytics: true, withEntitlements: true, seller: 'alice-seller' })
    const envText = await fs.readFile(path.join(home, '.env'), 'utf8')
    const analyticsToken = envValue(envText, 'ANALYTICS_ADMIN_TOKEN')
    const entitlementsToken = envValue(envText, 'ENTITLEMENTS_ADMIN_TOKEN')
    await backupHome({ dir: home, now: new Date('2026-01-02T03:04:05Z') })

    const out = createStream()
    const err = createStream()
    const code = await runCli(['status', '--dir', home], { cwd: root, repoRoot: repo, stdout: out, stderr: err })
    expect(code).toBe(0)
    expect(err.read()).toBe('')
    const output = out.read()
    expect(output).toContain('domain: example.com')
    expect(output).toContain('components: origin, metadata, analytics, entitlements')
    expect(output).toContain('backups: 1')
    expect(output).toContain('banksia-home-20260102T030405Z.tar.gz')
    expect(output).not.toContain(analyticsToken)
    expect(output).not.toContain(entitlementsToken)

    const summary = await statusHome({ dir: home })
    expect(summary.backups).toMatchObject({ count: 1, latest: 'banksia-home-20260102T030405Z.tar.gz' })
    expect(summary.files).toEqual({ config: true, env: true, compose: true })
  })

  it('up never auto-initialises and dry-run or exec use compose without destructive actions', async () => {
    const root = await makeTemp()
    const repo = await makeRepo(root)
    const missing = path.join(root, 'missing')
    const calls = []
    const out = createStream()
    const err = createStream()
    const code = await runCli(['up', '--dir', missing], {
      cwd: root,
      stdout: out,
      stderr: err,
      exec: async (...args) => {
        calls.push(args)
        return { ok: true, status: 0, stdout: '', stderr: '' }
      }
    })
    expect(code).toBe(1)
    expect(err.read()).toContain('Config not found')
    expect(calls).toEqual([])
    expect(await fs.stat(missing).catch(() => null)).toBeNull()

    const home = path.join(root, 'home')
    await initHome({ cwd: root, dir: home, repoRoot: repo, domain: 'example.com' })
    const dryOut = createStream()
    const dryErr = createStream()
    const dry = await runCli(['up', '--dir', home, '--dry-run'], {
      cwd: root,
      stdout: dryOut,
      stderr: dryErr,
      exec: async (...args) => {
        calls.push(args)
        return { ok: true, status: 0, stdout: '', stderr: '' }
      }
    })
    expect(dry).toBe(0)
    expect(dryOut.read()).toContain('docker compose up -d')
    expect(calls).toEqual([])

    const upOut = createStream()
    const upErr = createStream()
    const up = await runCli(['up', '--dir', home], {
      cwd: root,
      stdout: upOut,
      stderr: upErr,
      exec: async (command, args, options) => {
        calls.push({ command, args, options })
        return { ok: true, status: 0, stdout: 'started\n', stderr: '' }
      }
    })
    expect(up).toBe(0)
    expect(calls).toHaveLength(1)
    expect(calls[0].command).toBe('docker')
    expect(calls[0].args).toEqual(['compose', 'up', '-d'])
    expect(calls[0].options.cwd).toBe(home)
    expect(upOut.read()).toContain('started')
    expect(upErr.read()).toBe('')
  })
})
