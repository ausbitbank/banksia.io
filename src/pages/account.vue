<template>
  <q-page class="account-page">
    <q-card v-if="error" flat bordered class="account-state">
      <q-icon name="error_outline" size="2.2em" color="orange" aria-hidden="true" />
      <h1 class="account-state__title">{{ errorTitle }}</h1>
      <p>{{ errorMessage || $t('account.errorFallback') }}</p>
      <div class="account-state__actions">
        <q-btn v-if="errorKind === 'load'" unelevated no-caps color="primary" icon="refresh" :label="$t('common.retry')" @click="init" />
        <q-btn outline no-caps color="primary" icon="arrow_back" :label="$t('account.backToBrowse')" to="/created" />
      </div>
    </q-card>

    <template v-else-if="account !== null && account !== undefined && globalProps !== null">
      <profile-skin :account="account" :author="account.name" context="profile">
      <template #default="{ theme }">
      <account-header :account="account" headingTag="h1" />
      <div v-if="profileModeration.primary" class="account-moderation">
        <moderation-notice
          :decision="profileModeration"
          :show-disclosure="moderationStore && moderationStore.shouldDisclose"
          @dismiss-disclosure="moderationMarkDisclosure"
          @show="moderationShowItem(profileModeration)"
          @show-author="moderationShowAuthor(profileModeration)"
          @hide-author="moderationHideAuthor(profileModeration)"
          @ignore-voter="moderationToggleIgnoredVoter"
        />
      </div>
      <profile-shelf v-if="theme" :theme="theme" :account="account" />
      <div class="account-shell">
        <q-card flat bordered class="account-card account-overview">
          <q-card-section>
            <div class="account-card__head">
              <div>
                <div class="account-card__eyebrow">{{ $t('account.eyebrow') }}</div>
                <h2 class="account-card__title">{{ $t('account.overview') }}</h2>
              </div>
              <div class="account-overview-actions">
                <share-menu :title="$t('account.shareTitle', { account: account.name })" :path="'/@' + account.name" />
                <nav class="account-quick-links" :aria-label="$t('account.moreToolsAria')">
                  <router-link :to="'/@' + username + '/lightning'">{{ $t('account.linkLightning') }}</router-link>
                  <router-link :to="'/@' + username + '/delegations'">{{ $t('account.linkDelegations') }}</router-link>
                  <router-link :to="'/@' + username + '/wrapped/' + wrappedYear">{{ $t('account.linkWrapped') }}</router-link>
                  <router-link :to="'/@' + username + '/vibe'">{{ $t('account.linkVibeCard') }}</router-link>
                  <router-link v-if="canEditAccount" :to="'/customise/blog?account=' + username">{{ $t('account.linkBlogSettings') }}</router-link>
                  <a v-else-if="blogSiteClaimed" :href="blogSiteUrl" target="_blank" rel="noopener noreferrer">{{ $t('account.linkBlogSite') }}</a>
                </nav>
              </div>
            </div>

            <div class="account-stat-grid">
              <div class="account-stat">
                <span class="account-stat__label">{{ $t('account.effectiveHp') }}</span>
                <strong class="account-stat__value">{{ effectiveHPTidy }}</strong>
                <small class="account-stat__hint">
                  <template v-if="accountReady">
                  {{ tidyNumber(vestToHive(parseInt(account.vesting_shares.split(' ')[0]))) }}
                  + {{ tidyNumber(vestToHive(parseInt(account.received_vesting_shares.split(' ')[0]))) }}
                  - {{ tidyNumber(vestToHive(parseInt(account.delegated_vesting_shares.split(' ')[0]))) }}
                  <template v-if="parseInt(account.vesting_withdraw_rate.split(' ')[0]) !== 0">
                    - {{ tidyNumber(vestToHive(parseInt(account.vesting_withdraw_rate.split(' ')[0]))) }}
                  </template>
                  </template>
                  <template v-else>{{ $t('account.awaitingData') }}</template>
                </small>
              </div>

              <div class="account-stat">
                <span class="account-stat__label">{{ $t('account.reputation') }}</span>
                <strong class="account-stat__value">{{ displayReputation }}</strong>
                <small class="account-stat__hint">{{ $t('account.postCount', { count: tidyNumber(account.post_count) }) }}</small>
              </div>

              <div class="account-stat">
                <span class="account-stat__label">{{ $t('account.accountAge') }}</span>
                <strong class="account-stat__value">{{ accountAge }}</strong>
                <small class="account-stat__hint">{{ accountAgeShort }}</small>
              </div>

              <div class="account-stat">
                <span class="account-stat__label">{{ $t('account.votingPower') }}</span>
                <strong class="account-stat__value">{{ votePower }}%</strong>
                <q-linear-progress rounded size="8px" :value="Number(votePower) / 100" color="primary" class="account-stat__bar" :aria-label="$t('account.votingPower')" />
              </div>

              <div class="account-stat">
                <span class="account-stat__label">{{ $t('account.downvotePower') }}</span>
                <strong class="account-stat__value">{{ downvotePowerPct }}%</strong>
                <q-linear-progress v-if="downvotePower !== null" rounded size="8px" :value="downvotePowerPct / 100" color="red" class="account-stat__bar" :aria-label="$t('account.downvotePower')" />
                <small v-else class="account-stat__hint">{{ $t('account.unavailable') }}</small>
              </div>

              <div class="account-stat account-stat--rc">
                <span class="account-stat__label">{{ $t('account.resourceCredits') }}</span>
                <rc :username="account.name" compact />
              </div>
            </div>

            <div v-if="powerDownActive" class="account-powerdown">
              <q-icon name="lock_open" color="orange" aria-hidden="true" />
              <span>{{ $t('account.poweringDown', { amount: tidyNumber(vestToHive(parseInt(account.vesting_withdraw_rate.split(' ')[0]))) }) }}</span>
              <span class="account-powerdown__time">{{ timeDelta(account.next_vesting_withdrawal) }}</span>
            </div>

            <div class="account-external">
              {{ $t('account.viewOn') }}
              <a :href="linkHiveBlog(username)" target="_blank" rel="noopener noreferrer">Hive.blog</a>,
              <a :href="linkPeakd(username)" target="_blank" rel="noopener noreferrer">PeakD</a>,
              <a :href="linkEcency(username)" target="_blank" rel="noopener noreferrer">Ecency</a>
            </div>
          </q-card-section>
        </q-card>

        <q-card
          v-if="vaultOffering"
          flat
          bordered
          class="account-card account-membership"
          :aria-label="$t('account.membershipFrom', { username })"
        >
          <q-card-section class="account-membership__body">
            <div class="account-membership__copy">
              <div class="account-card__eyebrow">
                <q-icon name="lock" size="13px" aria-hidden="true" />
                {{ $t('account.membership') }}
              </div>
              <h2 class="account-card__title account-membership__title">{{ vaultTitle }}</h2>
              <p class="account-membership__lede">{{ vaultDescription }}</p>
              <ul v-if="vaultBenefits.length" class="account-membership__benefits">
                <li v-for="benefit in vaultBenefits" :key="benefit">
                  <q-icon name="check" size="14px" aria-hidden="true" />
                  {{ benefit }}
                </li>
              </ul>
            </div>

            <div class="account-membership__aside">
              <p class="account-membership__price">
                {{ vaultOffering.price }}
                <span>{{ vaultCadence }}</span>
              </p>
              <q-btn
                unelevated
                no-caps
                color="primary"
                icon="lock_open"
                :label="$t('account.becomeMember')"
                :to="vaultSubscribeLocation"
              />
              <router-link v-if="vaultProductPath" :to="vaultProductPath" class="account-membership__link">
                {{ $t('account.seeIncluded') }}
              </router-link>
            </div>
          </q-card-section>
        </q-card>

        <div class="account-grid">
          <section class="account-main" :aria-label="$t('account.activityAria')">
            <q-card flat bordered class="account-card account-activity">
              <q-card-section class="account-card__head">
                <div>
                  <div class="account-card__eyebrow">{{ $t('account.activity') }}</div>
                  <h2 class="account-card__title">{{ $t('account.recentOperations') }}</h2>
                </div>
                <div class="account-activity__actions">
                  <q-btn :title="$t('account.checkNewTitle')" :aria-label="$t('account.checkNewTitle')" icon="refresh" size="sm" color="green" round dense flat @click="getAccountHistoryMarker()" />
                  <q-toggle v-model="autorefresh" checked-icon="check" unchecked-icon="clear" :label="$t('account.autoRefresh')" dense left-label @update:model-value="autoRefreshToggle()" />
                  <q-btn :title="$t('account.filterOperations')" :aria-label="$t('account.filterOperations')" icon="sort" dense size="sm" round color="blue-grey">
                    <q-popup-proxy>
                      <q-card class="account-filter-card">
                        <div class="account-filter-card__title">{{ $t('account.filterOperations') }}</div>
                        <q-input v-model="filter" :label="$t('account.operationsLabel')" dense outlined placeholder="vote, transfer, comment" />
                        <div class="account-filter-card__actions">
                          <q-btn flat dense no-caps color="grey" :label="$t('account.clear')" @click="clearOperationFilter" />
                          <q-btn unelevated dense no-caps :label="$t('account.applyFilter')" color="primary" icon="filter_alt" @click="applyOperationFilter" />
                        </div>
                      </q-card>
                    </q-popup-proxy>
                  </q-btn>
                </div>
              </q-card-section>

              <div v-if="$route.query.filter" class="account-filter-note">
                {{ $t('account.onlyShowing') }} <q-badge v-for="i in $route.query.filter.split(',')" :key="i" color="blue-grey-9">{{ i }}</q-badge>
                <q-btn flat dense no-caps color="primary" icon="close" :label="$t('account.clear')" @click="clearOperationFilter" />
              </div>

              <q-card-section class="account-activity__body">
                <div v-if="historyError" class="account-activity__empty" role="status">
                  <p>{{ historyError }}</p>
                  <q-btn dense no-caps outline color="primary" icon="refresh" :label="$t('common.retry')" @click="retryHistory" />
                </div>
                <div v-else-if="filteredEmpty" class="account-activity__empty">
                  <template v-if="$route.query.filter">
                    {{ $t('account.noMatchFilter') }}
                  </template>
                  <template v-else>
                    {{ $t('account.noActivity') }}
                  </template>
                  <q-btn
                    v-if="loggedInUser === username && !$route.query.filter"
                    dense
                    no-caps
                    outline
                    color="primary"
                    icon="edit_note"
                    :label="$t('account.writeFirstPost')"
                    to="/compose"
                  />
                </div>
                <account-operations v-else :accountOperations="accountOperations" />
              </q-card-section>

              <q-card-section class="account-activity__pager">
                <q-btn icon="keyboard_backspace" :aria-label="$t('account.firstPage')" :title="$t('account.firstPage')" color="primary" dense push @click="goToPage(1)" v-if="Number(page) > 2" />
                <q-btn icon="keyboard_arrow_left" :aria-label="$t('account.previousPage')" :title="$t('account.previousPage')" color="primary" dense push @click="goToPage(Number(page) - 1)" v-if="Number(page) > 1" />
                <span class="account-activity__page">{{ $t('account.pageNumber', { page }) }}</span>
                <q-spinner-puff size="1.6em" color="primary" v-if="loading && accountOperations.length < 1 && !filteredEmpty && !historyError" />
                <q-btn icon="keyboard_arrow_right" :aria-label="$t('account.nextPage')" :title="$t('account.nextPage')" color="primary" dense push @click="goToPage(Number(page) + 1)" v-if="Number(page) < lastPageNumber" />
                <q-btn icon="keyboard_tab" :aria-label="$t('account.lastPage')" :title="$t('account.lastPage')" color="primary" dense push @click="goToPage(lastPageNumber)" v-if="Number(page) < lastPageNumber" />
              </q-card-section>
            </q-card>
          </section>
          <aside class="account-sidebar">
            <home-recent-posts :account="username" />

            <q-card flat bordered class="account-card">
              <q-card-section>
                <h2 class="account-card__title account-card__title--small">{{ $t('account.accountDetails') }}</h2>
                <props-list :obj="account" :ignoreKeys="['owner', 'active', 'posting', 'memo_key', 'json_metadata', 'posting_json_metadata', 'voting_manabar', 'downvote_manabar', 'witness_votes']" />
              </q-card-section>
            </q-card>

            <magi-account-summary :username="username" />

            <account-nfts-card :username="username" variant="sidebar" />

            <lightning-address-card :account="username" compact :show-qr="true" />

            <q-card flat bordered class="account-card">
              <q-card-section>
                <h2 class="account-card__title account-card__title--small">{{ $t('account.withdrawRoutes') }}</h2>
                <withdrawRoutes :username="username" />
              </q-card-section>
            </q-card>

            <q-card id="posting-metadata" flat bordered class="account-card" v-if="account.posting_json_metadata || canEditAccount">
              <q-card-section>
                <div class="account-card__head">
                  <h2 class="account-card__title account-card__title--small">{{ $t('account.postingMetadata') }}</h2>
                  <q-btn flat dense round icon="edit" :title="$t('account.editPostingMetadata')" :aria-label="$t('account.editPostingMetadata')" color="orange" @click="editPostingJson = !editPostingJson" v-if="canEditAccount" />
                </div>
                <p v-if="canEditAccount && !editPostingJson" class="account-muted account-muted--hint">{{ $t('account.postingMetadataHint') }}</p>
                <details v-if="!editPostingJson && postingJsonMeta" class="account-json">
                  <summary>{{ $t('account.showRawMetadata') }}</summary>
                  <json-viewer :data="postingJsonMeta" />
                </details>
                <span v-else-if="!editPostingJson && postingJsonMetaError" class="account-muted account-muted--error">{{ postingJsonMetaError }} {{ $t('account.useEditToRepair') }}</span>
                <span v-else-if="!editPostingJson" class="account-muted">{{ $t('account.postingMetadataEmpty') }}</span>
                <props-editor v-if="editPostingJson" :json="account.posting_json_metadata || '{}'" :username="username" :account="account" type="postingMeta" @editedProps="refreshAccount()" />
              </q-card-section>
            </q-card>

            <q-card id="json-metadata" flat bordered class="account-card" v-if="account.json_metadata || canEditAccount">
              <q-card-section>
                <div class="account-card__head">
                  <h2 class="account-card__title account-card__title--small">{{ $t('account.jsonMetadata') }}</h2>
                  <q-btn flat dense round icon="edit" :title="$t('account.editJsonMetadata')" :aria-label="$t('account.editJsonMetadata')" color="orange" @click="editJsonMeta = !editJsonMeta" v-if="canEditAccount" />
                </div>
                <details v-if="!editJsonMeta && legacyJsonMeta" class="account-json">
                  <summary>{{ $t('account.showRawMetadata') }}</summary>
                  <json-viewer :data="legacyJsonMeta" />
                </details>
                <span v-else-if="!editJsonMeta && legacyJsonMetaError" class="account-muted account-muted--error">{{ legacyJsonMetaError }} {{ $t('account.useEditToRepair') }}</span>
                <span v-else-if="!editJsonMeta" class="account-muted">{{ $t('account.jsonMetadataEmpty') }}</span>
                <props-editor v-if="editJsonMeta" :json="account.json_metadata || '{}'" :username="username" :account="account" type="jsonMeta" @editedProps="refreshAccount()" />
              </q-card-section>
            </q-card>

            <q-card id="authorities" flat bordered class="account-card">
              <q-card-section>
                <account-authorities :account="account" :witness="witness" v-on:authEdited="$hiveStore.getAccount(username, { force: true })" />
              </q-card-section>
            </q-card>

            <authority-risk-card :account="account" :witness="witness" class="account-card" />

            <q-card flat bordered class="account-card" v-if="witness">
              <q-card-section>
                <div class="account-card__head">
                  <h2 class="account-card__title account-card__title--small">{{ $t('account.witnessProperties') }}</h2>
                  <q-btn flat dense round icon="edit" color="orange" :title="$t('account.editWitnessProperties')" :aria-label="$t('account.editWitnessProperties')" @click="$router.push('/witness')" v-if="loggedInUser === username" />
                </div>
                <props-list :obj="witness" :ignoreKeys="[]" />
              </q-card-section>
            </q-card>

            <q-card flat bordered class="account-card">
              <q-card-section>
                <div class="account-card__head">
                  <h2 class="account-card__title account-card__title--small">{{ $t('account.witnessVotes') }}</h2>
                  <q-btn flat dense round icon="edit" color="orange" :title="$t('account.editWitnessVotes')" :aria-label="$t('account.editWitnessVotes')" @click="$router.push('/witnesses')" v-if="loggedInUser && username === loggedInUser" />
                </div>
                <div class="account-muted account-muted--row" :title="governanceVoteExpiryTs" v-if="governanceVoteExpiryTs">
                  <q-icon name="schedule" size="14px" aria-hidden="true" />
                  <span>{{ $t('account.expires', { when: timeDelta(governanceVoteExpiryTs) }) }}</span>
                </div>
                <ul class="account-witness-votes" v-if="witnessVotes.length" :aria-label="$t('account.witnessVotes')">
                  <li v-for="w in witnessVotes" :key="w" class="account-witness-votes__item">
                    <router-link :to="accountLink(w)" :title="'@' + w">
                      <q-avatar size="18px" aria-hidden="true"><q-img :src="getHiveAvatarUrl(w)" alt="" /></q-avatar>
                      <span class="account-witness-votes__name">@{{ w }}</span>
                    </router-link>
                  </li>
                </ul>
                <div v-if="account.proxy" class="account-muted account-muted--row">
                  <q-icon name="swap_horiz" size="14px" aria-hidden="true" />
                  <span>{{ $t('account.votingProxySetTo') }} <router-link :to="accountLink(account.proxy)">@{{ account.proxy }}</router-link></span>
                </div>
                <div v-else-if="witnessVotes.length === 0" class="account-empty">
                  <q-icon name="how_to_vote" size="20px" aria-hidden="true" />
                  <span>{{ $t('account.noWitnessVotes') }}</span>
                  <template v-if="loggedInUser && username === loggedInUser">
                    <span class="account-empty__pitch">{{ $t('account.witnessVotesPitch') }}</span>
                    <q-btn outline dense no-caps icon="how_to_vote" color="primary" class="account-empty__btn" :title="$t('account.editWitnessVotes')" @click="$router.push('/witnesses')" :label="$t('account.voteForWitnesses')" />
                  </template>
                </div>
              </q-card-section>
            </q-card>
          </aside>
        </div>
      </div>
      </template>
      </profile-skin>
    </template>

    <div role="status" v-else class="account-loading" :aria-label="$t('account.loadingAria')">
      <q-skeleton type="rect" height="180px" />
      <q-skeleton type="rect" height="120px" class="q-mt-md" />
      <q-skeleton type="rect" height="320px" class="q-mt-md" />
    </div>
  </q-page>
