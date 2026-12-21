// UI-safe Vault status messages.

export function vaultStatusMessage (code) {
  switch (code) {
    case 'no-key':
      return 'Subscribe to read the rest of this post.'
    case 'payment-pending':
    case 'no-entry':
      return 'No active membership found on this device yet. If you just paid, access can take a minute.'
    case 'device-pending':
      return 'Waiting for the creator to grant this device.'
    case 'expired':
      return 'Your membership ended. Renew to keep reading.'
    case 'bulletin':
      return 'Could not verify your membership. Try again.'
    case 'offline':
      return 'You appear to be offline. Reconnect and try again.'
    case 'signature':
      return 'This grant could not be verified.'
    case 'tampered':
      return 'This content could not be unlocked.'
    case 'wrong-key':
      return 'This reader key cannot unlock this post. Use the device you subscribed with, or restore access.'
    case 'unsupported':
      return 'This browser cannot unlock Vault.'
    case 'reader-locked':
      return 'Unlock this device key with its passkey to read the full post.'
    case 'no-plan':
      return 'The membership plan could not be loaded. Try again later.'
    case 'unlocked':
      return 'Members-only content unlocked.'
    case 'locked':
    default:
      return 'This content is for members.'
  }
}
