// Canonical links for the optional Banksia Vault relay.
//
// Keep these in one place so the creator dashboard, docs and future agents all
// point at the same open-source repository.

export const VAULT_RELAY_REPO_URL = 'https://github.com/ausbitbank/banksia-vault-relay'
// The ausbitbank managed relay. A custom provider publishes its own portal in
// the relay account's on-chain status, which takes precedence over this value.
export const VAULT_RELAY_DEFAULT_PORTAL = 'https://relay.ausbit.dev'
export const VAULT_RELAY_OPS_URL = VAULT_RELAY_REPO_URL + '/blob/main/docs/OPERATIONS.md'
export const VAULT_RELAY_INTEGRATION_URL = VAULT_RELAY_REPO_URL + '/blob/main/docs/INTEGRATION.md'
