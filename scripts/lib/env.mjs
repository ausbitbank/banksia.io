// Load operator settings and secrets for scripts.
//
// Two files are read, in order. Node's loadEnvFile keeps variables that are
// already set, so the first file wins and an explicit environment variable
// still beats both:
//   1. BANKSIA_ENV_FILE (a host-local 600-mode secrets file, if set)
//   2. the repo-local .env (gitignored; .env.example documents the keys)
//
// This lets secrets live outside a shared repo mount while deployment
// settings such as REMOTE and CUSTOM_DOMAIN_INGRESS_IPV4 stay in .env.

import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const repoFile = resolve(import.meta.dirname, '..', '..', '.env')
const overrideFile = process.env.BANKSIA_ENV_FILE || ''

for (const file of [overrideFile, repoFile]) {
  if (!file || !existsSync(file)) continue
  try {
    process.loadEnvFile(file)
  } catch (error) {
    console.warn('env: could not load ' + file + ': ' + error.message)
  }
}
