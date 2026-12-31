import { ignoreError } from 'src/utils/bestEffort'

function redirectDiscontinuedSort (to) {
  if (String(to.params.sortMethod || '').toLowerCase() !== 'promoted') return true
  if (to.name === 'community-sorted') {
    return { name: 'community', params: { username: to.params.username }, query: to.query }
  }
  if (to.params.tag) {
    return { name: 'trending', params: { tag: to.params.tag }, query: to.query }
  }
  return { name: 'browse', query: to.query }
}

// /profile means "my profile" to most readers. Use the remembered session
// when there is one, otherwise send them to the newcomer guide.
function signedInProfile () {
  try {
    const raw = sessionStorage.getItem('loggedInUser') || ''
    const username = String(raw).replace(/^__q_strn\|/, '').trim().toLowerCase()
    if (/^[a-z][a-z0-9.-]{2,15}$/.test(username)) return '/@' + username
  } catch { ignoreError() }
  return { name: 'start' }
}

const routes = [
  {
    path: '/',
    component: () => import('layouts/MainLayout.vue'),
    children: [
      { path: '', name: 'home', component: () => import('pages/index.vue') },
      { path: 'start', name: 'start', component: () => import('pages/start.vue') },
      { path: 'welcome', redirect: { name: 'start' } },
      { path: 'faq', redirect: { name: 'start' } },
      { path: 'help', redirect: { name: 'start' } },
      { path: 'login', redirect: { name: 'start', hash: '#signing-in' } },
      { path: 'signin', redirect: { name: 'start', hash: '#signing-in' } },
      { path: 'signup', redirect: { name: 'join' } },
      { path: 'register', redirect: { name: 'join' } },
      { path: 'dashboard', redirect: { name: 'home' } },
      { path: 'explore', redirect: { name: 'created' } },
      { path: 'discover', redirect: { name: 'front' } },
      { path: 'blog', redirect: { name: 'blogs' } },
      { path: 'profile', redirect: signedInProfile },
      { path: 'u/:username', redirect: to => ({ path: '/@' + to.params.username, query: to.query, hash: to.hash }) },
      { path: 'user/:username', redirect: to => ({ path: '/@' + to.params.username, query: to.query, hash: to.hash }) },
      { path: 'profile/:username', redirect: to => ({ path: '/@' + to.params.username, query: to.query, hash: to.hash }) },
      { path: 'privacy', name: 'privacy', component: () => import('pages/privacy.vue') },
      { path: 'terms', name: 'terms', component: () => import('pages/terms.vue') },
      { path: 'wallet', name: 'wallet-index', component: () => import('pages/walletIndex.vue') },
      { path: 'guard', name: 'signing-guard', component: () => import('pages/guard.vue') },
      { path: 'security/approvals', name: 'passkey-approvals', component: () => import('pages/passkeyApprovals.vue') },
      { path: 'devices', name: 'device-trust', component: () => import('pages/devices.vue') },
      { path: 'kit', name: 'banksia-kit', component: () => import('pages/kit.vue') },
      { path: 'drafts/rooms', name: 'draft-rooms', component: () => import('pages/draftRooms.vue') },
      { path: 'studio/media', name: 'media-vault', component: () => import('pages/mediaVault.vue') },
      { path: 'portfolio/ledger', name: 'portfolio-ledger', component: () => import('pages/basis.vue') },
      { path: 'treasury', name: 'treasury-desk', component: () => import('pages/treasury.vue') },
      { path: 'payout-studio', name: 'payout-studio', component: () => import('pages/payoutStudio.vue') },
      { path: 'wire', name: 'wire', component: () => import('pages/wire.vue') },
      { path: 'recipes', name: 'recipes', component: () => import('pages/recipes.vue') },
      { path: 'actions/review', name: 'action-review', component: () => import('pages/actionReview.vue') },
      { path: 'developers/actions', name: 'action-builder', component: () => import('pages/actionBuilder.vue') },
      { path: 'developers/embed', name: 'embed-builder', component: () => import('pages/embedBuilder.vue') },
      { path: 'developers/query', name: 'query-studio', component: () => import('pages/queryStudio.vue') },
      { path: 'nfts', name: 'nfts', component: () => import('pages/nfts.vue') },
      { path: 'nfts/:creator/:symbol', name: 'nft-collection', component: () => import('pages/nftCollection.vue') },
      { path: '@:username/nfts', name: 'account-nfts', component: () => import('pages/accountNfts.vue') },
      { path: '@:username', name: 'account', component: () => import('pages/account.vue') },
      { path: '@:username/wallet/:token', name: 'wallet-token', component: () => import('pages/token.vue') },
      { path: '@:username/wallet', name: 'wallet', component: () => import('pages/walletGate.vue'), meta: { preload: () => import('pages/wallet.vue') } },
      { path: 'lightning', name: 'lightning', component: () => import('pages/lightning.vue') },
      { path: 'pay', name: 'pay', component: () => import('pages/pay.vue') },
      { path: 'subscribe', name: 'vault-subscribe', component: () => import('pages/subscribe.vue') },
      { path: 'subscriptions', name: 'vault-subscriptions', component: () => import('pages/subscriptions.vue') },
      { path: 'settings/blog/vault', name: 'blog-vault-dashboard', component: () => import('pages/blogVault.vue') },
      { path: 'cart', name: 'cart', component: () => import('pages/cart.vue') },
      { path: 'checkout', name: 'checkout', component: () => import('pages/checkout.vue') },
      { path: 'orders', name: 'orders', component: () => import('pages/orders.vue') },
      { path: 'seller', name: 'seller', component: () => import('pages/seller.vue') },
      { path: 'review', name: 'shop-review', component: () => import('pages/shopReview.vue') },
      { path: '@:account/lightning', name: 'account-lightning', component: () => import('pages/lightning.vue') },
      { path: '@:account/pos', name: 'account-pos', component: () => import('pages/pos.vue') },
      { path: '@:account/till', name: 'account-till', component: () => import('pages/till.vue') },
      { path: '@:username/delegations', name: 'account-delegations', component: () => import('pages/delegations.vue') },
      { path: '@:username/upvotes', name: 'account-upvotes', component: () => import('pages/votes.vue'), props: { kind: 'up' } },
      { path: '@:username/downvotes', name: 'account-downvotes', component: () => import('pages/votes.vue'), props: { kind: 'down' } },
      { path: '@:username/transfers', name: 'wallet-transfers', component: () => import('pages/wallet.vue') },
      { path: 'account/@:username', name: 'account-alias', component: () => import('pages/account.vue') },
      { path: '@:account/followers', name: 'followers', component: () => import('pages/connections.vue') },
      { path: '@:account/following', name: 'following', component: () => import('pages/connections.vue') },
      { path: '@:account/posts', name: 'account-posts', component: () => import('pages/browse.vue') },
      { path: '@:account/blog', name: 'account-blog', component: () => import('pages/browse.vue') },
      { path: '@:account/feed', name: 'account-feed', component: () => import('pages/browse.vue') },
      { path: '@:account/replies', name: 'account-replies', component: () => import('pages/browse.vue') },
      { path: '@:account/comments', name: 'account-comments', component: () => import('pages/browse.vue') },
      { path: '@:account/tip', name: 'account-tip', component: () => import('pages/tip.vue') },
      { path: '@:account/communities', name: 'account-communities', component: () => import('pages/communities.vue') },
      { path: '@:username/wrapped/:year?', name: 'account-wrapped', component: () => import('pages/wrapped.vue') },
      { path: '@:username/vibe', name: 'account-vibe', component: () => import('pages/vibe.vue') },
      { path: 'wrapped', name: 'wrapped-index', component: () => import('pages/wrappedIndex.vue') },
      { path: 'share', name: 'share', component: () => import('pages/share.vue') },
      { path: 'margin-notes', name: 'margin-notes-index', component: () => import('pages/marginNotes.vue') },
      { path: '@:author/:permlink/notes', name: 'margin-notes', component: () => import('pages/marginNotes.vue') },
      { path: '@:author/:permlink/revisions', name: 'post-revisions', component: () => import('pages/revisions.vue') },
      { path: '@:author/:permlink/v/:version', name: 'post-revision', component: () => import('pages/post.vue') },
      { path: '@:author/:permlink', name: 'post', component: () => import('pages/post.vue') },
      { path: ':tag/@:author/:permlink', name: 'post-tagged', component: () => import('pages/post.vue') },
      { path: 'block/:blockNum', name: 'block', redirect: to => ({ name: 'block-short', params: { blockNum: to.params.blockNum }, query: to.query, hash: to.hash }) },
      { path: 'b/:blockNum', name: 'block-short', component: () => import('pages/block.vue') },
      { path: 'blocks', name: 'blocks', component: () => import('pages/blocks.vue') },
      { path: 'tx/:txId', name: 'tx', component: () => import('pages/tx.vue') },
      { path: 'nodes', name: 'nodes', component: () => import('pages/nodes.vue') },
      { path: 'magi', name: 'magi', component: () => import('pages/magi.vue') },
      { path: 'witnesses', name: 'witnesses', component: () => import('pages/witnesses.vue') },
      { path: 'witness', name: 'witness', component: () => import('pages/witness.vue') },
      { path: 'witness/:username', name: 'witness-public', component: () => import('pages/witnessPublic.vue') },
      { path: 'recovery', name: 'recovery', component: () => import('pages/recovery.vue') },
      { path: 'recovery/request', name: 'recovery-request', component: () => import('pages/recovery.vue') },
      { path: 'recovery/@:username', name: 'recovery-account', component: () => import('pages/recovery.vue') },
      { path: 'settings/recovery', redirect: { name: 'recovery' } },
      { path: 'market', name: 'market', component: () => import('pages/marketGate.vue'), meta: { preload: () => import('pages/market.vue') } },
      { path: 'markets', name: 'markets', component: () => import('pages/markets.vue') },
      { path: 'swap', name: 'swap', component: () => import('pages/swap.vue') },
      { path: 'hbd', name: 'hbd', component: () => import('pages/hbd.vue') },
      { path: 'health', name: 'health', component: () => import('pages/health.vue') },
      // /browse and /created render the same "new posts" page. Keep the old
      // URL working but make /created the single canonical surface.
      { path: 'browse', name: 'browse', redirect: to => ({ name: 'created', query: to.query, hash: to.hash }) },
      { path: 'saved', name: 'saved', component: () => import('pages/saved.vue') },
      { path: 'search/:type(accounts|posts|tags|communities|blocks|transactions|proposals|witnesses)?/:term?', name: 'search', component: () => import('pages/searchGate.vue'), meta: { preload: () => import('pages/search.vue') } },
      { path: 'browse/:sortMethod/:tag?', name: 'browse-sorted', component: () => import('pages/browse.vue'), beforeEnter: redirectDiscontinuedSort },
      { path: 'trending/:tag?', name: 'trending', component: () => import('pages/browse.vue'), props: { defaultSort: 'trending' } },
      { path: 'front', name: 'front', component: () => import('pages/front.vue') },
      { path: 'created/:tag?', name: 'created', component: () => import('pages/browse.vue'), props: { defaultSort: 'created' } },
      { path: 'hot/:tag?', name: 'hot', component: () => import('pages/browse.vue'), props: { defaultSort: 'hot' } },
      { path: 'payout/:tag?', name: 'payout', component: () => import('pages/browse.vue'), props: { defaultSort: 'payout' } },
      { path: 'payout_comments/:tag?', name: 'payout-comments', component: () => import('pages/browse.vue'), props: { defaultSort: 'payout_comments' } },
      { path: 'muted/:tag?', name: 'muted', component: () => import('pages/browse.vue'), props: { defaultSort: 'muted' } },
      { path: 'proposals', name: 'proposals', component: () => import('pages/proposals.vue') },
      { path: 'dao', name: 'dao', component: () => import('pages/proposals.vue') },
      { path: 'proposals/:proposalId', name: 'proposal-detail', component: () => import('pages/proposal.vue') },
      { path: 'hbdstabilizer', name: 'hbdstabilizer', component: () => import('pages/hbdstabilizer.vue') },
      { path: 'compose/:draftId?', name: 'compose', component: () => import('pages/composeGate.vue'), meta: { preload: () => import('pages/compose.vue') } },
      { path: 'drafts', redirect: { name: 'compose' } },
      { path: 'join', name: 'join', component: () => import('pages/join.vue') },
      { path: 'join/keys', name: 'join-keys', component: () => import('pages/joinKeys.vue') },
      { path: 'join/hivedex', name: 'join-hivedex', component: () => import('pages/hivedexSignup.vue') },
      { path: 'join/claim-status', name: 'claim-status', component: () => import('pages/claimStatus.vue') },
      { path: 'create/claim', name: 'claim-account', component: () => import('pages/claimAccount.vue') },
      { path: 'create/batch', name: 'batch-create', component: () => import('pages/batchCreate.vue') },
      { path: 'create', name: 'create', component: () => import('pages/create.vue') },
      {
        path: 'customise',
        component: () => import('pages/customise.vue'),
        children: [
          { path: '', redirect: '/customise/appearance' },
          { path: 'appearance', name: 'customise-appearance', component: () => import('pages/appearance.vue') },
          { path: 'profile', name: 'customise-profile', component: () => import('pages/skinStudio.vue') },
          { path: 'blog', name: 'customise-blog', component: () => import('pages/blogSettings.vue') },
          { path: 'library', name: 'customise-library', component: () => import('pages/themeWall.vue') }
        ]
      },
      { path: 'appearance', name: 'appearance', redirect: to => ({ path: '/customise/appearance', query: to.query, hash: to.hash }) },
      { path: 'accounts', name: 'accounts', component: () => import('pages/accounts.vue') },
      { path: 'settings', name: 'settings-index', component: () => import('pages/settingsIndex.vue') },
      { path: 'settings/blog', name: 'blog-settings', redirect: to => ({ path: '/customise/blog', query: to.query, hash: to.hash }) },
      { path: 'settings/relay-provider', name: 'relay-provider-settings', component: () => import('pages/relayProviderSettings.vue') },
      { path: 'settings/skin', name: 'skin-studio', redirect: to => ({ path: '/customise/profile', query: to.query, hash: to.hash }) },
      { path: 'settings/moderation', name: 'moderation', component: () => import('pages/moderation.vue') },
      { path: 'themes', name: 'theme-wall', redirect: to => ({ path: '/customise/library', query: to.query, hash: to.hash }) },
      { path: 'about', name: 'about', component: () => import('pages/about.vue') },
      { path: '/token/:token', name: 'token', component: () => import('pages/token.vue') },
      { path: 'communities/create', name: 'create-community', component: () => import('pages/createCommunity.vue') },
      { path: 'communities', name: 'communities', component: () => import('pages/communityIndex.vue') },
      { path: 'blogs', name: 'blogs', component: () => import('pages/blogs.vue') },
      { path: 'claim', name: 'claim-blog', component: () => import('pages/claim.vue') },
      { path: 'start-blog', redirect: { name: 'claim-blog' } },
      { path: 'showcase', name: 'showcase', component: () => import('pages/showcase.vue') },
      { path: 'import', name: 'import-blog', component: () => import('pages/import.vue') },
      { path: 'domains', name: 'custom-domains', component: () => import('pages/domains.vue') },
      { path: 'analytics', name: 'analytics', component: () => import('pages/analytics.vue') },
      { path: 'relays', name: 'relay-directory', component: () => import('pages/relays.vue') },
      { path: 'relays/operator', name: 'relay-operator', component: () => import('pages/relayOperator.vue') },
      { path: 'relays/:author/:permlink', name: 'relay-provider', component: () => import('pages/relayProvider.vue') },
      { path: 'c', redirect: '/communities' },
      { path: 'c/:name/manage', name: 'community-manage', component: () => import('pages/communityManage.vue') },
      { path: 'c/:username/:sortMethod', name: 'community-sorted', component: () => import('pages/browse.vue'), beforeEnter: redirectDiscontinuedSort },
      { path: 'c/:username', name: 'community', component: () => import('pages/browse.vue') },
      { path: 'shorts', name: 'shorts-index', component: () => import('pages/shortForm.vue') },
      { path: 'shorts/:formatId', name: 'short-form', component: () => import('pages/shortFormPage.vue'), props: route => ({ formatId: String(route.params.formatId || '').toLowerCase() }) },
      { path: 'shorts/:formatId/@:author/:permlink', name: 'short-form-post', component: () => import('pages/shortFormPost.vue'), props: route => ({ formatId: String(route.params.formatId || '').toLowerCase(), author: route.params.author, permlink: route.params.permlink }) }
    ]
  },
  {
    path: '/:catchAll(.*)*',
    name: 'not-found',
    component: () => import('pages/error404.vue')
  }
]

export default routes
