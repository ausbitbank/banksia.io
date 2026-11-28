/**
 * Open the global Hive sign-in menu from any surface.
 *
 * `userLogin.vue` owns the menu and listens for this event, so a page can ask
 * the reader to sign in without importing the wallet/signing stack.
 */
export function openLogin () {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent('banksia:open-login'))
}