</template>
<style scoped>
.account-page {
  min-width: 0;
  padding-bottom: var(--space-6);
}

.account-moderation {
  width: 100%;
  max-width: 900px;
  margin: var(--space-3) auto 0;
  padding: 0 var(--space-3);
}

.account-shell {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  width: 100%;
  max-width: 1280px;
  margin: 0 auto;
  padding: var(--space-4) var(--space-4) var(--space-6);
}

.account-card {
  overflow: hidden;
  border-radius: var(--radius-card);
}

.account-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.account-card__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.account-card__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
  line-height: 1.25;
}

.account-card__title--small {
  font-size: var(--fs-sm);
}

.account-overview-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.account-quick-links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.2rem;
}

.account-quick-links a {
  padding: 0.18rem 0.5rem;
  border: 1px solid transparent;
  border-radius: var(--radius-pill);
  color: var(--c-link-soft);
  font-size: var(--fs-xs);
  font-weight: 500;
  text-decoration: none;
  transition: border-color 0.15s ease, background 0.15s ease, color 0.15s ease;
}

.account-quick-links a:hover {
  border-color: color-mix(in srgb, var(--c-link) 35%, transparent);
  background: color-mix(in srgb, var(--c-link) 8%, transparent);
  color: var(--c-link-soft);
  text-decoration: none;
}

