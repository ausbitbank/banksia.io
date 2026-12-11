// Reader-side Vault orchestration (banksia.vault@1).
//
// The pure functions here turn a public bulletin and a post's `banksia_vault`
// metadata into plaintext, or into a typed, UI-safe failure. The implementation
// is split into bulletin state, grant/unlock orchestration and status helpers;
// this facade keeps the existing import path stable.

export * from './vaultBulletinState'
export * from './vaultGrantUnlock'
export * from './vaultStatusText'
export * from './vaultUnlockStatus'