.account-membership {
  margin-bottom: var(--space-3);
  border-color: color-mix(in srgb, var(--c-primary) 26%, var(--c-border));
  background:
    linear-gradient(135deg, color-mix(in srgb, var(--c-primary) 8%, var(--c-surface)), var(--c-surface) 66%);
}

.account-membership__body {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
}

.account-membership__copy {
  min-width: 0;
  flex: 1 1 420px;
}

.account-membership .account-card__eyebrow {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--c-primary);
}

.account-membership__title {
  font-size: clamp(1.15rem, 2.2vw, 1.45rem);
}

.account-membership__lede {
  margin: 0.4rem 0 0;
  max-width: 66ch;
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.account-membership__benefits {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem 1rem;
  margin: 0.65rem 0 0;
  padding: 0;
  list-style: none;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.account-membership__benefits li {
  display: flex;
  align-items: center;
  gap: 0.3rem;
}

.account-membership__benefits .q-icon {
  color: var(--c-primary);
}

.account-membership__aside {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.45rem;
  flex: 0 0 auto;
}

.account-membership__price {
  margin: 0;
  font-size: var(--fs-lg);
  font-weight: 700;
}

.account-membership__price span {
  display: block;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  font-weight: 500;
}

.account-membership__link {
  color: var(--c-link);
  font-size: var(--fs-xs);
}

.account-stat-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  align-items: stretch;
  gap: 0.5rem;
  margin-top: 1rem;
}

.account-stat {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  height: 100%;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.account-stat__label {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.account-stat__value {
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
}

.account-stat__hint {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.3;
}

.account-stat__bar {
  margin-top: 0.2rem;
}

.account-stat--rc {
  justify-content: flex-start;
}

.account-powerdown {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  margin-top: 0.75rem;
  padding: 0.45rem 0.6rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 25%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-warning) 7%, transparent);
  color: var(--c-warning);
  font-size: var(--fs-xs);
}

.account-powerdown__time {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}

.account-external {
  margin-top: 0.75rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.account-external a {
  color: var(--c-link);
}

.account-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 360px;
  align-items: start;
  gap: var(--space-4);
}

.account-main,
.account-sidebar {
  min-width: 0;
}

.account-sidebar {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.account-activity__actions {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.account-activity__actions .q-toggle {
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.account-filter-card {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  width: min(360px, 92vw);
  padding: var(--space-4);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
  box-shadow: var(--shadow-pop);
}

.account-filter-card__title {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.account-filter-card__actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.3rem;
}

.account-filter-note {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem;
  padding: 0.5rem 1rem;
  border-bottom: 1px solid var(--border-subtle);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.account-activity__body {
  padding: 0.25rem 0;
}

.account-activity__empty {
  margin: 0;
  padding: 1.25rem 0.75rem;
  color: var(--c-text-subtle);
  text-align: center;
}

.account-activity__pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.25rem;
  padding: 0.6rem;
  border-top: 1px solid var(--border-subtle);
}

.account-activity__page {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.account-muted {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.account-json {
  margin-top: 0.35rem;
  font-size: var(--fs-xs);
}

.account-json summary {
  color: var(--c-text-muted);
  cursor: pointer;
}

.account-json summary:hover {
  color: var(--c-link);
}

.account-muted--hint {
  margin: 0.35rem 0 0.5rem;
  line-height: 1.45;
}

.account-muted--error {
  color: var(--c-negative);
}

.account-muted--row {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  margin-top: 0.35rem;
  font-size: var(--fs-2xs);
}

.account-muted--row .q-icon {
  color: var(--c-text-faint);
}

.account-muted a {
  color: var(--c-link);
  text-decoration: none;
}

.account-muted a:hover {
  text-decoration: underline;
}

.account-witness-votes {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin: 0.5rem 0 0;
  padding: 0;
  list-style: none;
}

.account-witness-votes__item a {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  max-width: 100%;
  padding: 0.15rem 0.45rem 0.15rem 0.15rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  color: var(--c-text-soft);
  font-size: var(--fs-2xs);
  font-weight: 500;
  text-decoration: none;
}

.account-witness-votes__item a:hover {
  border-color: color-mix(in srgb, var(--c-link) 40%, transparent);
  background: color-mix(in srgb, var(--c-link) 8%, transparent);
  color: var(--c-text-strong);
  text-decoration: none;
}

.account-witness-votes__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.account-empty {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.35rem;
  margin-top: 0.4rem;
  padding: 0.6rem 0.7rem;
  border: 1px dashed var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.account-empty > .q-icon {
  color: var(--c-text-faint);
}

.account-empty__pitch {
  color: var(--c-text-muted);
}

.account-empty__pitch a {
  color: var(--c-link);
}

.account-empty__btn {
  margin-top: 0.15rem;
  border-radius: var(--radius-pill);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.account-state,
.account-loading {
  width: 100%;
  max-width: 1280px;
  margin: 2rem auto;
  padding: var(--space-6);
}

.account-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  max-width: 620px;
  text-align: center;
}

.account-state__title {
  margin: 0;
  font-size: var(--fs-lg);
}

.account-state__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.4rem;
  margin-top: 0.4rem;
}

.account-loading {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

@media (max-width: 1023px) {
  .account-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .account-stat-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 599px) {
  .account-shell {
    padding: var(--space-3) var(--space-2) var(--space-5);
  }

  .account-stat-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .account-card__head {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
<script>
import dayjs from 'src/utils/dayjs'
import { defineAsyncComponent } from 'vue'
const jsonViewer = defineAsyncComponent(() => import('components/JsonViewer.vue'))
import HomeRecentPosts from 'components/HomeRecentPosts.vue'
import propsList from 'components/PropsList.vue'
import propsEditor from 'components/PropsEditor.vue'
import accountOperations from 'components/AccountOperations.vue'
import accountHeader from 'components/AccountHeader.vue'
import moderation from 'src/mixins/moderation'
import accountAuthorities from 'components/AccountAuthorities.vue'
import AuthorityRiskCard from 'components/account/AuthorityRiskCard.vue'
import MagiAccountSummary from 'components/account/MagiAccountSummary.vue'
import AccountNftsCard from 'components/nft/AccountNftsCard.vue'
import LightningAddressCard from 'components/lightning/LightningAddressCard.vue'
import { makeBitMaskFilter, resolveOperationFilter } from 'src/services/hive/hiveOperations'
import rc from 'components/Rc.vue'
import withdrawRoutes from 'components/WithdrawRoutes.vue'
import { setPageMeta, stripHtml, buildBreadcrumbList, BASE_URL } from 'src/utils/pageMeta'
import { fetchAccount, fetchWitnessByAccount } from 'src/services/chain/chainData'
import { parseAccountMetadata } from 'src/services/account/accountMetadata'
import { readBlogSettings } from 'src/services/blog/blogSettings'
import { readVaultSettings } from 'src/services/vault/vaultSettings'
import { vaultRecurrencePhrase } from 'src/services/vault/vaultPayments'
import { blogBaseUrl } from 'src/services/blog/blogHost'
import { metadataEditMode } from 'src/services/account/accountOnboarding'
import { vestToHive } from 'src/services/wallet/wallet'
import { formatReputation } from 'src/services/comments'
import ShareMenu from 'components/ui/ShareMenu.vue'
import ProfileSkin from 'components/theme/ProfileSkin.vue'
import ProfileShelf from 'components/theme/ProfileShelf.vue'
import { wrappedSeasonYear } from 'src/services/wrapped'
import { hiveAvatarUrl } from 'src/utils/avatar'
import { scrollToElement } from 'src/utils/scroll'
export default {
  name: 'accountPage',
  mixins: [moderation],
  components: {
    jsonViewer,
    HomeRecentPosts,
    propsList,
    propsEditor,
    accountOperations,
    accountHeader,
    ModerationNotice: defineAsyncComponent(() => import('components/moderation/ModerationNotice.vue')),
    rc,
    accountAuthorities,
    AuthorityRiskCard,
    MagiAccountSummary,
    AccountNftsCard,
    LightningAddressCard,
    withdrawRoutes,
    ShareMenu,
    ProfileSkin,
    ProfileShelf
  },
  data () {
    return {
      username: this.$route.params.username,
      votingPowerPct: 0.5,
      downvotingPowerPct: 0.5,
      resourceCreditsPct: 0.5,
      accountValue: null,
      RC: { max: null, current: null, percent: null },
      witness: null,
      accountOperations: [],
      accountOperationsLimit: 50,
      accountOperationsMarker: null,
      page: this.$route.query.page || 1,
      editPostingJson: false,
      editJsonMeta: false,
      error: false,
      errorKind: 'notFound',
      errorMessage: '',
      operationsBitmask: null,
      accountHistoryPointer: -1,
      accountHistoryLimit: 1000,
      filteredOperationsArray: [],
      filteredEmpty: false,
      historyError: '',
      filter: this.$route.query.filter || null,
      failCount: 0,
      failCountMax: 10,
      autorefresh: false,
      autorefreshMinutes: 2,
      autorefreshTimer: null,
      historyRetryTimer: null,
      rewardFundPost: null,
      medianPrice: null,
      profileReputation: null
    }
  },
  watch: {
    // Route changes reload the account; query changes only reload activity.
    // The old username + $route pair ran init() twice for every account switch.
    '$route.params.username': function (value, previous) {
      if (value === previous) return
      this.accountOperationsMarker = null
      this.init()
    },
    '$route.query': function (value, previous) {
      const next = value || {}
      const prev = previous || {}
      this.filter = next.filter || null
      this.page = next.page || 1
      if (next.filter !== prev.filter) {
        this.accountOperationsMarker = null
        this.getAccountHistoryMarker()
        return
      }
      if (next.page !== prev.page) this.getAccountHistoryFiltered()
    },
    account: function () {
      this.updatePageMeta()
    }
  },
  computed: {
    errorTitle () {
      return this.errorKind === 'load'
        ? this.$t('account.errorUnavailable')
        : this.$t('account.errorNotFound')
    },
    governanceVoteExpiryTs () {
      const raw = this.account?.governance_vote_expiration_ts
      const parsed = Date.parse(String(raw || ''))
      return Number.isFinite(parsed) && parsed > 0 ? raw : null
    },
    lastPageNumber () {
      const marker = Number(this.accountOperationsMarker)
      const limit = Math.max(1, Number(this.accountOperationsLimit) || 50)
      if (!Number.isFinite(marker) || marker < 0) return 1
      return Math.max(1, Math.floor(marker / limit) + 1)
    },
    profileModeration () {
      if (!this.account) return { display: 'show', primary: null, reasons: [], overrides: [] }
      return this.moderationDecision({
        author: this.account.name,
        post: { author_reputation: this.account.reputation, stats: {} },
        surface: 'profile',
        itemKey: 'profile:' + this.account.name
      })
    },
    loggedInUser: {
      get () { return this.$hiveStore.user.username }
    },
    canEditAccount: {
      get () { return Boolean(this.account && this.loggedInUser && this.account.name === this.loggedInUser) }
    },
    blogSite () {
      return readBlogSettings(this.account)
    },
    blogSiteClaimed () {
      return this.blogSite.claimed
    },
    blogSiteUrl () {
      return blogBaseUrl(this.account && this.account.name)
    },
    vaultOffering () {
      if (!this.account) return null
      try {
        const result = readVaultSettings(this.account)
        return result.enabled ? result.settings : null
      } catch {
        return null
      }
    },
    vaultCadence () {
      return this.vaultOffering ? vaultRecurrencePhrase(this.vaultOffering.recurrence) : ''
    },
    vaultTitle () {
      return (this.vaultOffering && this.vaultOffering.productTitle) || this.$t('account.vaultTitleFallback')
    },
    vaultDescription () {
      const offering = this.vaultOffering
      if (!offering) return ''
      if (offering.productDescription) return offering.productDescription
      return this.$t('account.vaultDescriptionFallback', { username: this.username })
    },
    vaultBenefits () {
      const listed = this.vaultOffering && Array.isArray(this.vaultOffering.benefits)
        ? this.vaultOffering.benefits
        : []
      const cleaned = listed.map(item => String(item || '').trim()).filter(Boolean).slice(0, 3)
      return cleaned.length
        ? cleaned
        : [this.$t('account.vaultBenefitEveryPost'), this.$t('account.vaultBenefitArchive')]
    },
    vaultSubscribeLocation () {
      const offering = this.vaultOffering
      if (!offering || !offering.product) return { path: '/subscribe', query: { blog: this.username } }
      return { path: '/subscribe', query: { blog: this.username, product: offering.product } }
    },
    vaultProductPath () {
      const product = this.vaultOffering && this.vaultOffering.product
      return product ? '/@' + product : ''
    },
    legacyJsonMeta: {
      get () { return this.visibleMetadata(this.account && this.account.json_metadata) }
    },
    postingJsonMeta: {
      get () { return this.visibleMetadata(this.account && this.account.posting_json_metadata) }
    },
    legacyJsonMetaError: {
      get () { return this.metadataError(this.account && this.account.json_metadata) }
    },
    postingJsonMetaError: {
      get () { return this.metadataError(this.account && this.account.posting_json_metadata) }
    },
    globalProps: {
      get () {
        return this.$hiveStore.globalProps
      }
    },
    account: {
      cache: false,
      get () {
        return this.$hiveStore.accounts[this.username]
      }
    },
    /* A partially hydrated account (a node returning a trimmed payload, or a
       privacy extension stripping fields) must degrade, not throw: every
       balance field below is read through these guards. */
    accountReady: {
      get () {
        const account = this.account
        if (!account) return false
        if (this.globalProps === null || this.globalProps === undefined) return false
        return ['vesting_shares', 'received_vesting_shares', 'delegated_vesting_shares', 'vesting_withdraw_rate']
          .every(key => typeof account[key] === 'string')
      }
    },
    wrappedYear () {
      return wrappedSeasonYear()
    },
    accountAge: function () {
      if (!this.account || !this.account.created) return '—'
      return dayjs(this.account.created).fromNow()
    },
    accountAgeShort: function () {
      if (!this.account || !this.account.created) return '—'
      return dayjs(this.account.created).format('MMMM YYYY')
    },
    displayReputation: function () {
      if (this.profileReputation !== null && this.profileReputation !== undefined) {
        const value = Number(this.profileReputation)
        return Number.isFinite(value) ? value.toFixed(1) : '—'
      }
      const raw = Number(this.account && this.account.reputation)
      if (!raw) return '—'
      return this.getReputation(raw)
    },
    votePower: function () {
      if (!this.account || !this.account.last_vote_time) return '0.00'
      var secondsago = (new Date() - new Date(this.account.last_vote_time + 'Z')) / 1000
      var vpow = (Number(this.account.voting_power) || 0) + (10000 * secondsago / 432000)
      return Math.min(vpow / 100, 100).toFixed(2)
    },
    effectiveHPTidy: function () {
      return this.tidyNumber(this.effectiveHP)
    },
    effectiveHP: function () {
      return this.vestToHive(this.effectiveVests)
    },
    effectiveVests: function () {
      if (!this.accountReady) return null
      return parseInt(this.account.vesting_shares.split(' ')[0]) + parseInt(this.account.received_vesting_shares.split(' ')[0]) - parseInt(this.account.delegated_vesting_shares.split(' ')[0]) - parseInt(this.account.vesting_withdraw_rate.split(' ')[0])
    },
    downvotePower: function () {
      if (!this.accountReady) return null
      const manabar = this.account.downvote_manabar || {}
      const current = Number(manabar.current_mana)
      const max = (this.effectiveVests / 4) * 1e4
      if (!Number.isFinite(current) || !Number.isFinite(max) || max <= 0) return null
      return (current / max) * 100
    },
    downvotePowerPct: function () {
      if (this.downvotePower === null) return '—'
      var pct = (this.downvotePower / 100).toFixed(2)
      if (pct > 100) { pct = 100.00 }
      return pct
    },
    powerDownActive: function () {
      if (!this.accountReady) return false
      return parseInt(this.account.vesting_withdraw_rate.split(' ')[0]) !== 0
    },
    witnessVotes: function () {
      const votes = this.account && this.account.witness_votes
      return Array.isArray(votes) ? votes : []
    },
    coverImage: function () {
      var defaultCover = 'https://files.peakd.com/file/peakd-hive/ausbitbank/8xq5izkP-cover-1.jpg'
      const profile = this.postingJsonMeta && this.postingJsonMeta.profile
      return (profile && profile.cover_image) || defaultCover
    },
    coverImageStyle: function () {
      if (this.coverImage) {
        return { 'background-image': 'linear-gradient(rgba(0, 0, 0, 0.3) 0%, rgba(0, 0, 0, 0.3) 40%, rgba(10, 10, 10, 0.75) 100%), url(' + this.coverImage + ')', 'background-position': 'center-center', 'background-repeat': 'no-repeat', 'background-size': 'cover', 'background-clip': 'border-box, border-box', 'background-color': 'rgba(0, 0, 0, 0)', 'background-attachment': 'scroll, scroll' }
      } else {
        return null
      }
    },
    recentVotes: function () {
      if (this.accountOperations) {
        var last10votes = this.accountOperations.filter(this.filterOpsVotes).slice(0, 10)
        var votesArr = []
        for (var op in last10votes) {
          votesArr.push({ author: last10votes[op][1].op[1].author, permlink: last10votes[op][1].op[1].permlink })
        }
        return votesArr
      } else {
        return null
      }
    },
    resourceBudgetComments: function () {
      if (this.RC.current) {
        var cost = (0.866099987 * 1000000000)
        var available = (this.RC.current / cost)
        if (available >= 100) {
          return '100+'
        } else {
          return available.toFixed(0)
        }
      } else {
        return null
      }
    },
    resourceBudgetVotes: function () {
      if (this.RC.current) {
        var cost = (0.098893838 * 1000000000)
        var available = (this.RC.current / cost)
        if (available >= 100) {
          return '100+'
        } else {
          return available.toFixed(0)
        }
      } else {
        return null
      }
    },
    resourceBudgetTransfers: function () {
      if (this.RC.current) {
        var cost = (0.476452196 * 1000000000)
        var available = (this.RC.current / cost)
        if (available >= 100) {
          return '100+'
        } else {
          return available.toFixed(0)
        }
      } else {
        return null
      }
    },
    voteValue: function () {
      if (this.hivePrice !== 0 && this.rewardFundPost !== null && this.effectiveVests !== null) {
        var finalVest = this.effectiveVests * 1e6
        var power = (100 * 10000 / 10000) / 50
        var rshares = power * finalVest / 10000
        var estimate = rshares / parseFloat(this.rewardFundPost.recent_claims) * parseFloat(this.rewardFundPost.reward_balance.split(' ')[0]) * this.hivePrice
        return estimate
      } else {
        return 0
      }
    },
    hivePrice: function () {
      if (this.medianPrice !== null) {
        var base = parseFloat(this.medianPrice.base.split(',')[0])
        var quote = parseFloat(this.medianPrice.quote.split(',')[0])
        return base / quote
      } else {
        return 0
      }
    }
  },
  methods: {
    getProfileMeta () {
      if (!this.account || !this.account.posting_json_metadata) return null
      const parsed = parseAccountMetadata(this.account.posting_json_metadata)
      return parsed.ok ? (parsed.value.profile || null) : null
    },
    visibleMetadata (raw) {
      const parsed = parseAccountMetadata(raw)
      return parsed.ok && !parsed.empty ? parsed.value : null
    },
    metadataError (raw) {
      const parsed = parseAccountMetadata(raw)
      return parsed.ok ? '' : parsed.error
    },
    setNotFoundMeta (description) {
      setPageMeta({
        title: this.$t('account.notFoundMetaTitle', { username: this.username }),
        description: description || this.$t('account.notFoundMetaDescription'),
        noindex: true
      })
    },
    updatePageMeta () {
      const name = this.username
      const profile = this.getProfileMeta() || {}
      const displayName = stripHtml(profile.name, 80)
      const about = stripHtml(profile.about, 200)
      const pageUrl = BASE_URL + '/@' + name
      const avatar = hiveAvatarUrl(name, 'medium')
      const image = [profile.profile_image, profile.cover_image]
        .find(value => typeof value === 'string' && /^(https?:\/\/|\/)/.test(value)) || avatar
      const description = about || this.$t('account.metaDescription', { username: name })
      setPageMeta({
        title: displayName
          ? this.$t('account.metaTitleNamed', { displayName, username: name })
          : this.$t('account.metaTitlePlain', { username: name }),
        description,
        image,
        imageAlt: this.$t('account.metaImageAlt', { username: name }),
        url: '/@' + name,
        type: 'profile',
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'ProfilePage',
            url: pageUrl,
            mainEntity: {
              '@type': 'Person',
              identifier: '@' + name,
              name: displayName || name,
              alternateName: '@' + name,
              description,
              image,
              url: pageUrl
            }
          },
          buildBreadcrumbList([
            { name: this.$t('common.home'), url: BASE_URL + '/' },
            { name: '@' + name, url: pageUrl }
          ])
        ]
      })
    },
    autoRefreshToggle () {
      if (this.autorefresh === true) {
        this.autorefreshTimer = setTimeout(this.autoRefreshTrigger, this.autorefreshMinutes * 60 * 1000)
      } else {
        clearTimeout(this.autorefreshTimer)
      }
    },
    autoRefreshTrigger () {
      clearTimeout(this.autorefreshTimer)
      if (this.autorefreshMinutes < 0.5) { this.autorefreshMinutes = 1 }
      if (this.autorefresh === true) {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
          this.autorefreshTimer = setTimeout(this.autoRefreshTrigger, this.autorefreshMinutes * 60 * 1000)
          return
        }
        this.getAccountHistoryMarker()
        this.autorefreshTimer = setTimeout(this.autoRefreshTrigger, this.autorefreshMinutes * 60 * 1000)
      }
    },
    async getRewardFundPost () {
      try {
        this.rewardFundPost = await this.$hive.api.getRewardFund('post')
      } catch (err) {
        console.log(err)
      }
    },
    async getMedianPrice () {
      try {
        const result = await this.$hive.api.getCurrentMedianHistoryPriceAsync()
        if (result) { this.medianPrice = result }
      } catch (err) {
        console.error(err)
      }
    },
    async getAccountHistoryFiltered () {
      clearTimeout(this.historyRetryTimer)
      this.historyRetryTimer = null
      this.accountOperations = []
      this.filteredEmpty = false
      this.historyError = ''
      if (this.operationsBitmask === null) {
        await this.getAccountHistory()
      } else {
        var limit = this.accountOperationsLimit
        var page = this.$route.query.page || 1
        var pageReq = this.accountOperationsMarker - (limit * page)
        pageReq = pageReq + limit
        if (pageReq <= (limit - 1)) { pageReq = limit - 1 } // Catch the last (first) page results
        if (page === null || page === 1) { pageReq = -1 } // Get most recent activities on page 1
        this.loading = true
        // await this.$hive.api.callAsync('call', ['condenser_api', 'get_account_history', [this.username, pageReq, this.accountOperationsLimit, ...this.operationsBitmask]])
        await this.$hive.api.callAsync('condenser_api.get_account_history', [this.username, pageReq, this.accountOperationsLimit, ...this.operationsBitmask])
          .then(res => {
            this.loading = false
            const rows = Array.isArray(res) ? res : []
            if (!rows.length) {
              this.accountOperations = []
              this.filteredEmpty = true
              return
            }
            this.accountHistoryPointer = parseInt(rows[0][0]) - 1
            if (this.accountOperations.length === 0) { this.accountOperations = rows.reverse() } else { this.accountOperations = this.accountOperations.concat(rows.reverse()) }
          })
          .catch(err => {
            this.loading = false
            console.error(err)
            const sequence = err?.data?.stack?.[0]?.data?.sequence
            const message = err?.cause?.message || err?.message || ''
            if (sequence && message.includes('Could not find filtered operation in')) {
              this.failCount++
              this.accountOperationsMarker = sequence
              if (this.failCount <= this.failCountMax) {
                this.historyRetryTimer = setTimeout(() => this.getAccountHistoryFiltered(), 5000)
              } else {
                this.historyError = this.$t('account.activityLoadTryAgain')
              }
            } else {
              this.historyError = this.$t('account.activityLoadCheckConnection')
            }
          })
      }
    },
    filterOpsVotes (op) { return op?.[1]?.op?.[0] === 'vote' },
    async getAccountHistory () {
      var limit = this.accountOperationsLimit
      var page = this.$route.query.page || 1
      var pageReq = this.accountOperationsMarker - (limit * page)
      pageReq = pageReq + limit
      if (pageReq <= (limit - 1)) { pageReq = limit - 1 } // Catch the last (first) page results
      if (page === null || page === 1) { pageReq = -1 } // Get most recent activities on page 1
      try {
        const response = await this.$hive.api.getAccountHistory(this.username, pageReq, this.accountOperationsLimit)
        this.accountOperations = response.reverse()
      } catch (err) {
        console.error(err)
        this.historyError = this.$t('account.activityLoadCheckConnection')
      }
    },
    retryHistory () {
      this.historyError = ''
      this.filteredEmpty = false
      this.getAccountHistoryMarker()
    },
    async getAccountHistoryMarker () {
      const prev = this.accountOperationsMarker
      // Rebuild from the URL every time: the filter can be changed or cleared.
      const ids = resolveOperationFilter(this.$route.query.filter)
      this.filteredOperationsArray = ids || []
      this.operationsBitmask = ids ? makeBitMaskFilter(ids) : null
      this.filteredEmpty = false
      this.historyError = ''
      try {
        if (ids) {
          // One row is enough to learn the newest matching index. Fetching
          // 1,000 rows here doubled every account switch's history payload.
          const res = await this.$hive.api.callAsync('condenser_api.get_account_history', [this.username, -1, 1, ...this.operationsBitmask])
          const rows = Array.isArray(res) ? res : []
          if (this.error) return
          if (!rows.length) {
            this.accountOperations = []
            this.filteredEmpty = true
            this.loading = false
            return
          }
          this.accountOperationsMarker = rows[0][0]
          if (this.accountOperationsMarker !== prev || this.filter !== null) { this.getAccountHistoryFiltered() }
        } else {
          // await this.$hive.api.callAsync('call', ['condenser_api', 'get_account_history', [this.username, -1, 1]])
          const res = await this.$hive.api.callAsync('condenser_api.get_account_history', [this.username, -1, 1])
          const rows = Array.isArray(res) ? res : []
          if (this.error) return
          if (!rows.length) {
            // The account itself loaded successfully; a fresh account simply
            // has no history yet. Do not turn that into “Account not found”.
            this.accountOperations = []
            this.filteredEmpty = true
          } else {
            this.accountOperationsMarker = rows[0][0]
          }
          if (this.accountOperationsMarker !== prev || this.filter !== null) { this.getAccountHistoryFiltered() }
        }
      } catch {
        this.filteredEmpty = false
        this.historyError = this.$t('account.activityLoadCheckConnection')
      }
    },
    applyOperationFilter () {
      const value = String(this.filter || '')
        .split(',')
        .map(name => name.trim().toLowerCase())
        .filter(Boolean)
        .join(',')
      // The `$route` watcher re-runs init(), which rebuilds the bitmask from
      // the new query. Do not call the marker here: the route has not changed
      // yet, so it would apply the previous filter twice.
      this.$router.push({ query: value ? { filter: value } : {} })
    },
    clearOperationFilter () {
      this.filter = null
      this.filteredEmpty = false
      this.$router.push({ query: {} })
    },
    goToPage (value) {
      const next = Math.max(1, Math.floor(Number(value) || 1))
      if (next === Number(this.page)) return
      this.accountOperations = []
      this.filteredEmpty = false
      const query = { ...this.$route.query, page: String(next) }
      if (!query.filter) delete query.filter
      this.$router.push({ query })
    },
    accountLink (username) {
      return '/@' + username
    },
    linkHiveBlog (username) {
      return 'https://hive.blog/@' + username
    },
    linkPeakd (username) {
      return 'https://peakd.com/@' + username
    },
    linkEcency (username) {
      return 'https://ecency.com/@' + username
    },
    linkTx (txid) {
      return '/tx/' + txid
    },
    getReputation (rep) {
      return formatReputation(rep)
    },
    async loadAccount () {
      const username = this.username
      // The witness row does not depend on the account record, so start it in
      // parallel instead of adding a second round trip after the account read.
      const witnessPromise = fetchWitnessByAccount(username).catch(() => null)
      try {
        const account = await fetchAccount(username)
        if (username !== this.username) return
        if (!account || !account.name) {
          this.error = true
          this.errorKind = 'notFound'
          this.errorMessage = this.$t('account.notFound', { username })
          this.setNotFoundMeta(this.errorMessage)
          return
        }
        this.error = false
        this.errorMessage = ''
        this.$hiveStore.updateAccountData(account)
        witnessPromise.then((witness) => {
          if (username === this.username) this.witness = witness
        })
        this.fetchProfileReputation(username)
      } catch {
        if (username !== this.username) return
        this.error = true
        this.errorKind = 'load'
        this.errorMessage = this.$t('account.loadFailed', { username })
        this.setNotFoundMeta(this.errorMessage)
      }
    },
    async fetchProfileReputation (username = this.username) {
      try {
        const profile = await this.$hive.api.callAsync('bridge.get_profile', { account: username })
        if (username !== this.username) return
        this.profileReputation = profile && profile.reputation !== undefined ? Number(profile.reputation) : null
      } catch {
        if (username === this.username) this.profileReputation = null
      }
    },
    getWitness (username) {
      fetchWitnessByAccount(username)
        .then((response) => {
          if (username === this.username) this.witness = response
        })
        .catch(() => {
          if (username === this.username) this.witness = null
        })
    },
    getHiveAvatarUrl (user) { return hiveAvatarUrl(user) },
    getGlobalProps () {
      if (this.globalProps.empty) {
        this.$hiveStore.getGlobalProps()
      }
    },
    vestToHive (vests) {
      if (this.globalProps) {
        return vestToHive(vests, this.globalProps).toFixed(3)
      } else {
        return null
      }
    },
    timeDelta (timestamp) {
      var now = dayjs.utc()
      var stamp = dayjs.utc(timestamp)
      var diff = stamp.diff(now, 'minutes')
      return dayjs.duration(diff, 'minutes').humanize(true)
    },
    tidyNumber (x) {
      if (x) {
        var parts = x.toString().split('.')
        parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',')
        return parts.join('.')
      } else {
        return null
      }
    },
    returnLink (author, permlink) { return '/@' + author + '/' + permlink },
    returnBlockLink (blockNum, txId) { return '/b/' + blockNum + '#' + txId },
    refreshAccount () { this.$hiveStore.getAccount(this.username, { force: true }) },
    applyEditQuery () {
      if (!this.canEditAccount) return
      const mode = metadataEditMode(this.$route.query)
      if (mode === 'posting') {
        this.editPostingJson = true
        this.$nextTick(() => this.scrollToMetadata('posting-metadata'))
      } else if (mode === 'legacy') {
        this.editJsonMeta = true
        this.$nextTick(() => this.scrollToMetadata('json-metadata'))
      }
    },
    scrollToMetadata (id) {
      if (typeof document === 'undefined') return
      setTimeout(() => {
        scrollToElement(document.getElementById(id), { block: 'start' })
      }, 100)
    },
    async init () {
      this.error = false
      this.errorMessage = ''
      this.profileReputation = null
      this.getGlobalProps()
      // this.getMedianPrice()
      // this.getRewardFundPost()
      this.page = this.$route.query.page || 1
      this.username = this.$route.params.username
      this.filter = this.$route.query.filter || null
      this.editJsonMeta = false
      this.editPostingJson = false
      this.updatePageMeta()
      await Promise.all([this.loadAccount(), this.getAccountHistoryMarker()])
      this.applyEditQuery()
      if (this.autorefresh === true) {
        clearTimeout(this.autorefreshTimer)
        this.autorefreshTimer = setTimeout(this.autoRefreshTrigger, this.autorefreshMinutes * 60 * 1000)
      }
    }
  },
  created () {
    this.init()
  },
  beforeUnmount () {
    clearTimeout(this.autorefreshTimer)
    clearTimeout(this.historyRetryTimer)
  }
}
</script>
