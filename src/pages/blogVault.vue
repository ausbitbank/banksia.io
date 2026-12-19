<template>
  <q-page class="vault-page">
    <div class="vault-shell">
      <nav class="vault-crumb" aria-label="Breadcrumb">
        <router-link to="/customise/blog">Blog settings</router-link>
        <span aria-hidden="true">/</span>
        <span>Vault</span>
      </nav>

      <header class="vault-head">
        <p class="vault-kicker">Banksia Vault</p>
        <h1 class="vault-title">Creator dashboard{{ accountName ? ' — @' + accountName : '' }}</h1>
        <p class="vault-muted">
          See who supports your blog, give members access, and share your
          membership page. Payments go straight to you; Banksia never holds your
          funds, plaintext or private keys.
        </p>
      </header>

      <div v-if="!loggedInUser" class="vault-state">
        <q-icon name="login" size="28px" />
        <h2>Sign in to open your dashboard</h2>
        <p>Sign in to see your members, approve access and share your membership page.</p>
        <div class="vault-state__actions">
          <q-btn unelevated no-caps color="primary" icon="login" label="Sign in" @click="signIn" />
          <q-btn outline no-caps color="primary" label="Set up a blog" to="/customise/blog" />
        </div>
      </div>

      <div role="status" v-else-if="loading" class="vault-grid" aria-busy="true" aria-label="Loading Vault dashboard">
        <q-card v-for="n in 4" :key="n" flat bordered class="vault-card">
          <q-card-section>
            <q-skeleton type="rect" height="18px" width="45%" />
            <q-skeleton type="rect" height="12px" width="70%" class="q-mt-md" />
          </q-card-section>
        </q-card>
      </div>

      <div v-else-if="error" class="vault-state" role="alert">
        <h2>Dashboard unavailable</h2>
        <p>{{ error }}</p>
        <q-btn outline no-caps color="primary" label="Try again" @click="load" />
      </div>

      <div v-else-if="!configured" class="vault-state">
        <q-icon name="lock_open" size="28px" />
        <h2>Memberships are not enabled yet</h2>
        <p>Turn on memberships in your blog settings, then come back here to manage members.</p>
        <q-btn unelevated no-caps color="primary" label="Open blog settings" :to="setupPath" />
      </div>

      <template v-else>
        <q-banner v-if="!isOwner" rounded class="vault-banner">
          <template #avatar><q-icon name="visibility" /></template>
          You are viewing @{{ accountName }} read-only. Sign in as that account to unlock the vault or issue grants.
        </q-banner>

        <section aria-labelledby="vault-delivery-title" class="vault-delivery">
          <q-card flat bordered class="vault-card vault-delivery__card" :class="'vault-delivery__card--' + deliverySummary.tone">
            <q-card-section>
              <div class="vault-delivery__row">
                <div class="vault-delivery__icon" aria-hidden="true">
                  <q-icon :name="deliverySummary.relay ? 'autorenew' : 'touch_app'" size="22px" />
                </div>
                <div class="vault-delivery__copy">
                  <p class="vault-delivery__kicker">Member access</p>
                  <h2 id="vault-delivery-title" class="vault-delivery__title">{{ deliverySummary.label }}</h2>
                  <p class="vault-muted">{{ deliverySummary.detail }}</p>
                </div>
                <q-btn
                  v-if="isOwner || deliverySummary.relay"
                  outline
                  no-caps
                  color="primary"
                  :label="deliverySummary.actionLabel"
                  @click="openRelayDetails"
                />
              </div>
              <div role="group" v-if="deliverySummary.relay" class="vault-delivery__chips" aria-label="Relay status">
                <span class="vault-chip">@{{ relayAccount || 'relay' }}</span>
                <span class="vault-chip" :class="'vault-chip--' + relayService.tone">{{ relayService.label }}</span>
                <span v-if="relayHealth" class="vault-chip" :class="'vault-chip--' + relayHealth.tone">
                  {{ relayHealth.label }}
                </span>
                <span v-if="relayCertStatus.state === 'valid'" class="vault-chip vault-chip--positive">Certificate valid</span>
                <span v-if="waitingCount" class="vault-chip vault-chip--warning">
                  {{ waitingCount }} waiting
                </span>
                <span v-if="expiringCount" class="vault-chip">
                  {{ expiringCount }} renewing soon
                </span>
              </div>
            </q-card-section>
          </q-card>
        </section>

        <nav class="vault-jump" aria-label="Dashboard sections">
          <a href="#vault-overview-title">Overview</a>
          <a href="#vault-subscribers-title">Members</a>
          <a href="#vault-content-title">Posts</a>
          <a href="#vault-revenue-title">Earnings</a>
          <a href="#vault-settings-title">Settings</a>
        </nav>

        <section aria-labelledby="vault-next-step-title" class="vault-next">
          <q-card flat bordered class="vault-card vault-next__card" :class="'vault-next__card--' + nextStep.tone">
            <q-card-section>
              <p class="vault-next__kicker">Next step</p>
              <h2 id="vault-next-step-title" class="vault-next__title">{{ nextStep.title }}</h2>
              <p class="vault-muted vault-next__detail">{{ nextStep.detail }}</p>
              <p v-if="pendingStale" class="vault-next__stale" role="alert">
                <q-icon name="schedule" size="16px" />
                This wait is longer than usual. Act on the step above so the paying
                member is not left locked out.
              </p>
              <div v-if="nextStep.action" class="vault-actions vault-next__actions">
                <q-btn
                  unelevated
                  no-caps
                  color="primary"
                  :label="nextStep.actionLabel"
                  :loading="nextStep.action === 'issue' && busy === 'issue'"
                  :disable="nextStep.action === 'issue' && (!plan || busy === 'issue')"
                  @click="runNextStep(nextStep.action)"
                />
              </div>
            </q-card-section>
          </q-card>
        </section>

        <q-banner v-if="actionNotice" rounded class="vault-banner vault-banner--ok" aria-live="polite">
          <template #avatar><q-icon name="check_circle" /></template>
          {{ actionNotice }}
        </q-banner>
        <q-banner v-if="actionError" rounded class="vault-banner vault-banner--warning" role="alert">
          <template #avatar><q-icon name="error_outline" /></template>
          {{ actionError }}
        </q-banner>

        <q-card v-if="isOwner && !relayActive" flat bordered class="vault-card vault-auto">
          <q-card-section>
            <div class="vault-auto__head">
              <div>
                <h2 class="vault-section-title vault-section-title--flush">
                  {{ relayActive ? 'Watch for payments in this tab too' : 'Automatic access while this tab is open' }}
                </h2>
                <p v-if="relayActive" class="vault-muted">
                  Your relay already gives members access automatically, even when this
                  tab is closed. Turn this on only if you also want this tab to check as a
                  backup while it stays open and the vault is unlocked.
                </p>
                <p v-else class="vault-muted">
                  Turn this on to check payments every {{ autoIssueBatch }} seconds and
                  queue access for new members. It runs only while this tab stays open and
                  the vault is unlocked. For hands-off access, set up a relay instead.
                </p>
              </div>
              <q-toggle
                v-model="autoIssue"
                color="primary"
                :label="relayActive ? 'Watch in this tab too' : 'Keep this tab watching'"
              />
            </div>
            <p class="vault-auto__status" :class="'vault-auto__status--' + autoIssueState.tone" role="status">
              <q-icon :name="autoIssueState.running ? 'autorenew' : 'pause_circle'" size="16px" />
              {{ autoIssueState.label }}
            </p>
            <p class="vault-muted vault-muted--small vault-auto__detail">{{ autoIssueState.detail }}</p>
            <p class="vault-muted vault-muted--small vault-auto__detail">
              Last payment check: {{ paymentCheckLabel }}.
              <q-btn
                flat
                dense
                no-caps
                color="primary"
                label="Check now"
                :loading="paymentChecking"
                :disable="busy === 'issue'"
                @click="checkPaymentsNow"
              />
            </p>
            <p v-if="notificationsSupported" class="vault-muted vault-muted--small">
              <template v-if="notificationPermission === 'granted'">Desktop alerts are on for this browser.</template>
              <template v-else>
                <q-btn flat dense no-caps color="primary" label="Enable desktop alerts" @click="enableVaultAlerts" />
              </template>
            </p>
            <q-select
              v-if="autoIssue"
              v-model="autoIssueBatch"
              :options="autoIssueBatchOptions"
              emit-value
              map-options
              dense
              outlined
              label="Check for new payments every"
              class="vault-auto__batch"
            />
            <p v-if="autoIssueNotice" class="vault-muted vault-auto__ok" role="status">{{ autoIssueNotice }}</p>
            <p v-if="autoIssueError" class="vault-error" role="alert">{{ autoIssueError }}</p>
          </q-card-section>
        </q-card>

        <section v-if="activity.length" aria-labelledby="vault-activity-title">
          <h2 id="vault-activity-title" class="vault-section-title">Activity</h2>
          <q-card flat bordered class="vault-card">
            <q-card-section>
              <div class="vault-toolbar">
                <p class="vault-muted vault-muted--flush">
                  {{ activity.filter(event => !event.read).length }} unread ·
                  {{ activity.length }} recent
                </p>
                <q-btn
                  flat
                  dense
                  no-caps
                  icon="done_all"
                  label="Mark all read"
                  :disable="!activity.some(event => !event.read)"
                  @click="markActivityRead"
                />
              </div>
              <ul class="vault-activity">
                <li
                  v-for="event in activity.slice(0, 6)"
                  :key="event.id"
                  class="vault-activity__item"
                  :class="{ 'vault-activity__item--unread': !event.read }"
                >
                  <div>
                    <p class="vault-activity__title">{{ event.title }}</p>
                    <p class="vault-muted vault-muted--small">{{ event.detail }}</p>
                  </div>
                  <time class="vault-activity__time">{{ shortDate(event.createdAt) }}</time>
                </li>
              </ul>
            </q-card-section>
          </q-card>
        </section>

        <section aria-labelledby="vault-overview-title">
          <h2 id="vault-overview-title" class="vault-section-title">Overview</h2>
          <q-banner v-if="planError" rounded class="vault-banner vault-banner--warning" role="alert">
            <template #avatar><q-icon name="error_outline" /></template>
            Members and revenue cannot be shown until the membership plan loads. {{ planError }}
          </q-banner>
          <div v-else class="vault-grid">
            <q-card flat bordered class="vault-card">
              <q-card-section>
                <p class="vault-metric-label">Active members</p>
                <p class="vault-metric">{{ summary.active }}</p>
              </q-card-section>
            </q-card>
            <q-card flat bordered class="vault-card">
              <q-card-section>
                <p class="vault-metric-label">Recurring revenue</p>
                <p class="vault-metric">{{ summary.mrr.toFixed(3) }} HBD</p>
                <p class="vault-muted vault-muted--small">{{ recurrencePhrase }}</p>
              </q-card-section>
            </q-card>
            <q-card flat bordered class="vault-card">
              <q-card-section>
                <p class="vault-metric-label">Payments this period</p>
                <p class="vault-metric">{{ paymentsThisPeriod }}</p>
              </q-card-section>
            </q-card>
            <q-card flat bordered class="vault-card">
              <q-card-section>
                <p class="vault-metric-label">New members this period</p>
                <p class="vault-metric">{{ newMembers }}</p>
                <p class="vault-muted vault-muted--small">First payment in {{ period }}</p>
              </q-card-section>
            </q-card>
            <q-card flat bordered class="vault-card">
              <q-card-section>
                <p class="vault-metric-label">Renewals due in 7 days</p>
                <p class="vault-metric">{{ summary.expiring }}</p>
              </q-card-section>
            </q-card>
            <q-card flat bordered class="vault-card">
              <q-card-section>
                <p class="vault-metric-label">Next renewal</p>
                <p class="vault-metric vault-metric--small">{{ nextRenewal ? shortDate(nextRenewal.at) : 'None scheduled' }}</p>
                <p v-if="nextRenewal" class="vault-muted vault-muted--small">
                  @{{ nextRenewal.account }} · {{ nextRenewal.title }}
                </p>
              </q-card-section>
            </q-card>
            <q-card flat bordered class="vault-card">
              <q-card-section>
                <p class="vault-metric-label">Expired access</p>
                <p class="vault-metric">{{ summary.expired }}</p>
              </q-card-section>
            </q-card>
            <q-card flat bordered class="vault-card">
              <q-card-section>
                <p class="vault-metric-label">Last access update</p>
                <p class="vault-metric vault-metric--small">{{ lastBulletinLabel }}</p>
              </q-card-section>
            </q-card>
          </div>
          <div v-if="!planError && membershipLevels.length" class="vault-subsection vault-levels">
            <h3 id="vault-levels-title" class="vault-subtitle">Membership levels</h3>
            <div class="vault-table-wrap" role="region" aria-label="Membership levels" tabindex="0">
              <table class="vault-level-table" aria-labelledby="vault-levels-title">
                <caption class="vault-visually-hidden">
                  Active members, recurring revenue and next renewal by membership level
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Level</th>
                    <th scope="col">Active members</th>
                    <th scope="col">Recurring revenue</th>
                    <th scope="col">Next renewal</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="level in membershipLevels" :key="level.id">
                    <th scope="row">
                      <strong>{{ level.title }}</strong>
                      <span class="vault-muted vault-muted--small vault-level-price">{{ level.priceLabel || '—' }}</span>
                    </th>
                    <td>
                      {{ level.active }}
                      <span v-if="level.expiring" class="vault-level-note">· {{ level.expiring }} renewing soon</span>
                    </td>
                    <td>{{ level.mrr.toFixed(3) }} HBD</td>
                    <td>
                      <template v-if="level.nextRenewal">
                        {{ shortDate(level.nextRenewal) }}
                        <span v-if="level.nextRenewalAccount" class="vault-muted vault-muted--small vault-level-price">
                          @{{ level.nextRenewalAccount }}
                        </span>
                      </template>
                      <span v-else class="vault-muted">—</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section v-if="!vault && isOwner" aria-labelledby="vault-unlock-title">
          <h2 id="vault-unlock-title" class="vault-section-title">Unlock the vault</h2>
          <q-card flat bordered class="vault-card vault-card--pad">
            <q-card-section>
              <p class="vault-muted">
                The vault is encrypted on this device. Enter the passphrase to
                decrypt it into memory for this session. It is never stored by
                this page.
              </p>
              <form class="vault-inline-form" @submit.prevent="unlock">
                <q-input
                  ref="passphraseInput"
                  v-model="passphrase"
                  type="password"
                  outlined
                  dense
                  label="Vault passphrase"
                  autocomplete="current-password"
                  class="vault-input"
                />
                <q-btn type="submit" unelevated no-caps color="primary" label="Unlock vault" :loading="busy === 'unlock'" />
              </form>
              <p v-if="unlockError" class="vault-error" role="alert">{{ unlockError }}</p>
              <p class="vault-muted vault-muted--small">
                No vault on this device? Import your encrypted backup. Do not create a
                new vault for a blog that already sells memberships.
              </p>
              <q-btn
                flat
                no-caps
                color="primary"
                icon="upload"
                label="Import encrypted backup"
                @click="openAdvancedSection('vault-keys-title')"
              />
            </q-card-section>
          </q-card>
        </section>

        <q-banner v-if="waitingCount && nextStep.id !== 'pending'" rounded class="vault-banner vault-banner--pending">
          <template #avatar><q-icon name="notifications_active" /></template>
          <strong>{{ waitingCount }}</strong>
          {{ waitingCount === 1 ? 'new member needs' : 'new members need' }} access.
          <span v-if="pendingWaitLabel" class="vault-banner__wait">The oldest has been waiting {{ pendingWaitLabel }}.</span>
          <q-btn
            flat
            no-caps
            color="primary"
            label="Give access now"
            :disable="!vault || !isOwner || !plan || busy === 'issue'"
            :loading="busy === 'issue'"
            @click="issuePending"
          />
        </q-banner>

        <section aria-labelledby="vault-share-title">
          <h2 id="vault-share-title" class="vault-section-title">Share your membership</h2>
          <q-card flat bordered class="vault-card vault-share">
            <q-card-section>
              <p class="vault-muted">
                Send readers to your membership page, or share the subscribe link
                directly. Both open the page that collects the payment and issues access.
              </p>
              <div class="vault-share__row">
                <code>{{ membershipPageUrl }}</code>
                <q-btn dense no-caps outline color="primary" label="Copy page link" @click="copyText(membershipPageUrl)" />
                <q-btn dense no-caps flat color="primary" label="Open page" :to="membershipPagePath" />
              </div>
              <div v-if="subscribeShareUrl" class="vault-share__row">
                <code>{{ subscribeShareUrl }}</code>
                <q-btn dense no-caps outline color="primary" label="Copy subscribe link" @click="copyText(subscribeShareUrl)" />
              </div>
            </q-card-section>
          </q-card>
        </section>

        <section aria-labelledby="vault-subscribers-title">
          <h2 id="vault-subscribers-title" class="vault-section-title">Subscribers</h2>
          <q-card flat bordered class="vault-card">
            <q-card-section>
              <div class="vault-toolbar">
                <div>
                  <p v-if="!planError" class="vault-muted vault-muted--flush">
                    {{ filteredRows.length }}<template v-if="filteredRows.length !== rows.length"> of {{ rows.length }}</template>
                    subscriber{{ rows.length === 1 ? '' : 's'}} · {{ selected.length }} selected
                  </p>
                  <p v-if="historyTruncated" class="vault-error" role="alert">
                    Scanned {{ historyScanned }} history rows and hit the page cap. Older payments may be missing.
                  </p>
                  <q-btn
                    v-if="historyTruncated"
                    flat
                    dense
                    no-caps
                    color="primary"
                    icon="history"
                    label="Load older members"
                    :loading="busy === 'history'"
                    @click="loadOlderMembers"
                  />
                </div>
                <q-btn
                  flat
                  dense
                  no-caps
                  icon="download"
                  label="Members CSV"
                  :disable="!rows.length"
                  @click="downloadMembersCsv"
                />
                <q-btn
                  flat
                  dense
                  no-caps
                  icon="refresh"
                  label="Refresh"
                  :loading="busy === 'refresh'"
                  @click="load"
                />
              </div>
              <q-banner v-if="planError" rounded class="vault-banner vault-banner--warning" role="alert">
                <template #avatar><q-icon name="error_outline" /></template>
                Members cannot be shown until the membership plan loads. {{ planError }}
              </q-banner>
              <div v-else class="vault-filters">
                <q-input
                  v-model="memberQuery"
                  dense
                  outlined
                  clearable
                  label="Search members"
                  placeholder="Account or reader key"
                  class="vault-filters__search"
                >
                  <template #prepend><q-icon name="search" /></template>
                </q-input>
                <q-select
                  v-model="memberFilter"
                  :options="memberFilterOptions"
                  dense
                  outlined
                  emit-value
                  map-options
                  label="Show"
                  class="vault-filters__select"
                />
              </div>
              <div v-if="!planError" class="vault-table-wrap vault-table-wrap--members">
                <table class="vault-table">
                  <caption class="vault-visually-hidden">Subscribers derived from verified payments</caption>
                  <thead>
                    <tr>
                      <th scope="col"><span class="vault-visually-hidden">Select</span></th>
                      <th scope="col">Account</th>
                      <th scope="col">Last payment</th>
                      <th scope="col">Next payment</th>
                      <th scope="col">Grant</th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in visibleMemberRows" :key="row.readerKey + ':' + row.account">
                      <td>
                        <q-checkbox
                          v-model="selected"
                          :val="row.readerKey"
                          color="primary"
                          :aria-label="'Select @' + row.account"
                        />
                      </td>
                      <td>
                        @{{ row.account }}
                        <span v-if="row.devices && row.devices.length > 1" class="vault-muted">
                          · {{ row.devices.length }} devices
                        </span>
                      </td>
                      <td>{{ shortDate(row.lastPayment) }}</td>
                      <td>{{ row.nextPayment ? shortDate(row.nextPayment) : 'one-off' }}</td>
                      <td>
                        <span class="vault-pill" :class="'vault-pill--' + (row.blocked ? 'negative' : row.grantStatus)">
                          {{ row.blocked ? 'Blocked' : grantLabel(row) }}
                        </span>
                      </td>
                      <td>
                        <div class="vault-row-actions">
                          <q-btn
                            flat
                            dense
                            round
                            icon="more_horiz"
                            :aria-label="'Actions for @' + row.account"
                          >
                            <q-menu>
                              <q-list dense style="min-width: 12rem" role="group" aria-label="Member actions">
                                <q-item clickable v-close-popup @click="openMemberDetail(row)">
                                  <q-item-section>Details</q-item-section>
                                </q-item>
                                <template v-if="isOwner">
                                  <q-item
                                    v-if="row.blocked"
                                    clickable
                                    v-close-popup
                                    @click="restoreMember(row)"
                                  >
                                    <q-item-section>Restore access</q-item-section>
                                  </q-item>
                                  <template v-else>
                                    <q-item
                                      clickable
                                      v-close-popup
                                      :disable="busy === 'issue'"
                                      @click="reissueGrant(row)"
                                    >
                                      <q-item-section>Re-issue access</q-item-section>
                                    </q-item>
                                    <q-item
                                      v-if="row.amount"
                                      clickable
                                      v-close-popup
                                      @click="refundMember(row)"
                                    >
                                      <q-item-section>Refund</q-item-section>
                                    </q-item>
                                    <q-item clickable v-close-popup @click="copyCancelLink(row)">
                                      <q-item-section>Copy cancel link</q-item-section>
                                    </q-item>
                                    <q-item clickable v-close-popup @click="copyText(row.readerKey)">
                                      <q-item-section>Copy reader key</q-item-section>
                                    </q-item>
                                    <q-item clickable v-close-popup @click="revokeMember(row)">
                                      <q-item-section class="text-negative">Revoke access</q-item-section>
                                    </q-item>
                                  </template>
                                </template>
                              </q-list>
                            </q-menu>
                          </q-btn>
                        </div>
                      </td>
                    </tr>
                    <tr v-if="!filteredRows.length">
                      <td colspan="6" class="vault-empty">
                        <template v-if="!rows.length">
                          No members yet. Share your membership page above; a row
                          appears here after a reader’s first verified payment.
                        </template>
                        <template v-else>
                          No members match this search or filter.
                        </template>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div v-if="!planError" class="vault-member-cards">
                <q-card v-for="row in visibleMemberRows" :key="'card:' + row.readerKey + ':' + row.account" flat bordered class="vault-member-card">
                  <q-card-section>
                    <div class="vault-member-card__head">
                      <div>
                        <p class="vault-member-card__account">@{{ row.account }}</p>
                        <p class="vault-muted vault-muted--small">
                          {{ row.devices && row.devices.length > 1 ? row.devices.length + ' devices' : '1 device' }}
                        </p>
                      </div>
                      <span class="vault-pill" :class="'vault-pill--' + (row.blocked ? 'negative' : row.grantStatus)">
                        {{ row.blocked ? 'Blocked' : grantLabel(row) }}
                      </span>
                    </div>
                    <dl class="vault-facts">
                      <div><dt>Last payment</dt><dd>{{ shortDate(row.lastPayment) }}</dd></div>
                      <div><dt>Next payment</dt><dd>{{ row.nextPayment ? shortDate(row.nextPayment) : 'one-off' }}</dd></div>
                    </dl>
                    <div class="vault-row-actions">
                      <q-btn
                        flat
                        dense
                        no-caps
                        size="sm"
                        label="Details"
                        :aria-label="'Member details for @' + row.account"
                        @click="openMemberDetail(row)"
                      />
                      <q-btn
                        v-if="isOwner && row.blocked"
                        flat
                        dense
                        no-caps
                        size="sm"
                        color="primary"
                        label="Restore"
                        :aria-label="'Restore access for @' + row.account"
                        @click="restoreMember(row)"
                      />
                      <q-btn
                        v-if="isOwner && !row.blocked"
                        flat
                        dense
                        no-caps
                        size="sm"
                        label="Re-issue"
                        :aria-label="'Re-issue access for @' + row.account"
                        :disable="busy === 'issue'"
                        @click="reissueGrant(row)"
                      />
                      <q-btn
                        v-if="isOwner && !row.blocked && row.amount"
                        flat
                        dense
                        no-caps
                        size="sm"
                        label="Refund"
                        :aria-label="'Refund @' + row.account"
                        @click="refundMember(row)"
                      />
                      <q-btn
                        v-if="isOwner && !row.blocked"
                        flat
                        dense
                        no-caps
                        size="sm"
                        color="negative"
                        label="Revoke"
                        :aria-label="'Revoke access for @' + row.account"
                        @click="revokeMember(row)"
                      />
                    </div>
                  </q-card-section>
                </q-card>
                <div v-if="!filteredRows.length" class="vault-empty">
                  <template v-if="!rows.length">
                    No members yet. Share your membership page above; a card
                    appears here after a reader’s first verified payment.
                  </template>
                  <template v-else>
                    No members match this search or filter.
                  </template>
                </div>
              </div>
              <div v-if="hiddenMemberCount" class="vault-toolbar">
                <p class="vault-muted vault-muted--flush">
                  Showing {{ visibleMemberRows.length }} of {{ filteredRows.length }} members.
                </p>
                <q-btn
                  flat
                  dense
                  no-caps
                  color="primary"
                  icon="expand_more"
                  :label="'Show ' + nextMemberBatch + ' more'"
                  @click="showMoreMembers"
                />
              </div>
            </q-card-section>
          </q-card>
        </section>

        <section
          v-if="visibleAttentionPayments.length || dismissedAttentionCount"
          aria-labelledby="vault-attention-title"
        >
          <h2 id="vault-attention-title" class="vault-section-title">Payments needing attention</h2>
          <q-card flat bordered class="vault-card">
            <q-card-section>
              <div class="vault-toolbar">
                <p class="vault-muted vault-muted--flush">
                  <template v-if="visibleAttentionPayments.length">
                    {{ visibleAttentionPayments.length }} payment{{ visibleAttentionPayments.length === 1 ? '' : 's' }}
                    could not be applied. Duplicates were already used for a grant; an invalid
                    or failed renewal needs a manual grant or refund.
                  </template>
                  <template v-else>
                    All {{ dismissedAttentionCount }} dismissed payment{{ dismissedAttentionCount === 1 ? '' : 's' }} are hidden.
                  </template>
                </p>
                <div class="vault-row-actions">
                  <q-btn
                    v-if="visibleAttentionPayments.length"
                    flat
                    dense
                    no-caps
                    icon="done_all"
                    label="Dismiss all shown"
                    @click="dismissAllAttention"
                  />
                  <q-btn
                    v-if="dismissedAttentionCount"
                    flat
                    dense
                    no-caps
                    icon="restore"
                    label="Restore dismissed"
                    @click="restoreDismissals"
                  />
                </div>
              </div>
              <div v-if="visibleAttentionPayments.length" class="vault-table-wrap">
                <table class="vault-table">
                  <caption class="vault-visually-hidden">Payments that could not be applied</caption>
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">From</th>
                      <th scope="col">Amount</th>
                      <th scope="col">Why</th>
                      <th scope="col">Transaction</th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="payment in visibleAttentionPayments" :key="(payment.txid || '') + ':' + payment.code">
                      <td>{{ shortDate(payment.timestamp) }}</td>
                      <td>{{ payment.from ? '@' + payment.from : '—' }}</td>
                      <td>{{ payment.amount || '—' }}</td>
                      <td>{{ payment.code === 'duplicate' ? 'Already used for a grant' : payment.reason }}</td>
                      <td>
                        <router-link v-if="payment.txid" :to="'/tx/' + payment.txid">
                          {{ payment.txid.slice(0, 8) }}…
                        </router-link>
                        <span v-else>—</span>
                      </td>
                      <td>
                        <q-btn
                          flat
                          dense
                          no-caps
                          size="sm"
                          label="Dismiss"
                          :aria-label="'Dismiss payment ' + (payment.txid || payment.timestamp)"
                          @click="dismissAttention(payment)"
                        />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p class="vault-muted vault-muted--small">
                Dismissals are stored in this browser. Outgoing refunds and unrelated dust
                transfers are ignored automatically.
              </p>
            </q-card-section>
          </q-card>
        </section>

        <section aria-labelledby="vault-bulletins-title">
          <h2 id="vault-bulletins-title" class="vault-section-title">Member access</h2>
          <q-card flat bordered class="vault-card">
            <q-card-section>
              <dl class="vault-facts">
                <div><dt>Active members</dt><dd>{{ summary.active }}</dd></div>
                <div><dt>Waiting for access</dt><dd>{{ waitingCount }}</dd></div>
                <div><dt>Renewing soon</dt><dd>{{ expiringCount }}</dd></div>
                <div><dt>Last access update</dt><dd>{{ lastBulletinLabel }}</dd></div>
                <div><dt>Handled by</dt><dd>{{ relayActive ? '@' + (relayAccount || 'relay') : 'You' }}</dd></div>
              </dl>
              <p v-if="bulletinWarning" class="vault-error" role="alert">{{ bulletinWarning }}</p>
              <p v-if="!bulletinShardCount && grantTargetCount > 250" class="vault-error" role="alert">
                This issue targets {{ grantTargetCount }} entries. A single bulletin is capped at
                300 entries and about 60 KB; larger issuances switch to signed shards automatically.
              </p>
              <p v-if="bulletinTooLarge" class="vault-error" role="alert">This bulletin is too large for one comment. Split it into parts before publishing.</p>
              <p v-if="!vault && isOwner" class="vault-muted">Unlock the vault to wrap the ring key and update member access.</p>
              <div v-if="isOwner" class="vault-actions">
                <q-btn
                  unelevated
                  no-caps
                  color="primary"
                  label="Update member access"
                  :disable="!vault || !isOwner || !plan || busy === 'issue'"
                  :loading="busy === 'issue'"
                  @click="issueGrants"
                />
                <q-btn flat no-caps label="Refresh" :loading="busy === 'refresh'" @click="load" />
              </div>
              <details class="vault-advanced-details">
                <summary>Technical details</summary>
                <dl class="vault-facts">
                  <div><dt>Current period</dt><dd>{{ period || '—' }}</dd></div>
                  <div><dt>Current sequence</dt><dd>{{ currentSequence }}</dd></div>
                  <div><dt>Next sequence</dt><dd>{{ nextSequence }}</dd></div>
                  <div><dt>Entries</dt><dd>{{ bulletinEntries.length }}</dd></div>
                  <div><dt>Strategy</dt><dd>{{ bulletinStrategy }}</dd></div>
                  <div v-if="bulletinShardCount"><dt>Shards</dt><dd>{{ bulletinShardCount }}</dd></div>
                  <div><dt>Est. per change</dt><dd>{{ estimatedIssueLabel }}</dd></div>
                  <div><dt>Size</dt><dd>{{ bulletinBytes }} bytes</dd></div>
                  <div><dt>Signer</dt><dd>@{{ accountName }}</dd></div>
                </dl>
                <div v-if="isOwner" class="vault-actions">
                  <q-btn
                    flat
                    no-caps
                    color="primary"
                    label="Clean up old access updates"
                    :disable="!isOwner || cleanupBusy === 'cleanup'"
                    :loading="cleanupBusy === 'cleanup'"
                    @click="cleanupBulletins"
                  />
                </div>
                <p v-if="cleanupNotice" class="vault-muted vault-muted--small" role="status">{{ cleanupNotice }}</p>
                <p v-if="cleanupError" class="vault-error" role="alert">{{ cleanupError }}</p>
                <p class="vault-muted vault-muted--small">
                  An access update reuses the current comment when this account authored it, so
                  the sequence advances by editing it instead of posting another one. A new
                  comment and an <code>account_update2</code> pointer write are used only when the
                  current update belongs to another signer (for example a relay).
                </p>
              </details>
            </q-card-section>
          </q-card>
        </section>

        <details class="vault-advanced-tools" :open="advancedOpen" @toggle="advancedOpen = $event.target.open">
          <summary>Relay, keys and backups</summary>
          <p class="vault-muted vault-muted--small">
            Set up a relay for hands-off access, rotate keys, or export an encrypted
            backup. You do not need any of these to start selling memberships.
          </p>

          <div v-if="isOwner && relayActive" class="vault-subsection">
            <h3 class="vault-subtitle">Backup watcher</h3>
            <p class="vault-muted vault-muted--small">
              The relay already gives access automatically. This tab can also check
              while it stays open and the vault is unlocked.
            </p>
            <q-toggle v-model="autoIssue" color="primary" label="Watch in this tab too" />
            <p class="vault-auto__status" :class="'vault-auto__status--' + autoIssueState.tone" role="status">
              <q-icon :name="autoIssueState.running ? 'autorenew' : 'pause_circle'" size="16px" />
              {{ autoIssueState.label }}
            </p>
            <p class="vault-muted vault-muted--small">{{ autoIssueState.detail }}</p>
          </div>

        <section aria-labelledby="vault-relay-title">
          <h2 id="vault-relay-title" class="vault-section-title">Relay setup</h2>
          <q-card flat bordered class="vault-card">
            <q-card-section>
              <p class="vault-muted">
                A relay gives new members access while this dashboard is closed. It never
                receives your posting or active key and cannot move funds. It is optional; turning
                it off leaves the normal paywall.
              </p>

              <div class="vault-relay-status" role="status">
                <span class="vault-pill" :class="'vault-pill--' + relayService.tone">{{ relayService.label }}</span>
                <span class="vault-muted vault-muted--small">{{ relayService.detail }}</span>
              </div>
              <div v-if="relayHealth" class="vault-relay-status" role="status">
                <span class="vault-pill" :class="'vault-pill--' + relayHealth.tone">{{ relayHealth.label }}</span>
                <span class="vault-muted vault-muted--small">{{ relayHealth.detail }}</span>
              </div>
              <q-banner
                v-if="waitingCount && relayHealth && relayHealth.tone !== 'positive'"
                rounded
                class="vault-banner vault-banner--warning"
                role="alert"
              >
                <template #avatar><q-icon name="warning" /></template>
                <strong>{{ waitingCount }}</strong>
                {{ waitingCount === 1 ? 'member is' : 'members are' }} waiting for access,
                and the relay is not reporting healthy ({{ relayHealth.label }}). Check the
                relay before relying on automatic access.
              </q-banner>

              <p v-if="relayPaidLabel" class="vault-muted vault-muted--small">
                {{ relayPaidLabel }}
                <router-link v-if="relayProviderPath" :to="relayProviderPath" class="vault-relay-link">Open relay plan</router-link>
              </p>

              <template v-if="!relaySettings">
                <div class="vault-inline-form">
                  <q-input
                    v-model="relayAccount"
                    outlined
                    dense
                    label="Relay account"
                    hint="Your provider names this account. Never enter a private key here."
                    class="vault-input"
                  />
                  <q-input
                    v-model="relayUploadUrl"
                    outlined
                    dense
                    label="Relay upload URL"
                    hint="Prefilled by your provider listing."
                    class="vault-input"
                  />
                </div>
                <div class="vault-actions">
                  <q-btn unelevated no-caps color="primary" label="Turn on" :disable="!vault || !isOwner" :loading="busy === 'relay' || relaySyncBusy" @click="connectRelay" />
                  <q-btn flat no-caps label="I run my own relay" :disable="!isOwner" :loading="busy === 'relay'" @click="generateRelayCertificate(true)" />
                  <router-link to="/relays" class="vault-relay-link">Compare relay providers</router-link>
                </div>
                <p v-if="!vault" class="vault-muted vault-muted--small">
                  Unlock the vault above first; the bundle is encrypted in this browser.
                </p>
              </template>

              <template v-else>
                <div class="vault-actions">
                  <q-btn v-if="relayService.state !== 'on'" unelevated no-caps color="primary" :label="relayActionLabel" :disable="!vault || !isOwner" :loading="relaySyncBusy" @click="connectRelay" />
                  <q-btn v-else flat no-caps label="Refresh now" :disable="!vault || !isOwner" :loading="relaySyncBusy" @click="syncRelay()" />
                  <q-btn flat no-caps color="negative" label="Turn off" :disable="!isOwner || busy === 'relay'" @click="revokeRelayCertificate" />
                </div>
                <p v-if="!vault" class="vault-muted vault-muted--small">
                  Unlock the vault above to refresh automatic access.
                </p>
              </template>

              <p v-if="relayNotice" class="vault-muted vault-auto__ok" role="status">{{ relayNotice }}</p>
              <p v-if="relayError" class="vault-error" role="alert">
                {{ relayError }}
                <router-link v-if="relayProviderPath" :to="relayProviderPath" class="vault-relay-link">Open relay plan</router-link>
              </p>

              <details class="vault-relay-details">
                <summary>Relay details</summary>
                <dl class="vault-facts">
                  <div><dt>Certificate</dt><dd>{{ relayCertStatus.state }}</dd></div>
                  <div><dt>Relay account</dt><dd>{{ relayAccount ? '@' + relayAccount : 'not configured' }}</dd></div>
                  <div><dt>Posting key</dt><dd><code>{{ relayPublicKey || '—' }}</code></dd></div>
                  <div><dt>Certificate expires</dt><dd>{{ relayCertStatus.expiresAt ? shortDate(relayCertStatus.expiresAt) : '—' }}</dd></div>
                  <div><dt>Last bundle period</dt><dd>{{ relayState && relayState.uploadedPeriod ? relayState.uploadedPeriod : 'none' }}</dd></div>
                  <div><dt>Latest delegated bulletin</dt><dd>{{ relayLatestLabel }}</dd></div>
                  <div v-if="relayHealth"><dt>Live status</dt><dd>{{ relayHealth.detail }}</dd></div>
                  <div v-if="relayState && relayState.lastError"><dt>Last relay error</dt><dd>{{ relayState.lastError }}</dd></div>
                </dl>
                <p v-if="relayCertStatus.reason" class="vault-muted vault-muted--small">
                  Delegated bulletins are ignored in this state ({{ relayCertStatus.reason }}).
                </p>

                <div class="vault-inline-form">
                  <q-input
                    v-model="relayPassphrase"
                    type="password"
                    outlined
                    dense
                    label="Bundle passphrase for self-hosting"
                    hint="At least 12 characters; never the same as your vault passphrase."
                    autocomplete="new-password"
                    class="vault-input"
                  />
                  <q-btn flat no-caps label="Download bundle instead" :disable="!vault || !isOwner" @click="exportRelayBundle" />
                  <q-btn flat no-caps label="Re-issue certificate" :disable="!isOwner || busy === 'relay'" @click="generateRelayCertificate" />
                </div>

                <div class="vault-relay-handoff">
                  <h3 class="vault-subtitle">Self-hosted relay</h3>
                  <p class="vault-muted">
                    The same relay is open source. Download the bundle, send it and
                    its passphrase to your operator over a secure channel, and they
                    run the relay on a host they control. The relay also needs its
                    own public upload portal; <code>init</code> asks for that URL, or
                    pass <code>--portal-url</code>.
                  </p>
                  <pre class="vault-relay-commands"><code>{{ relayOperatorText }}</code></pre>
                  <div class="vault-actions">
                    <q-btn flat no-caps color="primary" label="Copy setup commands" @click="copyText(relayOperatorText)" />
                    <a :href="relayRepoUrl" target="_blank" rel="noopener noreferrer" class="vault-relay-link">Repository</a>
                    <a :href="relayOpsUrl" target="_blank" rel="noopener noreferrer" class="vault-relay-link">Operations guide</a>
                    <a :href="relayIntegrationUrl" target="_blank" rel="noopener noreferrer" class="vault-relay-link">Integration spec</a>
                  </div>
                </div>
              </details>
            </q-card-section>
          </q-card>
        </section>

        <section aria-labelledby="vault-keys-title">
          <h2 id="vault-keys-title" class="vault-section-title">Keys</h2>
          <q-card flat bordered class="vault-card">
            <q-card-section>
              <dl class="vault-facts">
                <div><dt>Ring key</dt><dd><code>{{ maskedRingKey }}</code></dd></div>
                <div><dt>Ring period</dt><dd>{{ vault ? vault.ringKid : 'locked' }}</dd></div>
                <div><dt>Content keys</dt><dd>{{ kids.length ? kids.join(', ') : 'locked' }}</dd></div>
              </dl>
              <div v-if="vault && isOwner" class="vault-actions">
                <q-btn flat no-caps color="warning" icon="lock" label="Lock vault now" @click="lockVault" />
              </div>

              <div class="vault-subsection">
                <h3 class="vault-subtitle">Rotate period</h3>
                <p class="vault-muted">A new content key and ring key for the next period. Old keys stay in the keyring for the archive.</p>
                <form class="vault-inline-form" @submit.prevent="rotate">
                  <q-input
                    v-model="rotatePassphrase"
                    type="password"
                    outlined
                    dense
                    label="Passphrase to save the rotated vault"
                    autocomplete="current-password"
                    class="vault-input"
                  />
                  <q-input
                    v-model="rotateConfirm"
                    type="password"
                    outlined
                    dense
                    label="Confirm passphrase"
                    autocomplete="current-password"
                    class="vault-input"
                  />
                  <q-btn type="submit" unelevated no-caps color="primary" label="Rotate period" :disable="!vault || !isOwner" :loading="busy === 'rotate'" />
                </form>
                <p class="vault-muted vault-muted--small">
                  A typo here re-encrypts the vault with a passphrase you did not
                  mean to set. Confirm it, and export a backup afterwards.
                </p>
              </div>

              <div class="vault-subsection">
                <h3 class="vault-subtitle">Backup</h3>
                <form class="vault-inline-form" @submit.prevent="exportVault">
                  <q-input
                    v-model="exportPassphrase"
                    type="password"
                    outlined
                    dense
                    label="Passphrase for the export"
                    autocomplete="current-password"
                    class="vault-input"
                  />
                  <q-input
                    v-model="exportConfirm"
                    type="password"
                    outlined
                    dense
                    label="Confirm export passphrase"
                    autocomplete="current-password"
                    class="vault-input"
                  />
                  <q-btn type="submit" outline no-caps color="primary" label="Export encrypted vault" :disable="!vault || !isOwner" :loading="busy === 'export'" />
                </form>
                <div class="vault-import">
                  <label class="vault-import-label" for="vault-import-file">Import vault</label>
                  <input id="vault-import-file" type="file" accept="application/json,.json" @change="pickImportFile" />
                  <q-input
                    v-model="importPassphrase"
                    type="password"
                    outlined
                    dense
                    label="Passphrase for the import"
                    autocomplete="current-password"
                    class="vault-input"
                  />
                  <q-btn outline no-caps color="primary" label="Import vault" :disable="!importFile || !isOwner" :loading="busy === 'import'" @click="importVault" />
                </div>
                <p v-if="keyError" class="vault-error" role="alert">{{ keyError }}</p>
              </div>
            </q-card-section>
          </q-card>
        </section>

        </details>

        <section aria-labelledby="vault-content-title">
          <h2 id="vault-content-title" class="vault-section-title">Premium content</h2>
          <q-card flat bordered class="vault-card">
            <q-card-section>
              <div v-if="contentError" class="vault-error" role="alert">{{ contentError }}</div>
              <div v-else-if="contentLoading" class="vault-muted">Loading premium posts…</div>
              <div v-else-if="!premiumPosts.length" class="vault-muted">No premium posts found in the latest posts.</div>
              <div v-else class="vault-table-wrap">
                <table class="vault-table">
                  <caption class="vault-visually-hidden">Members-only posts</caption>
                  <thead>
                    <tr>
                      <th scope="col">Post</th>
                      <th scope="col">Access</th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="post in premiumPosts" :key="post.permlink">
                      <td><router-link :to="'/@' + accountName + '/' + post.permlink">{{ post.title || post.permlink }}</router-link></td>
                      <td>{{ post.meta.mode === 'post' ? 'Whole post' : 'Section' }}</td>
                      <td>
                        <div v-if="isOwner" class="vault-row-actions">
                          <q-btn
                            flat
                            dense
                            no-caps
                            size="sm"
                            label="Edit"
                            :to="'/compose?edit=@' + accountName + '/' + post.permlink"
                          />
                          <q-btn
                            flat
                            dense
                            no-caps
                            size="sm"
                            label="View"
                            :to="'/@' + accountName + '/' + post.permlink"
                          />
                        </div>
                        <span v-else class="vault-muted">—</span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div v-if="isOwner" class="vault-actions">
                <q-btn outline no-caps color="primary" icon="edit" label="Write a members-only post" to="/compose" />
              </div>
              <p v-if="!contentError" class="vault-muted vault-muted--small">
                Editing a post loads the decrypted members-only text when this
                device has the content key; publishing the edit re-encrypts it with
                the current period key. The list covers the latest 100 posts.
              </p>
            </q-card-section>
          </q-card>
        </section>

        <section aria-labelledby="vault-revenue-title">
          <h2 id="vault-revenue-title" class="vault-section-title">Earnings</h2>
          <q-card flat bordered class="vault-card">
            <q-card-section>
              <q-banner v-if="planError" rounded class="vault-banner vault-banner--warning" role="alert">
                <template #avatar><q-icon name="error_outline" /></template>
                Earnings cannot be shown until the membership plan loads. {{ planError }}
              </q-banner>
              <template v-else>
                <div class="vault-grid vault-grid--compact">
                  <q-card flat bordered class="vault-card">
                    <q-card-section>
                      <p class="vault-metric-label">This period</p>
                      <p class="vault-metric">{{ revenueSummary.thisPeriod.toFixed(3) }} HBD</p>
                    </q-card-section>
                  </q-card>
                  <q-card flat bordered class="vault-card">
                    <q-card-section>
                      <p class="vault-metric-label">All time</p>
                      <p class="vault-metric">{{ revenueSummary.allTime.toFixed(3) }} HBD</p>
                    </q-card-section>
                  </q-card>
                  <q-card flat bordered class="vault-card">
                    <q-card-section>
                      <p class="vault-metric-label">Active recurring</p>
                      <p class="vault-metric">{{ revenueSummary.recurring.toFixed(3) }} HBD</p>
                      <p class="vault-muted vault-muted--small">{{ recurrencePhrase }}</p>
                    </q-card-section>
                  </q-card>
                </div>
                <p class="vault-muted vault-muted--small">
                  {{ payments.length }} verified {{ payments.length === 1 ? 'payment' : 'payments' }}
                  from the scanned payment history. The CSV is built in this browser.
                </p>
                <q-btn outline no-caps color="primary" label="Download payments CSV" :disable="!payments.length" @click="downloadCsv" />
              </template>
            </q-card-section>
          </q-card>
        </section>

        <section aria-labelledby="vault-settings-title">
          <h2 id="vault-settings-title" class="vault-section-title">Plan &amp; settings</h2>
          <q-card flat bordered class="vault-card">
            <q-card-section>
              <dl class="vault-facts">
                <div><dt>Price</dt><dd>{{ plan ? plan.priceLabel : vaultSettings.price }}</dd></div>
                <div><dt>Billing</dt><dd>{{ recurrencePhrase }}</dd></div>
                <div v-if="vaultSettings.productTitle"><dt>Name</dt><dd>{{ vaultSettings.productTitle }}</dd></div>
                <div v-if="plan"><dt>Payments</dt><dd>{{ plan.executions }} in total</dd></div>
              </dl>
              <p class="vault-muted">
                A new price applies to new subscriptions. Existing recurring payments
                keep their original amount until the reader cancels and creates a new one.
              </p>
              <q-btn outline no-caps color="primary" label="Edit plan and membership page" :to="setupPath" />
              <details class="vault-advanced-details">
                <summary>Technical details</summary>
                <dl class="vault-facts">
                  <div><dt>Product</dt><dd>{{ vaultSettings.product }}</dd></div>
                  <div><dt>Container</dt><dd>@{{ accountName }}/{{ vaultSettings.container }}</dd></div>
                  <div><dt>Recurrence</dt><dd>{{ plan ? plan.recurrence + ' hours' : vaultSettings.recurrence + ' hours' }}</dd></div>
                </dl>
              </details>
            </q-card-section>
          </q-card>
        </section>
      </template>

      <q-dialog v-model="memberDetailOpen" position="right" @hide="closeMemberDetail">
        <q-card v-if="memberDetail" class="vault-member-dialog">
          <q-card-section class="vault-member-dialog__head">
            <div>
              <p class="vault-kicker">Member</p>
              <h2 class="vault-member-dialog__title">@{{ memberDetail.account }}</h2>
              <p class="vault-muted vault-muted--small">
                {{ memberDetail.plan }} · {{ memberDetail.devices && memberDetail.devices.length > 1 ? memberDetail.devices.length + ' devices' : '1 device' }}
              </p>
            </div>
            <q-btn flat round dense icon="close" aria-label="Close member details" v-close-popup />
          </q-card-section>
          <q-card-section>
            <dl class="vault-facts">
              <div><dt>Access</dt><dd>{{ memberDetail.blocked ? 'Blocked' : grantLabel(memberDetail) }}</dd></div>
              <div><dt>Status</dt><dd>{{ memberDetail.active ? 'Active' : 'Expired' }}</dd></div>
              <div><dt>Reader key</dt><dd><code class="vault-break">{{ memberDetail.readerKey }}</code></dd></div>
              <div><dt>Thumbprint</dt><dd><code>{{ memberDetail.rkt }}</code></dd></div>
              <div><dt>Last payment</dt><dd>{{ shortDate(memberDetail.lastPayment) }}</dd></div>
              <div><dt>Next payment</dt><dd>{{ memberDetail.nextPayment ? shortDate(memberDetail.nextPayment) : 'one-off' }}</dd></div>
            </dl>

            <h3 class="vault-subtitle">Payment history</h3>
            <div v-if="memberDetailPayments.length" class="vault-table-wrap">
              <table class="vault-table">
                <caption class="vault-visually-hidden">Verified payments for @{{ memberDetail.account }}</caption>
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Amount</th>
                    <th scope="col">Transaction</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="payment in memberDetailPayments" :key="payment.txid || payment.timestamp">
                    <td>{{ shortDate(payment.timestamp) }}</td>
                    <td>{{ payment.amount }}</td>
                    <td>
                      <router-link v-if="payment.txid" :to="'/tx/' + payment.txid">
                        {{ payment.txid.slice(0, 8) }}…
                      </router-link>
                      <span v-else>—</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p v-else class="vault-muted vault-muted--small">
              No verified payments for this member in the current history window.
            </p>

            <div class="vault-actions">
              <q-btn
                v-if="isOwner && memberDetail.blocked"
                flat
                no-caps
                color="primary"
                label="Restore access"
                @click="restoreMember(memberDetail)"
              />
              <q-btn
                v-if="isOwner && !memberDetail.blocked"
                unelevated
                no-caps
                color="primary"
                label="Re-issue access"
                :disable="busy === 'issue'"
                :loading="busy === 'issue'"
                @click="reissueFromDetail"
              />
              <q-btn
                v-if="isOwner && !memberDetail.blocked && memberDetail.amount"
                flat
                no-caps
                label="Refund"
                @click="refundMember(memberDetail)"
              />
              <q-btn
                v-if="isOwner && !memberDetail.blocked"
                flat
                no-caps
                color="negative"
                label="Revoke access"
                @click="revokeMember(memberDetail)"
              />
              <q-btn
                flat
                no-caps
                label="Manage subscriptions"
                :to="'/subscriptions?account=' + memberDetail.account"
              />
            </div>
          </q-card-section>
        </q-card>
      </q-dialog>
    </div>
  </q-page>
</template>

<style scoped>
.vault-page {
  background: var(--c-bg);
}

.vault-shell {
  max-width: 1100px;
  margin: 0 auto;
  padding: 1.5rem 1rem 4rem;
}

.vault-crumb {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  margin-bottom: 1rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.vault-crumb a {
  color: var(--c-link);
  text-decoration: none;
}

.vault-head {
  margin-bottom: 1.2rem;
}

.vault-delivery {
  margin-bottom: 0.9rem;
}

.vault-delivery__card {
  border-left-width: 4px;
}

.vault-delivery__card--positive {
  border-left-color: var(--c-positive);
}

.vault-delivery__card--warning {
  border-left-color: var(--c-warning);
}

.vault-delivery__card--negative {
  border-left-color: var(--c-negative);
}

.vault-delivery__card--info {
  border-left-color: var(--c-primary);
}

.vault-delivery__row {
  display: flex;
  align-items: flex-start;
  gap: 0.8rem;
  flex-wrap: wrap;
}

.vault-delivery__icon {
  display: grid;
  place-items: center;
  width: 2.4rem;
  height: 2.4rem;
  border-radius: 999px;
  background: var(--c-surface-2);
  color: var(--c-primary);
  flex: 0 0 auto;
}

.vault-delivery__copy {
  flex: 1 1 18rem;
  min-width: 0;
}

.vault-delivery__kicker {
  margin: 0 0 0.2rem;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.vault-delivery__title {
  margin: 0;
  font-size: var(--fs-lg);
  line-height: 1.25;
}

.vault-delivery__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.7rem;
  padding-left: 3.2rem;
}

.vault-chip {
  display: inline-flex;
  align-items: center;
  padding: 0.18rem 0.55rem;
  border: 1px solid var(--c-border);
  border-radius: 999px;
  background: var(--c-surface-2);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.vault-chip--positive {
  border-color: color-mix(in srgb, var(--c-positive) 50%, var(--c-border));
  color: var(--c-positive);
}

.vault-chip--warning {
  border-color: color-mix(in srgb, var(--c-warning) 55%, var(--c-border));
  color: var(--c-warning);
}

.vault-chip--negative {
  border-color: color-mix(in srgb, var(--c-negative) 55%, var(--c-border));
  color: var(--c-negative);
}

.vault-jump {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin: 0 0 1.1rem;
}

.vault-jump a {
  padding: 0.25rem 0.6rem;
  border: 1px solid var(--c-border);
  border-radius: 999px;
  background: var(--c-surface);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  text-decoration: none;
}

.vault-jump a:hover,
.vault-jump a:focus-visible {
  border-color: var(--c-primary);
  color: var(--c-primary);
}

@media (max-width: 599px) {
  .vault-delivery__chips {
    padding-left: 0;
  }
}

.vault-kicker {
  margin: 0 0 0.25rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.vault-title {
  margin: 0;
  font-size: clamp(1.4rem, 3vw, 2rem);
  line-height: 1.2;
}

.vault-muted {
  margin: 0.4rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.vault-muted--small {
  font-size: var(--fs-xs);
}

.vault-muted--flush {
  margin: 0;
}

.vault-muted a {
  color: var(--c-link);
}

.vault-state {
  display: grid;
  justify-items: start;
  gap: 0.5rem;
  padding: 1.2rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-lg);
  background: var(--c-surface);
}

.vault-state h2 {
  margin: 0;
  font-size: var(--fs-md);
}

.vault-state p {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.vault-state__actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-top: 0.35rem;
}

.vault-banner {
  margin-bottom: 1rem;
  background: var(--c-surface-2);
  color: var(--c-text);
  border: 1px solid var(--c-border);
  font-size: var(--fs-sm);
}

.vault-banner--ok {
  border-color: var(--c-positive);
}

.vault-banner--warning {
  border-color: var(--c-warning);
}

.vault-banner--pending {
  border-color: var(--c-primary);
}

.vault-auto {
  margin-bottom: 1rem;
}

.vault-auto__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}

.vault-section-title--flush {
  margin-top: 0;
}

.vault-auto__ok {
  color: var(--c-positive);
}

.vault-auto__status {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0.7rem 0 0;
  font-size: var(--fs-sm);
  font-weight: 600;
}

.vault-auto__status--on {
  color: var(--c-positive);
}

.vault-auto__status--off,
.vault-auto__status--paused {
  color: var(--c-warning);
}

.vault-auto__status--info {
  color: var(--c-text-muted);
}

.vault-auto__detail {
  margin-top: 0.25rem;
}

.vault-next {
  margin-bottom: 1rem;
}

.vault-next__card {
  border-left: 4px solid var(--c-primary);
}

.vault-next__card--warning {
  border-left-color: var(--c-warning);
}

.vault-next__card--ok {
  border-left-color: var(--c-positive);
}

.vault-next__card--info {
  border-left-color: var(--c-border);
}

.vault-next__kicker {
  margin: 0 0 0.25rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.vault-next__title {
  margin: 0;
  font-size: var(--fs-md);
}

.vault-next__detail {
  max-width: 70ch;
}

.vault-next__stale {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  margin: 0.6rem 0 0;
  color: var(--c-warning);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.vault-next__actions {
  margin-top: 0.8rem;
}

.vault-banner__wait {
  margin-left: 0.3rem;
}

.vault-auto__batch {
  max-width: 220px;
  margin-top: 0.8rem;
}

.vault-section-title {
  margin: 1.6rem 0 0.6rem;
  font-size: var(--fs-md);
}

.vault-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 0.7rem;
}

.vault-card {
  background: var(--c-surface);
  border-color: var(--c-border);
}

.vault-card--pad {
  margin-top: 0.6rem;
}

.vault-metric-label {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

.vault-metric {
  margin: 0.3rem 0 0;
  font-size: var(--fs-xl);
  font-weight: 700;
  overflow-wrap: anywhere;
}

.vault-metric--small {
  font-size: var(--fs-base);
  font-weight: 600;
}

.vault-share__row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-top: 0.65rem;
}

.vault-share__row code {
  flex: 1 1 320px;
  min-width: 0;
  padding: 0.4rem 0.55rem;
  border: 1px solid var(--c-border);
  border-radius: 7px;
  background: var(--c-surface-2);
  font-size: var(--fs-xs);
  overflow-wrap: anywhere;
}

.vault-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  flex-wrap: wrap;
  margin-bottom: 0.6rem;
}

.vault-filters {
  display: flex;
  gap: 0.6rem;
  flex-wrap: wrap;
  align-items: center;
  margin-bottom: 0.8rem;
}

.vault-filters__search {
  flex: 1 1 18rem;
  min-width: 12rem;
}

.vault-filters__select {
  flex: 0 1 12rem;
  min-width: 10rem;
}

.vault-table-wrap {
  width: 100%;
  overflow-x: auto;
}

.vault-activity {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.5rem;
}

.vault-activity__item {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
  background: var(--c-surface-2);
}

.vault-activity__item--unread {
  border-color: color-mix(in srgb, var(--c-primary) 45%, var(--c-border));
}

.vault-activity__title {
  margin: 0;
  font-weight: 600;
  font-size: var(--fs-sm);
}

.vault-activity__time {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.vault-member-cards {
  display: none;
}

.vault-member-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.6rem;
}

.vault-member-card__account {
  margin: 0;
  font-weight: 600;
}

.vault-member-dialog {
  width: min(34rem, 92vw);
  max-width: 34rem;
}

.vault-member-dialog__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.6rem;
}

.vault-member-dialog__title {
  margin: 0.1rem 0 0;
  font-size: var(--fs-lg);
}

.vault-break {
  overflow-wrap: anywhere;
}

.vault-table,
.vault-level-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--fs-xs);
}

.vault-table th,
.vault-table td,
.vault-level-table th,
.vault-level-table td {
  padding: 0.5rem 0.55rem;
  border-bottom: 1px solid var(--c-border-subtle);
  text-align: left;
  vertical-align: middle;
  white-space: nowrap;
}

.vault-table th,
.vault-level-table th {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.vault-level-table tbody th {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
  text-transform: none;
  letter-spacing: 0;
  white-space: normal;
}

.vault-level-price {
  display: block;
}

.vault-level-note {
  color: var(--c-text-muted);
  white-space: normal;
}

.vault-table code {
  padding: 0.05rem 0.2rem;
  border-radius: 4px;
  background: var(--c-surface-2);
}

.vault-empty {
  padding: 1rem 0.5rem;
  color: var(--c-text-muted);
  white-space: normal;
}

.vault-row-actions {
  display: flex;
  flex-wrap: nowrap;
  gap: 0.15rem;
}

.vault-table-wrap--members .vault-table th,
.vault-table-wrap--members .vault-table td {
  white-space: nowrap;
}

.vault-pill {
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
  border: 1px solid var(--c-border);
  font-size: var(--fs-2xs);
}

.vault-pill--valid {
  border-color: var(--c-positive);
  color: var(--c-positive);
}

.vault-pill--expired,
.vault-pill--missing,
.vault-pill--warning {
  border-color: var(--c-warning);
  color: var(--c-warning);
}

.vault-pill--positive {
  border-color: var(--c-positive);
  color: var(--c-positive);
}

.vault-pill--negative {
  border-color: var(--c-warning);
  color: var(--c-warning);
}

.vault-pill--neutral {
  border-color: var(--c-border);
  color: var(--c-text-muted);
}

.vault-relay-status {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: baseline;
  margin: 0.4rem 0 0.6rem;
}

.vault-relay-details {
  margin-top: 1rem;
  padding-top: 0.8rem;
  border-top: 1px solid var(--c-border-subtle);
}

.vault-relay-details > summary {
  cursor: pointer;
  color: var(--c-link);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.vault-facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 0.7rem;
  margin: 0;
}

.vault-facts dt {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.vault-facts dd {
  margin: 0.2rem 0 0;
  font-size: var(--fs-sm);
  overflow-wrap: anywhere;
}

.vault-facts code {
  padding: 0.05rem 0.2rem;
  border-radius: 4px;
  background: var(--c-surface-2);
}

.vault-subsection {
  margin-top: 1.1rem;
  padding-top: 0.9rem;
  border-top: 1px solid var(--c-border-subtle);
}

.vault-subtitle {
  margin: 0 0 0.35rem;
  font-size: var(--fs-base);
}

.vault-inline-form {
  display: flex;
  gap: 0.5rem;
  align-items: flex-end;
  flex-wrap: wrap;
  margin-top: 0.6rem;
}

.vault-input {
  flex: 1 1 220px;
  max-width: 340px;
}

.vault-import {
  display: flex;
  gap: 0.5rem;
  align-items: flex-end;
  flex-wrap: wrap;
  margin-top: 0.7rem;
}

.vault-import-label {
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  align-self: center;
}

.vault-import input[type='file'] {
  max-width: 230px;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.vault-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.9rem;
}

.vault-relay-handoff {
  margin-top: 1rem;
  padding: 0.85rem;
  border: 1px solid var(--c-border);
  border-radius: 10px;
  background: var(--c-surface-2);
}

.vault-relay-commands {
  margin: 0.6rem 0 0;
  padding: 0.7rem 0.8rem;
  overflow-x: auto;
  border: 1px solid var(--c-code-border);
  border-radius: var(--radius-md);
  background: var(--c-code-bg);
  color: var(--c-code-text);
  font-family: var(--font-mono);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.vault-relay-steps {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 1.2rem;
  margin: 0 0 1rem;
  padding: 0;
  list-style: none;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.vault-relay-steps li {
  display: flex;
  gap: 0.4rem;
  align-items: center;
}

.vault-relay-step__num {
  display: inline-flex;
  width: 1.25rem;
  height: 1.25rem;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--c-border-strong);
  border-radius: 50%;
  font-size: var(--fs-2xs);
}

.vault-relay-step--done {
  color: var(--c-primary);
}

.vault-relay-step--done .vault-relay-step__num {
  border-color: var(--c-primary);
  background: color-mix(in srgb, var(--c-primary) 16%, transparent);
}

.vault-relay-link {
  align-self: center;
  color: var(--c-link);
  font-size: var(--fs-xs);
}

.vault-advanced-tools {
  margin-top: 1.6rem;
  padding-top: 0.8rem;
  border-top: 1px solid var(--c-border-subtle);
}

.vault-advanced-details {
  margin-top: 0.8rem;
  padding-top: 0.6rem;
  border-top: 1px solid var(--c-border-subtle);
}

.vault-advanced-details > summary {
  cursor: pointer;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.vault-advanced-tools > summary {
  cursor: pointer;
  color: var(--c-link);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.vault-error {
  margin: 0.6rem 0 0;
  color: var(--c-warning);
  font-size: var(--fs-xs);
}

.vault-visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 599px) {
  .vault-shell {
    padding: 1rem 0.75rem 3rem;
  }

  .vault-input {
    max-width: none;
  }
}

@media (max-width: 699px) {
  .vault-table-wrap--members {
    display: none;
  }

  .vault-member-cards {
    display: grid;
    gap: 0.6rem;
  }
}
</style>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { openLogin } from 'src/utils/openLogin'
import { csvCell } from 'src/utils/csv'
import { fetchAccount, fetchAccountHistoryFiltered, fetchAccountPosts, fetchAccounts, fetchPostContent } from 'src/services/chain/chainData'
import { hive } from 'src/services/hive/hive'
import { readBlogSettings, updateBlog } from 'src/services/blog/blogSettings'
import { readVaultSettings, vaultIsConfigured, vaultPlanList } from 'src/services/vault/vaultSettings'
import { isValidHiveAccountName } from 'src/services/blog/blogHost'
import { deleteCommentQueueItem } from 'src/services/comments'
import { planVaultCleanup } from 'src/services/vault/vaultCleanup'
import { blockVaultAccount, readVaultBlocks, unblockVaultAccount } from 'src/services/vault/vaultBlocks'
import { markVaultActivityRead, readVaultActivity, recordVaultActivity } from 'src/services/vault/vaultActivity'
import {
  requestVaultNotificationPermission,
  showVaultNotification,
  vaultNotificationPermission,
  vaultNotificationsSupported
} from 'src/services/vault/vaultAlerts'
import {
  clearVaultDismissals,
  dismissVaultPayment,
  dismissVaultPaymentsBefore,
  readVaultDismissals
} from 'src/services/vault/vaultDismissals'
import { formatOrderDate, parseProductRef } from 'src/services/shop/shopOrders'
import { deriveVaultPlan, parseVaultProduct } from 'src/services/vault/vaultProduct'
import { buildOneTimeTransferOperation, collectVaultPayments, periodFor, summarizeSubscriberLevels, summarizeSubscribers, vaultRecurrencePhrase } from 'src/services/vault/vaultPayments'
import { collectAccountHistory, collectHistorySinceIndex, VAULT_HISTORY_FILTER, vaultHistorySince } from 'src/services/account/accountHistory'
import {
  AUTO_ISSUE_BATCH_OPTIONS,
  hasQueuedVaultBulletin,
  readAutoIssueBatch,
  readAutoIssuePreference,
  shouldAutoIssue,
  writeAutoIssueBatch,
  writeAutoIssuePreference
} from 'src/services/vault/vaultAutoIssue'
import { autoIssueStatus, deliveryStatusFor, memberAccessCounts, newMembersThisPeriod, nextStepFor, pendingWaitSummary } from 'src/services/vault/vaultDashboard'
import {
  VAULT_RELAY_DEFAULT_PORTAL,
  VAULT_RELAY_INTEGRATION_URL,
  VAULT_RELAY_OPS_URL,
  VAULT_RELAY_REPO_URL
} from 'src/config/relay'
import { parseRelayAccountStatus, parseRelayProvider, relayHealthSummary } from 'src/services/vault/vaultRelayProvider'
import { relayOperatorCommands } from 'src/services/vault/vaultRelaySetup'
import {
  BULLETIN_MAX_BYTES,
  BULLETIN_MAX_ENTRIES,
  buildBulletinEntries,
  buildVaultBulletinBundle,
  buildVaultBulletinOperation,
  buildVaultBulletinPartOperation,
  buildVaultShardedBulletin,
  buildVaultShardOperation,
  bulletinFromReplies,
  isBulletinTooLarge,
  nextSeq,
  planShardUpdates,
  shardCountForEntries,
  subscriberRows
} from 'src/services/vault/vaultBulletin'
import { buildBulletinSigningPayload, bulletinPermlink, parseBulletin } from 'src/services/vault/vaultGrant'
import { readerKeyThumbprint, sha256Hex } from 'src/services/vault/vaultCrypto'
import { readReaderDevices, readRevokedReaderDevices } from 'src/services/vault/vaultDevices'
import { loadBulletinEntries, verifyBulletin } from 'src/services/vault/vaultUnlock'
import { postingPublicKeys, signVaultPayload, verifyVaultPayloadForAccount } from 'src/services/vault/vaultSigning'
import { getCreatorVault, lockCreatorVault, setCreatorVaultSession, unlockCreatorVault } from 'src/services/vault/vaultSession'
import { exportCreatorVault, importCreatorVault, rotatePeriod, saveCreatorVault } from 'src/services/vault/vaultKeys'
import {
  normalizePortalUrl,
  readRelayState,
  relayCertificateRenewalDue,
  relayNeedsBundle,
  relayPaymentSummary,
  relayServiceStatus,
  syncRelayBundle,
  writeRelayState
} from 'src/services/vault/vaultRelaySync'
import { parseVaultMetadata } from 'src/services/vault/vaultPayload'
import {
  buildRelayCertificate,
  createRelayBundle,
  latestDelegatedBulletin,
  relayCertificateFromAccount,
  relayCertificateStatus,
  signRelayCertificate,
  verifyRelayCertificate
} from 'src/services/vault/vaultRelay'

const PENDING_WINDOW_MS = 24 * 60 * 60 * 1000

function normalizeAccount (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function download (filename, text, type = 'application/json') {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}


export default {
  name: 'BlogVaultDashboard',
  data () {
    return {
      accountName: '',
      account: null,
      blogSettings: null,
      vaultSettings: null,
      configured: false,
      loading: true,
      error: '',
      plan: null,
      plans: [],
      planError: '',
      history: [],
      historyScanned: 0,
      historyTruncated: false,
      historyLoaded: false,
      historyCursor: 0,
      historyOldestIndex: 0,
      lastPaymentCheckAt: 0,
      paymentChecking: false,
      autoIssueRunning: false,
      rows: [],
      memberQuery: '',
      memberFilter: 'all',
      memberDisplayLimit: 100,
      invalidPayments: [],
      duplicatePayments: [],
      dismissals: { txids: [], before: '' },
      memberDetail: null,
      memberDetailOpen: false,
      activity: [],
      notificationPermission: vaultNotificationPermission(),
      summary: { active: 0, expiring: 0, expired: 0, mrr: 0, currency: 'HBD' },
      payments: [],
      period: '',
      nextSequence: 1,
      latestBulletin: null,
      currentBulletin: null,
      currentBulletinPermlink: '',
      currentBulletinAuthor: '',
      currentShards: [],
      currentBulletinRingId: '',
      bulletinError: '',
      cleanupBusy: '',
      cleanupNotice: '',
      cleanupError: '',
      premiumPosts: [],
      contentLoading: false,
      contentError: '',
      vault: null,
      passphrase: '',
      unlockError: '',
      rotatePassphrase: '',
      rotateConfirm: '',
      exportPassphrase: '',
      exportConfirm: '',
      importPassphrase: '',
      importFile: null,
      keyError: '',
      selected: [],
      busy: '',
      refreshingDevices: false,
      deviceRefreshAt: 0,
      actionNotice: '',
      actionError: '',
      autoIssue: true,
      autoIssueBatch: 30,
      autoIssueTimer: null,
      autoIssueLastAt: 0,
      autoIssueHoldUntil: 0,
      autoIssueNotice: '',
      autoIssueError: '',
      tabVisible: true,
      clockNow: Date.now(),
      clockTimer: null,
      relayAccount: '',
      relayPublicKey: '',
      relayPassphrase: '',
      relayUploadUrl: VAULT_RELAY_DEFAULT_PORTAL,
      relayBundleName: '',
      advancedOpen: false,
      relayCertificate: null,
      relayLatest: null,
      relayNotice: '',
      relayError: '',
      relayState: null,
      relayStatus: null,
      relayProviderDetected: '',
      relayProviderPrice: '',
      relayProviderHours: 0,
      relaySyncBusy: false,
      relayCatchUpBusy: false,
      connectMode: false
    }
  },
  computed: {
    loggedInUser () {
      return this.$hiveStore.user.username || ''
    },
    isOwner () {
      return Boolean(this.loggedInUser && this.loggedInUser === this.accountName)
    },
    setupPath () {
      return '/customise/blog' + (this.accountName ? '?account=' + this.accountName : '')
    },
    membershipPagePath () {
      const product = this.vaultSettings && this.vaultSettings.product
      return product ? '/@' + product : '/@' + this.accountName
    },
    membershipPageUrl () {
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://banksia.io'
      return origin + this.membershipPagePath
    },
    subscribeShareUrl () {
      const product = this.vaultSettings && this.vaultSettings.product
      if (!product) return ''
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://banksia.io'
      return origin + '/subscribe?blog=' + encodeURIComponent(this.accountName) +
        '&product=' + encodeURIComponent(product)
    },
    kids () {
      if (!this.vault || !this.vault.keyring) return []
      return Object.keys(this.vault.keyring)
    },
    maskedRingKey () {
      const key = this.vault && this.vault.ringKey
      if (typeof key !== 'string' || key.length < 8) return 'locked'
      return key.slice(0, 4) + '…' + key.slice(-4)
    },
    bulletinEntries () {
      const bulletin = this.currentBulletin || this.latestBulletin
      return bulletin && Array.isArray(bulletin.entries) ? bulletin.entries : []
    },
    currentSequence () {
      const bulletin = this.currentBulletin || this.latestBulletin
      return bulletin ? bulletin.seq : 'none'
    },
    autoIssueBatchOptions () {
      return AUTO_ISSUE_BATCH_OPTIONS.map(seconds => ({
        label: seconds + ' seconds',
        value: seconds
      }))
    },
    bulletinStrategy () {
      const bulletin = this.currentBulletin || this.latestBulletin
      if (!bulletin) return 'none'
      if (bulletin.v === 2) return 'sharded (v2)'
      if (Array.isArray(bulletin.parts) && bulletin.parts.length) return 'split parts (v1)'
      return 'single comment (v1)'
    },
    bulletinShardCount () {
      const bulletin = this.currentBulletin || this.latestBulletin
      return bulletin && bulletin.v === 2 ? Number(bulletin.shardCount) || 0 : 0
    },
    estimatedIssueBytes () {
      const count = this.grantTargetCount
      if (!count) return 0
      const bulletin = this.currentBulletin
      const willShard = (bulletin && bulletin.v === 2) || count > BULLETIN_MAX_ENTRIES
      if (willShard) {
        const shards = bulletin && bulletin.v === 2
          ? Number(bulletin.shardCount) || shardCountForEntries(count)
          : shardCountForEntries(count)
        const perShard = Math.ceil(count / shards)
        return perShard * 220 + shards * 50
      }
      return count * 240 + 300
    },
    estimatedIssueLabel () {
      const bytes = this.estimatedIssueBytes
      if (!bytes) return '—'
      return '~' + (bytes / 1024).toFixed(1) + ' KB'
    },
    bulletinBytes () {
      const bulletin = this.currentBulletin || this.latestBulletin
      if (!bulletin) return 0
      const raw = bulletin.v === 2 && this.latestBulletin ? this.latestBulletin : bulletin
      return new TextEncoder().encode(JSON.stringify({ app: 'banksia.io', banksia_vault_bulletin: raw })).length
    },
    bulletinTooLarge () {
      const bulletin = this.currentBulletin || this.latestBulletin
      if (!bulletin) return false
      const raw = bulletin.v === 2 && this.latestBulletin ? this.latestBulletin : bulletin
      if (raw && Array.isArray(raw.parts) && raw.parts.length) return false
      return isBulletinTooLarge(raw).tooLarge
    },
    bulletinWarning () {
      const bulletin = this.currentBulletin || this.latestBulletin
      if (!bulletin) return ''
      const raw = bulletin.v === 2 && this.latestBulletin ? this.latestBulletin : bulletin
      return isBulletinTooLarge(raw).reason
    },
    memberFilterOptions () {
      return [
        { label: 'All members', value: 'all' },
        { label: 'Needs access', value: 'pending' },
        { label: 'Active', value: 'active' },
        { label: 'Expiring soon', value: 'expiring' },
        { label: 'Expired', value: 'expired' },
        { label: 'Blocked', value: 'blocked' }
      ]
    },
    filteredRows () {
      const query = String(this.memberQuery || '').trim().toLowerCase().replace(/^@/, '')
      return this.rows.filter(row => {
        if (query) {
          const account = String(row.account || '').toLowerCase()
          const key = (String(row.readerKey || '') + ' ' + String(row.rkt || '')).toLowerCase()
          if (!account.includes(query) && !key.includes(query)) return false
        }
        if (this.memberFilter === 'blocked') return Boolean(row.blocked)
        if (this.memberFilter === 'all') return true
        if (row.blocked) return false
        if (this.memberFilter === 'pending') return Boolean(row.pending)
        if (this.memberFilter === 'active') return Boolean(row.active) && row.grantStatus === 'valid' && !row.pending
        if (this.memberFilter === 'expiring') return row.grantStatus === 'valid' && Boolean(row.pending)
        if (this.memberFilter === 'expired') return !row.active || row.grantStatus === 'expired'
        return true
      })
    },
    visibleMemberRows () {
      const limit = Math.max(1, Number(this.memberDisplayLimit) || 100)
      return this.filteredRows.slice(0, limit)
    },
    hiddenMemberCount () {
      return Math.max(0, this.filteredRows.length - this.visibleMemberRows.length)
    },
    nextMemberBatch () {
      return Math.min(100, this.hiddenMemberCount)
    },
    memberAccess () {
      return memberAccessCounts(this.rows)
    },
    /**
     * Everyone who still needs an issue: locked-out members plus valid grants
     * that renew inside the window. Auto-issue works on this union.
     */
    pendingCount () {
      return this.memberAccess.due
    },
    /** Members with no current grant (missing or expired), truly locked out. */
    waitingCount () {
      return this.memberAccess.waiting
    },
    /** Members whose valid grant renews soon; they still have access today. */
    expiringCount () {
      return this.memberAccess.expiring
    },
    attentionPayments () {
      return [...this.invalidPayments, ...this.duplicatePayments]
        .slice()
        .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
    },
    newMembers () {
      return newMembersThisPeriod(this.payments, this.period)
    },
    membershipMetrics () {
      return summarizeSubscriberLevels(this.rows, this.plans, { now: this.clockNow })
    },
    membershipLevels () {
      return this.membershipMetrics.levels
    },
    nextRenewal () {
      return this.membershipMetrics.nextRenewal
    },
    revenueSummary () {
      const valueOf = payment => {
        const label = String(payment && payment.amount || '')
        if (!/HBD$/i.test(label)) return 0
        return Number(label.split(/\s+/)[0]) || 0
      }
      let thisPeriod = 0
      let allTime = 0
      for (const payment of this.payments) {
        const value = valueOf(payment)
        if (!value) continue
        allTime += value
        if (periodFor(payment.timestamp) === this.period) thisPeriod += value
      }
      return { thisPeriod, allTime, recurring: Number(this.summary.mrr) || 0 }
    },
    visibleAttentionPayments () {
      const state = this.dismissals
      return this.attentionPayments.filter(payment => {
        const txid = String(payment.txid || '').trim()
        if (txid && state.txids.includes(txid)) return false
        if (!state.before) return true
        const time = Date.parse(String(payment.timestamp || ''))
        return !Number.isFinite(time) || time > Date.parse(state.before)
      })
    },
    dismissedAttentionCount () {
      return this.attentionPayments.length - this.visibleAttentionPayments.length
    },
    memberDetailPayments () {
      if (!this.memberDetail) return []
      const account = normalizeAccount(this.memberDetail.account)
      const readerKey = this.memberDetail.readerKey
      const exact = this.payments.filter(payment =>
        normalizeAccount(payment.from) === account && (!readerKey || payment.readerKey === readerKey))
      const matches = exact.length
        ? exact
        : this.payments.filter(payment => normalizeAccount(payment.from) === account)
      return matches.slice().sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
    },
    pendingWait () {
      // A near-expiry renewal still has a current grant, so it is not a member
      // waiting at the door. Only rows with a missing or expired grant count as
      // a wait; those are the ones where the oldest payment is meaningful.
      const waiting = this.rows.filter(row => row.pending && row.grantStatus !== 'valid' && !row.blocked && row.active !== false)
      return pendingWaitSummary(waiting, { now: this.clockNow })
    },
    pendingWaitLabel () {
      return this.pendingWait.count ? this.pendingWait.label : ''
    },
    pendingStale () {
      return Boolean(this.waitingCount && this.pendingWait.stale)
    },
    nextStep () {
      return nextStepFor({
        configured: this.configured,
        isOwner: this.isOwner,
        hasVault: Boolean(this.vault),
        hasPlan: Boolean(this.plan),
        pendingCount: this.waitingCount,
        subscriberCount: this.rows.length,
        oldestPendingMs: this.pendingWait.oldestMs,
        autoIssue: this.autoIssue,
        relayActive: this.relayActive,
        batchSeconds: this.autoIssueBatch
      })
    },
    notificationsSupported () {
      return vaultNotificationsSupported()
    },
    autoIssueState () {
      return autoIssueStatus({
        enabled: this.autoIssue,
        isOwner: this.isOwner,
        hasVault: Boolean(this.vault),
        hasPlan: Boolean(this.plan),
        pendingCount: this.pendingCount,
        batchSeconds: this.autoIssueBatch,
        visible: this.tabVisible,
        relayActive: this.relayActive
      })
    },
    paymentCheckLabel () {
      if (!this.lastPaymentCheckAt) return 'not yet'
      try {
        return new Date(this.lastPaymentCheckAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      } catch {
        return 'recently'
      }
    },
    recurrencePhrase () {
      return this.plan ? vaultRecurrencePhrase(this.plan.recurrence) : 'each period'
    },
    grantTargetCount () {
      const selected = new Set(this.selected)
      const rows = new Map()
      for (const row of this.rows.filter(row => row.active && !row.blocked)) {
        const account = normalizeAccount(row.account)
        if (!rows.has(account)) rows.set(account, row)
      }
      for (const row of this.rows.filter(row => selected.has(row.readerKey) && !row.blocked)) {
        rows.set(normalizeAccount(row.account), row)
      }
      const keys = new Set()
      for (const row of rows.values()) {
        const devices = Array.isArray(row.devices) && row.devices.length
          ? row.devices
          : [{ readerKey: row.readerKey }]
        for (const device of devices) {
          const readerKey = typeof device === 'string' ? device : device.readerKey
          if (readerKey) keys.add(readerKey)
        }
      }
      return keys.size
    },
    paymentsThisPeriod () {
      if (!this.period) return 0
      return this.rows.filter(row => periodFor(row.lastPayment) === this.period).length
    },
    lastBulletinLabel () {
      if (this.latestBulletin) return 'vault-' + this.latestBulletin.period + '-' + this.latestBulletin.seq
      if (this.vaultSettings && this.vaultSettings.bulletin && this.vaultSettings.bulletin.permlink) {
        return this.vaultSettings.bulletin.permlink
      }
      return 'none yet'
    },
    relaySettings () {
      return this.vaultSettings && this.vaultSettings.relay ? this.vaultSettings.relay : null
    },
    relayCertStatus () {
      if (!this.relaySettings) return { state: 'none', valid: false, expiresAt: '', reason: 'not-configured' }
      return relayCertificateStatus(this.relaySettings, { now: Date.now(), relayAccount: this.relayAccount })
    },
    relayLatestLabel () {
      const bulletin = this.relayLatest
      if (!bulletin) return 'none seen'
      return 'vault-' + bulletin.period + '-' + bulletin.seq
    },
    relayService () {
      return relayServiceStatus({
        configured: Boolean(this.relaySettings),
        certStatus: this.relayCertStatus,
        state: this.relayState,
        vault: this.vault,
        selfHosted: this.relaySelfHosted,
        payment: this.relayPayment,
        now: this.clockNow
      })
    },
    relayHealth () {
      if (!this.relayAccount) return null
      return relayHealthSummary(this.relayStatus, { now: this.clockNow })
    },
    relayActive () {
      return Boolean(this.relaySettings)
    },
    deliverySummary () {
      return deliveryStatusFor({
        relayConfigured: Boolean(this.relaySettings),
        relayAccount: this.relayAccount,
        service: this.relayService,
        health: this.relayHealth,
        autoIssue: this.autoIssue,
        hasVault: Boolean(this.vault)
      })
    },
    relaySelfHosted () {
      return Boolean(this.relayState && this.relayState.selfHosted)
    },
    relayProviderRef () {
      return (this.relayState && this.relayState.provider) || this.relayProviderDetected || ''
    },
    relayProviderPath () {
      return this.relayProviderRef ? '/relays/' + this.relayProviderRef : ''
    },
    relayPayment () {
      const reference = this.relayProviderRef
      if (!reference) return null
      return relayPaymentSummary(this.history, {
        blog: this.accountName,
        provider: reference.split('/')[0],
        product: reference,
        recurrenceHours: (this.relayState && this.relayState.providerHours) || this.relayProviderHours || 0,
        expectedAmount: this.relayProviderPrice,
        now: this.clockNow
      })
    },
    relayPaidLabel () {
      const payment = this.relayPayment
      if (payment && payment.found) {
        if (payment.amountShort) {
          return 'Last relay payment ' + payment.amountLabel + ' · provider plan ' + payment.expectedLabel + '.'
        }
        if (payment.paidUntil) {
          return (payment.overdue ? 'Relay payment was due ' : 'Relay paid until ') +
            this.shortDate(new Date(payment.paidUntil).toISOString()) + '.'
        }
        return 'Last relay payment ' + payment.amountLabel + '.'
      }
      if (this.relayProviderRef) return 'Relay plan: @' + this.relayProviderRef.split('/')[0]
      return ''
    },
    relayActionLabel () {
      const state = this.relayService.state
      if (state === 'off') return 'Turn on'
      if (state === 'payment') return 'Retry'
      return 'Fix now'
    },
    relayRepoUrl () {
      return VAULT_RELAY_REPO_URL
    },
    relayOpsUrl () {
      return VAULT_RELAY_OPS_URL
    },
    relayIntegrationUrl () {
      return VAULT_RELAY_INTEGRATION_URL
    },
    relayOperatorText () {
      const plans = this.vaultSettings ? vaultPlanList(this.vaultSettings) : []
      const products = plans
        .filter(plan => plan.enabled !== false && plan.product)
        .map(plan => plan.product)
      return relayOperatorCommands({
        blog: this.accountName,
        product: this.vaultSettings && this.vaultSettings.product,
        products,
        relayAccount: (this.relaySettings && this.relaySettings.delegate_account) || this.relayAccount,
        bundleName: this.relayBundleName || 'relay-bundle.json',
        container: this.vaultSettings && this.vaultSettings.container
      }).text
    }
  },
  created () {
    this.accountName = this.resolveAccount()
    this.activity = readVaultActivity(this.accountName)
    this.dismissals = readVaultDismissals(this.accountName)
    const relayPrefill = normalizeAccount(this.$route.query.relay)
    if (relayPrefill && isValidHiveAccountName(relayPrefill)) {
      this.relayAccount = relayPrefill
      this.advancedOpen = true
    }
    const uploadPrefill = String(this.$route.query.upload || '').trim()
    if (/^https:\/\//.test(uploadPrefill)) this.relayUploadUrl = uploadPrefill
    const providerPrefill = String(this.$route.query.provider || '').trim().toLowerCase()
    const providerValid = /^[a-z][a-z0-9.-]{2,15}\/[a-z0-9][a-z0-9._-]{0,255}$/.test(providerPrefill)
    const hoursPrefill = Number(this.$route.query.hours)
    this.relayState = writeRelayState(this.accountName, {
      ...(providerValid ? { provider: providerPrefill } : {}),
      ...(providerValid && Number.isInteger(hoursPrefill) && hoursPrefill >= 24 && hoursPrefill <= 8760
        ? { providerHours: hoursPrefill }
        : {}),
      ...(uploadPrefill && normalizePortalUrl(uploadPrefill) ? { portalUrl: normalizePortalUrl(uploadPrefill) } : {})
    })
    this.relayUploadUrl = this.relayState.portalUrl || this.relayUploadUrl
    if (this.$route.query.connect === '1') {
      this.advancedOpen = true
      this.connectMode = true
    }
    if (this.$route.hash === '#vault-relay-title') this.advancedOpen = true
    this.autoIssue = readAutoIssuePreference(this.accountName)
    this.autoIssueBatch = readAutoIssueBatch(this.accountName)
    this.updateMeta()
    this.tabVisible = typeof document === 'undefined' || document.visibilityState !== 'hidden'
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVaultVisibility)
    if (!this.loggedInUser) {
      this.loading = false
      return
    }
    // Waiting-time labels age while the tab is open, so refresh the clock once
    // a minute without re-reading the chain.
    if (typeof window !== 'undefined') {
      this.clockTimer = window.setInterval(() => { this.clockNow = Date.now() }, 60000)
    }
    this.load()
  },
  beforeUnmount () {
    this.stopAutoIssue()
    if (this.clockTimer && typeof window !== 'undefined') window.clearInterval(this.clockTimer)
    this.clockTimer = null
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVaultVisibility)
  },
  watch: {
    autoIssue (value) {
      writeAutoIssuePreference(this.accountName, value)
      if (value) this.startAutoIssue()
      else {
        this.stopAutoIssue()
        this.autoIssueNotice = ''
      }
    },
    autoIssueBatch (value) {
      writeAutoIssueBatch(this.accountName, value)
      this.startAutoIssue()
    },
    vault () {
      this.startAutoIssue()
    },
    isOwner () {
      this.startAutoIssue()
    },
    plan () {
      this.startAutoIssue()
    },
    pendingCount (value) {
      if (value > 0) this.autoIssueTick()
    },
    memberQuery () {
      this.memberDisplayLimit = 100
    },
    memberFilter () {
      this.memberDisplayLimit = 100
    }
  },
  methods: {
    signIn () {
      openLogin()
    },
    resolveAccount () {
      const requested = normalizeAccount(this.$route.query.account)
      if (requested && isValidHiveAccountName(requested)) return requested
      return normalizeAccount(this.loggedInUser)
    },
    async load () {
      if (!this.accountName) {
        this.error = 'A Hive account is required.'
        this.loading = false
        return
      }
      this.loading = true
      this.error = ''
      this.actionError = ''
      try {
        const account = await fetchAccount(this.accountName, { force: true })
        if (!account) throw new Error('@' + this.accountName + ' could not be loaded.')
        this.account = account
        const blog = readBlogSettings(account)
        const vault = readVaultSettings(account)
        this.blogSettings = blog.settings
        this.vaultSettings = vault.settings
        this.configured = vaultIsConfigured(vault.settings)
        this.vault = getCreatorVault(this.accountName)
        if (!this.configured) return
        await this.loadPlan()
        await this.loadBulletins()
        await this.loadRelayStatus()
        await this.loadSubscribers()
        await this.detectRelayProvider()
        this.loadContent()
      } catch (error) {
        this.error = error && error.message ? error.message : 'The dashboard could not be loaded.'
      } finally {
        this.loading = false
        this.startAutoIssue()
        // Repair a stale certificate or bundle in the background. This never
        // blocks the dashboard and does nothing while the vault is locked.
        this.catchUpRelay()
      }
    },
    async loadRelayStatus () {
      this.relayStatus = null
      if (!this.relayAccount) return
      try {
        const account = await fetchAccount(this.relayAccount, { force: true })
        this.relayStatus = parseRelayAccountStatus(account)
      } catch {
        this.relayStatus = null
      }
    },
    /**
     * Find the managed relay plan from payments the blog already made. Older
     * dashboards stored the relay account and portal but not the provider
     * product reference, so a real payment looked like "no subscription".
     */
    async detectRelayProvider () {
      this.relayProviderDetected = ''
      this.relayProviderPrice = ''
      this.relayProviderHours = 0
      if (!this.relayAccount || !Array.isArray(this.history)) return
      const candidates = new Map()
      for (const row of this.history) {
        const record = Array.isArray(row) ? row[1] : row
        const op = record && Array.isArray(record.op) ? record.op : null
        if (!op || op[0] !== 'transfer') continue
        const body = op[1]
        if (!body || normalizeAccount(body.from) !== normalizeAccount(this.accountName)) continue
        let product = ''
        try {
          const memo = JSON.parse(String(body.memo || ''))
          product = memo && typeof memo.product === 'string' ? memo.product : ''
        } catch {
          // Not a product memo; ignore.
        }
        if (!product) continue
        const [author, permlink] = product.split('/')
        if (!author || !permlink) continue
        const at = Date.parse(record.timestamp || '') || 0
        if (!candidates.has(product) || candidates.get(product).at < at) {
          candidates.set(product, { product, at })
        }
      }
      const refs = []
      if (this.relayState && this.relayState.provider) refs.push(this.relayState.provider)
      refs.push(...[...candidates.values()].sort((a, b) => b.at - a.at).map(item => item.product))
      for (const ref of [...new Set(refs)].slice(0, 8)) {
        const [author, permlink] = ref.split('/')
        try {
          const post = await fetchPostContent(author, permlink)
          const provider = parseRelayProvider(post)
          if (!provider || normalizeAccount(provider.relay && provider.relay.relayAccount) !== normalizeAccount(this.relayAccount)) continue
          this.relayProviderDetected = ref
          this.relayProviderPrice = provider.priceLabel || provider.amount || ''
          this.relayProviderHours = Number(provider.recurrenceHours) || 0
          this.relayState = writeRelayState(this.accountName, {
            provider: ref,
            providerHours: this.relayProviderHours
          })
          return
        } catch {
          // Try the next candidate.
        }
      }
    },
    async loadPlan () {
      this.plan = null
      this.plans = []
      this.planError = ''
      const configured = vaultPlanList(this.vaultSettings)
        .filter(plan => plan.enabled !== false && plan.product)
      if (!configured.length && this.vaultSettings.product) {
        configured.push({ id: 'member', product: this.vaultSettings.product })
      }
      if (!configured.length) {
        this.planError = 'The Vault product pointer is missing or invalid.'
        return
      }
      const loaded = []
      let lastError = ''
      for (const plan of configured) {
        const ref = parseProductRef(plan.product)
        if (!ref) {
          lastError = 'A Vault product pointer is missing or invalid.'
          continue
        }
        try {
          const post = await fetchPostContent(ref.author, ref.permlink)
          const product = parseVaultProduct(post)
          if (!product || product.status !== 1 || product.author !== this.accountName) {
            lastError = 'A membership product is missing, inactive or does not belong to this blog.'
            continue
          }
          const derived = deriveVaultPlan(post, {
            fallback: {
              executions: plan.executions,
              container: plan.container,
              archive: plan.archive
            }
          })
          if (!derived || derived.author !== this.accountName) {
            lastError = 'A membership product is missing, inactive or does not belong to this blog.'
            continue
          }
          loaded.push({
            ...derived,
            id: plan.id || derived.plan || 'member',
            title: plan.title || derived.title,
            product: derived.author + '/' + derived.permlink,
            container: plan.container || derived.container,
            archive: plan.archive || derived.archive,
            tier: derived.tier || plan.id || 'member',
            inherits: Array.isArray(derived.inherits) ? derived.inherits : []
          })
        } catch {
          lastError = 'A membership product could not be loaded.'
        }
      }
      if (!loaded.length) {
        this.planError = lastError || 'The product post could not be loaded.'
        return
      }
      this.plans = loaded
      this.plan = loaded[0]
    },
    async loadBulletins () {
      this.bulletinError = ''
      this.period = periodFor(new Date())
      try {
        const replies = await hive.api.callAsync('condenser_api.get_content_replies', [
          this.accountName,
          this.vaultSettings.container
        ])
        const list = Array.isArray(replies) ? replies : []
        this.latestBulletin = bulletinFromReplies(list)
        const parsed = list
          .map(reply => ({ reply, bulletin: parseBulletin(reply && reply.json_metadata) }))
          .filter(entry => entry.bulletin)
        const currentEntry = parsed
          .filter(entry => entry.bulletin.period === this.period)
          .sort((a, b) => b.bulletin.seq - a.bulletin.seq)[0] || null
        let current = currentEntry ? currentEntry.bulletin : null
        if (current) {
          // Verify before using the bulletin for sequence display or cleanup.
          // A third-party high-sequence comment must never drive a destructive
          // action or make the dashboard skip its own current grant.
          const verified = await verifyBulletin({ bulletin: current, allowDelegation: true })
          if (!verified.ok) {
            this.bulletinError = 'The current bulletin could not be verified.'
            current = null
          } else if (current.v === 2 || (Array.isArray(current.parts) && current.parts.length)) {
            // The manifest carries the signed part/shard hashes; merge them so
            // the dashboard sees every grant rather than treating a split
            // bulletin as empty.
            const merged = await loadBulletinEntries({ bulletin: current, all: true })
            if (merged) current = merged
            else this.bulletinError = 'The bulletin parts or shards could not be verified.'
          }
        }
        this.nextSequence = Math.max(
          Number(nextSeq(list, this.period)) || 1,
          current ? Number(current.seq) + 1 : 1
        )
        this.currentShards = Array.isArray(current && current.shards) ? current.shards : []
        this.currentBulletinRingId = current && typeof current.ringId === 'string' ? current.ringId : ''
        this.currentBulletin = current
        this.currentBulletinPermlink = currentEntry ? String(currentEntry.reply.permlink || '') : ''
        this.currentBulletinAuthor = currentEntry
          ? String(currentEntry.reply.author || '').trim().replace(/^@/, '').toLowerCase()
          : ''
        const certificate = relayCertificateFromAccount(this.account)
        this.relayCertificate = certificate
        this.relayAccount = certificate ? certificate.delegate_account : (this.vaultSettings.relay ? this.vaultSettings.relay.delegate_account : '')
        this.relayPublicKey = certificate ? certificate.delegate : ''
        this.relayLatest = latestDelegatedBulletin(list, {
          blog: this.accountName,
          relayAccount: this.relayAccount
        })
      } catch {
        this.bulletinError = 'The bulletin container could not be loaded. Grants cannot be issued until it is available.'
      }
    },
    /**
     * Merge history rows by account-history index and keep both ends of the
     * window. The same helper serves a fresh scan, an incremental refresh and
     * the "load older members" continuation, so the cursor and oldest index
     * cannot drift apart.
     */
    mergeHistoryRows (rows) {
      const merged = new Map()
      const record = row => {
        const index = Number(Array.isArray(row) ? row[0] : NaN)
        if (Number.isInteger(index)) merged.set(index, row)
      }
      for (const row of this.history) record(row)
      for (const row of Array.isArray(rows) ? rows : []) record(row)
      const history = [...merged.values()].sort((a, b) => {
        const ai = Number(Array.isArray(a) ? a[0] : 0)
        const bi = Number(Array.isArray(b) ? b[0] : 0)
        return ai - bi
      })
      this.history = history
      this.historyCursor = history.reduce((max, row) => {
        const index = Number(Array.isArray(row) ? row[0] : 0)
        return Number.isInteger(index) && index > max ? index : max
      }, 0)
      this.historyOldestIndex = history.reduce((min, row) => {
        const index = Number(Array.isArray(row) ? row[0] : 0)
        if (!Number.isInteger(index) || index <= 0) return min
        return min === 0 || index < min ? index : min
      }, 0)
      return history
    },
    async loadSubscribers () {
      if (!this.plan || !this.plans.length) {
        this.rows = []
        this.summary = { active: 0, expiring: 0, expired: 0, mrr: 0, currency: 'HBD' }
        return
      }
      try {
        const collected = await collectAccountHistory({
          account: this.accountName,
          fetchPage: (name, options) => fetchAccountHistoryFiltered(name, { ...options, ...VAULT_HISTORY_FILTER }),
          pages: 10,
          since: vaultHistorySince()
        })
        this.history = []
        const history = this.mergeHistoryRows(collected.rows)
        this.historyLoaded = true
        this.historyScanned = collected.scanned
        this.historyTruncated = collected.truncated
        this.memberDisplayLimit = 100
        this.lastPaymentCheckAt = Date.now()
        await this.rebuildRows(history, { withDevices: true, initial: true })
      } catch {
        this.actionError = 'Subscriber history could not be loaded.'
      }
    },
    /**
     * Rebuild subscriber rows from the in-memory history. Device metadata is
     * only re-read when a payment is new; ordinary refreshes keep the rows they
     * already have so a 30-second timer does not hammer Hive.
     */
    async rebuildRows (history, { withDevices = false, initial = false } = {}) {
      const now = Date.now()
      const knownTxids = new Set((this.payments || []).map(payment => payment.txid).filter(Boolean))
      const blocked = this.blockedAccounts()
      const plans = this.plans.length ? this.plans : [this.plan]
      const rowMap = new Map()
      for (const plan of plans) {
        for (const row of subscriberRows(history, plan, { now })) {
          const key = (row.readerKey ? 'key:' + row.readerKey : 'account:' + normalizeAccount(row.account)) + ':' + (row.sub || '')
          const existing = rowMap.get(key)
          if (!existing || Date.parse(row.lastPayment) > Date.parse(existing.lastPayment)) {
            rowMap.set(key, { ...row, planId: plan.id || plan.plan, planTitle: plan.title })
          }
        }
      }
      const rows = [...rowMap.values()].map(row => ({
        ...row,
        blocked: blocked.has(normalizeAccount(row.account))
      }))
      const prepared = withDevices ? await this.attachDeviceKeys(rows) : this.reuseDevices(rows)
      this.rows = await this.enrichRows(prepared, now)
      this.summary = summarizeSubscribers(this.rows, { now })
      const paymentMap = new Map()
      const invalid = []
      const duplicate = []
      for (const plan of plans) {
        const payments = collectVaultPayments(history, plan, { now })
        for (const payment of payments.payments) {
          const key = payment.txid || [payment.from, payment.timestamp, payment.amount, plan.id].join(':')
          if (!paymentMap.has(key)) paymentMap.set(key, { ...payment, planId: plan.id || plan.plan, planTitle: plan.title })
        }
        invalid.push(...payments.invalid)
        duplicate.push(...payments.duplicates)
      }
      this.payments = [...paymentMap.values()]
      this.invalidPayments = invalid
      this.duplicatePayments = duplicate
      if (!initial) {
        for (const payment of this.payments.filter(item => item.txid && !knownTxids.has(item.txid)).slice(0, 5)) {
          this.recordActivity({
            id: 'pay:' + payment.txid,
            type: 'payment',
            title: 'New member payment',
            detail: '@' + payment.from + ' paid ' + payment.amount,
            href: '/settings/blog/vault?account=' + encodeURIComponent(this.accountName)
          })
        }
      }
    },
    recordActivity (event) {
      if (!this.accountName || !event || !event.id) return
      this.activity = recordVaultActivity(this.accountName, event)
      if (this.notificationPermission === 'granted') {
        showVaultNotification(event.title, event.detail, {
          tag: event.id,
          href: event.href || '/settings/blog/vault?account=' + encodeURIComponent(this.accountName)
        })
      }
    },
    markActivityRead () {
      this.activity = markVaultActivityRead(this.accountName)
    },
    dismissAttention (payment) {
      if (!payment) return
      if (payment.txid) this.dismissals = dismissVaultPayment(this.accountName, payment)
      else this.dismissals = dismissVaultPaymentsBefore(this.accountName, payment.timestamp)
      this.actionNotice = 'Payment dismissed from this browser.'
    },
    dismissAllAttention () {
      const newest = this.visibleAttentionPayments.reduce((latest, payment) => {
        const time = Date.parse(String(payment.timestamp || ''))
        return Number.isFinite(time) && time > latest ? time : latest
      }, 0)
      if (!newest) return
      this.dismissals = dismissVaultPaymentsBefore(this.accountName, new Date(newest).toISOString())
      this.actionNotice = 'Dismissed payments up to ' + this.shortDate(new Date(newest).toISOString()) + '.'
    },
    restoreDismissals () {
      this.dismissals = clearVaultDismissals(this.accountName)
      this.actionNotice = 'Dismissed payments restored.'
    },
    async enableVaultAlerts () {
      const granted = await requestVaultNotificationPermission()
      this.notificationPermission = vaultNotificationPermission()
      if (granted) this.actionNotice = 'Desktop alerts are on for this browser.'
      else if (this.notificationPermission === 'denied') this.actionNotice = 'Desktop alerts were blocked in the browser settings.'
    },
    reuseDevices (rows) {
      const previous = new Map()
      for (const row of Array.isArray(this.rows) ? this.rows : []) {
        const key = row.readerKey + ':' + normalizeAccount(row.account)
        if (Array.isArray(row.devices)) {
          previous.set(key, {
            devices: row.devices,
            revoked: Array.isArray(row.revoked) ? row.revoked : []
          })
        }
      }
      return (Array.isArray(rows) ? rows : []).map(row => {
        const saved = previous.get(row.readerKey + ':' + normalizeAccount(row.account))
        return saved ? { ...row, devices: saved.devices, revoked: saved.revoked } : row
      })
    },
    /**
     * Fetch payments newer than the last known history row. This is what makes
     * auto-issue see a payment that arrives after the dashboard loaded; the
     * full scan only runs on load or an explicit refresh.
     */
    async refreshSubscribers ({ force = false } = {}) {
      if (!this.plan || !this.accountName) return false
      if (this.paymentChecking) return false
      if (!this.historyLoaded) {
        await this.loadSubscribers()
        return false
      }
      this.paymentChecking = true
      try {
        const collected = await collectHistorySinceIndex({
          account: this.accountName,
          fetchPage: (name, options) => fetchAccountHistoryFiltered(name, { ...options, ...VAULT_HISTORY_FILTER }),
          afterIndex: this.historyCursor,
          pages: force ? 10 : 3,
          limit: force ? 1000 : 100,
          force: true
        })
        this.lastPaymentCheckAt = Date.now()
        this.historyScanned += collected.scanned
        if (!collected.rows.length) return false
        const history = this.mergeHistoryRows(collected.rows)
        await this.rebuildRows(history, { withDevices: true })
        return true
      } catch {
        if (force) this.actionError = 'New payments could not be checked.'
        return false
      } finally {
        this.paymentChecking = false
      }
    },
    /**
     * Continue the account-history scan below the oldest row already held.
     * This is ordinary read pagination: each press fetches up to 10 more pages
     * and merges them, so a creator with more than the initial 10,000 rows can
     * reach every active member instead of relying on a HAF index.
     */
    async loadOlderMembers () {
      if (!this.plan || !this.accountName || this.busy) return
      const oldest = Number(this.historyOldestIndex)
      if (!Number.isInteger(oldest) || oldest <= 1) {
        this.historyTruncated = false
        return
      }
      this.busy = 'history'
      try {
        const collected = await collectAccountHistory({
          account: this.accountName,
          fetchPage: (name, options) => fetchAccountHistoryFiltered(name, { ...options, ...VAULT_HISTORY_FILTER }),
          pages: 10,
          since: vaultHistorySince(),
          from: oldest - 1
        })
        this.historyScanned += collected.scanned
        this.historyTruncated = collected.truncated
        if (!collected.rows.length) return
        const history = this.mergeHistoryRows(collected.rows)
        await this.rebuildRows(history, { withDevices: true })
      } catch {
        this.actionError = 'Older subscriber history could not be loaded.'
      } finally {
        this.busy = ''
      }
    },
    showMoreMembers () {
      this.memberDisplayLimit += 100
    },
    async attachDeviceKeys (rows) {
      const list = Array.isArray(rows) ? rows : []
      const names = [...new Set(list.map(row => normalizeAccount(row.account)).filter(Boolean))]
      const accounts = new Map()
      for (let index = 0; index < names.length; index += 1000) {
        try {
          const batch = await fetchAccounts(names.slice(index, index + 1000), { force: true })
          for (const account of Array.isArray(batch) ? batch : []) {
            if (account && account.name) accounts.set(normalizeAccount(account.name), account)
          }
        } catch {
          // Fall back to the payment key when account metadata is unavailable.
        }
      }
      return list.map(row => {
        const account = accounts.get(normalizeAccount(row.account))
        const metadata = account && account.posting_json_metadata
        const registered = readReaderDevices(metadata, this.accountName)
        const revoked = readRevokedReaderDevices(metadata, this.accountName)
        const revokedSet = new Set(revoked)
        const keys = []
        const seen = new Set()
        for (const key of [row.readerKey, ...registered]) {
          if (typeof key !== 'string' || !key || seen.has(key) || revokedSet.has(key)) continue
          seen.add(key)
          keys.push(key)
        }
        const fallback = revokedSet.has(row.readerKey) ? [] : [row.readerKey].filter(Boolean)
        return { ...row, devices: keys.length ? keys : fallback, revoked }
      })
    },
    async refreshDeviceKeys () {
      if (this.refreshingDevices || !this.rows.length) return
      const now = Date.now()
      // Metadata reads are bulk, but still a network cost. Refresh at most once
      // a minute; a manual dashboard refresh bypasses this path.
      if (this.deviceRefreshAt && now - this.deviceRefreshAt < 60000) return
      this.refreshingDevices = true
      this.deviceRefreshAt = now
      try {
        const withDevices = await this.attachDeviceKeys(this.rows)
        this.rows = await this.enrichRows(withDevices, now)
      } finally {
        this.refreshingDevices = false
      }
    },
    async enrichRows (rows, now) {
      const entries = this.bulletinEntries
      const plansById = new Map((this.plans || []).map(plan => [String(plan.id || plan.plan || 'member'), plan]))
      return Promise.all(rows.map(async row => {
        const plan = plansById.get(String(row.planId || '')) || this.plan
        const tiers = new Set([
          String((plan && (plan.tier || plan.plan)) || 'member').trim() || 'member',
          ...((plan && Array.isArray(plan.inherits)) ? plan.inherits : [])
        ])
        const keys = Array.isArray(row.devices)
          ? row.devices
          : [row.readerKey].filter(Boolean)
        const devices = []
        for (const readerKey of keys) {
          let rkt = ''
          try {
            rkt = await readerKeyThumbprint(readerKey)
          } catch {
            rkt = ''
          }
          const entry = rkt
            ? entries.find(item => item.rkt === rkt &&
                tiers.has(String(item.tier || '').trim() || 'member'))
            : null
          const expires = entry ? entry.expires : ''
          const expiryMs = Date.parse(expires)
          let grantStatus = 'missing'
          if (entry) grantStatus = Number.isFinite(expiryMs) && expiryMs > now ? 'valid' : 'expired'
          devices.push({
            readerKey,
            rkt,
            grantExpires: expires,
            grantStatus,
            pending: !entry || !Number.isFinite(expiryMs) || expiryMs <= now + PENDING_WINDOW_MS
          })
        }
        const primary = devices.find(device => device.readerKey === row.readerKey) || devices[0] || {}
        const grantStatus = devices.some(device => device.grantStatus === 'missing')
          ? 'missing'
          : devices.some(device => device.grantStatus === 'expired')
              ? 'expired'
              : 'valid'
        return {
          ...row,
          devices,
          rkt: primary.rkt || '',
          grantExpires: primary.grantExpires || '',
          grantStatus,
          pending: devices.some(device => device.pending)
        }
      }))
    },
    async loadContent () {
      this.contentLoading = true
      this.contentError = ''
      try {
        // Hivemind caps get_account_posts at 20 per page.
        const posts = []
        const seen = new Set()
        let cursor = null
        for (let page = 0; page < 5; page++) {
          const params = { account: this.accountName, sort: 'posts', limit: 20 }
          if (cursor) {
            params.start_author = cursor.author
            params.start_permlink = cursor.permlink
          }
          const rows = await fetchAccountPosts(params)
          const list = Array.isArray(rows) ? rows : []
          for (const post of list) {
            if (!post || !post.permlink || seen.has(post.permlink)) continue
            seen.add(post.permlink)
            posts.push(post)
          }
          if (list.length < 20) break
          const last = list[list.length - 1]
          if (!last || !last.author || !last.permlink) break
          cursor = { author: last.author, permlink: last.permlink }
        }
        this.premiumPosts = posts
          .map(post => {
            const meta = parseVaultMetadata(post && post.json_metadata)
            if (!meta) return null
            return {
              permlink: post.permlink,
              title: post.title,
              meta
            }
          })
          .filter(Boolean)
      } catch {
        this.contentError = 'Premium posts could not be loaded.'
      } finally {
        this.contentLoading = false
      }
    },
    async unlock () {
      this.unlockError = ''
      if (!this.passphrase) {
        this.unlockError = 'Enter the vault passphrase.'
        return
      }
      this.busy = 'unlock'
      try {
        this.vault = await unlockCreatorVault(this.accountName, this.passphrase)
        this.passphrase = ''
        this.actionNotice = 'Vault unlocked for this session.'
        this.startAutoIssue()
        this.catchUpRelay()
      } catch (error) {
        this.unlockError = error && error.message ? error.message : 'The vault could not be unlocked.'
      } finally {
        this.busy = ''
      }
    },
    lockVault () {
      lockCreatorVault()
      this.vault = null
      this.passphrase = ''
      this.actionNotice = 'Vault locked on this device.'
      this.stopAutoIssue()
    },
    autoIssueInterval () {
      // Background tabs are usually throttled by the browser; poll less often
      // but keep issuing while the tab is left open.
      const base = Math.max(1, Number(this.autoIssueBatch) || 30) * 1000
      return typeof document !== 'undefined' && document.visibilityState === 'hidden'
        ? base * 2
        : base
    },
    onVaultVisibility () {
      if (typeof document !== 'undefined') this.tabVisible = document.visibilityState !== 'hidden'
      this.startAutoIssue()
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') this.autoIssueTick()
    },
    startAutoIssue () {
      this.stopAutoIssue()
      if (!this.autoIssue || !this.isOwner || !this.vault || !this.plan) return
      this.autoIssueTick()
      if (typeof window !== 'undefined') {
        this.autoIssueTimer = window.setInterval(() => this.autoIssueTick(), this.autoIssueInterval())
      }
    },
    stopAutoIssue () {
      if (this.autoIssueTimer && typeof window !== 'undefined') window.clearInterval(this.autoIssueTimer)
      this.autoIssueTimer = null
    },
    async autoIssueTick () {
      if (!this.autoIssue || !this.isOwner || !this.vault || !this.plan) return
      if (this.autoIssueRunning) return
      this.autoIssueRunning = true
      try {
        // Payments are chain history, not account metadata. Without this read a
        // payment that arrives after the dashboard loads is invisible until a
        // manual refresh, so the timer below would do nothing.
        if (!this.busy && !this.paymentChecking) await this.refreshSubscribers()
        // Device requests live in reader account metadata, not the creator's
        // payment history. Refresh those keys each tick so a phone that just
        // authorized itself does not wait for a full dashboard reload.
        if (!this.busy) await this.refreshDeviceKeys()
        const queuedBulletin = hasQueuedVaultBulletin(
          this.$hiveStore.queue,
          this.$hiveStore.queueMeta,
          this.accountName
        )
        if (!shouldAutoIssue({
          enabled: this.autoIssue,
          visible: true,
          hasVault: Boolean(this.vault),
          isOwner: this.isOwner,
          hasPlan: Boolean(this.plan),
          busy: Boolean(this.busy),
          pendingCount: this.pendingCount,
          queuedBulletin,
          lastAttemptAt: this.autoIssueLastAt,
          holdUntil: this.autoIssueHoldUntil,
          intervalMs: this.autoIssueInterval()
        })) return
        this.autoIssueLastAt = Date.now()
        this.autoIssueError = ''
        const count = this.pendingCount
        const ok = await this.issuePending({ auto: true })
        if (ok) this.autoIssueNotice = 'Queued grants for ' + count + ' pending reader' + (count === 1 ? '' : 's') + '.'
        else this.autoIssueError = this.actionError || 'Auto-issue could not queue the grants.'
      } finally {
        this.autoIssueRunning = false
      }
    },
    async checkPaymentsNow () {
      this.autoIssueNotice = ''
      this.autoIssueError = ''
      const added = await this.refreshSubscribers({ force: true })
      if (this.actionError) {
        this.autoIssueError = this.actionError
        return
      }
      this.autoIssueNotice = added ? 'New payments found.' : 'No new payments since the last check.'
      if (added) this.autoIssueTick()
    },
    async issuePending (options = {}) {
      this.selected = this.rows.filter(row => row.pending && row.active && !row.blocked).map(row => row.readerKey)
      return this.issueGrants(options)
    },
    runNextStep (action) {
      if (action === 'issue') return this.issuePending()
      if (action === 'share') return this.copyText(this.membershipPageUrl)
      if (action === 'settings') return this.$router.push(this.setupPath)
      if (action === 'unlock') {
        const target = typeof document !== 'undefined' ? document.getElementById('vault-unlock-title') : null
        if (target && typeof target.scrollIntoView === 'function') {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }
        const input = this.$refs.passphraseInput
        if (input && typeof input.focus === 'function') input.focus()
      }
    },
    openRelayDetails () {
      this.openAdvancedSection('vault-relay-title')
    },
    openAdvancedSection (id) {
      this.advancedOpen = true
      this.$nextTick(() => {
        if (typeof document === 'undefined') return
        const target = document.getElementById(id)
        if (target && typeof target.scrollIntoView === 'function') {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }
      })
    },
    /**
     * Re-issue the row from the action itself. Selecting a row only mattered
     * for the batch button, so clicking "Re-issue" appeared to do nothing. The
     * bulletin is cumulative: this keeps every active member's grant and wraps
     * the selected reader with the current expiry from their last payment.
     */
    async reissueGrant (row) {
      if (!row || !this.isOwner || this.busy === 'issue') return
      this.actionError = ''
      this.actionNotice = ''
      if (!this.vault) {
        this.actionError = 'Unlock the vault before re-issuing access for @' + row.account + '.'
        this.runNextStep('unlock')
        this.$q.notify({ type: 'warning', message: this.actionError, timeout: 4000 })
        return
      }
      if (!this.plan) {
        this.actionError = this.planError || 'The product plan is not available.'
        this.$q.notify({ type: 'warning', message: this.actionError, timeout: 4000 })
        return
      }
      if (!this.selected.includes(row.readerKey)) this.selected.push(row.readerKey)
      const ok = await this.issueGrants()
      if (!ok) {
        if (this.actionError) this.$q.notify({ type: 'warning', message: this.actionError, timeout: 4000 })
        return
      }
      this.actionNotice = 'Re-issued @' + row.account + '. ' + this.actionNotice
      this.$q.notify({ type: 'positive', message: 'Re-issue queued for @' + row.account + '.', timeout: 3000 })
    },
    openMemberDetail (row) {
      if (!row) return
      this.memberDetail = row
      this.memberDetailOpen = true
    },
    closeMemberDetail () {
      this.memberDetail = null
    },
    async reissueFromDetail () {
      const row = this.memberDetail
      if (!row) return
      this.closeMemberDetail()
      await this.reissueGrant(row)
    },
    blockedAccounts () {
      const onChain = this.vaultSettings && Array.isArray(this.vaultSettings.revoked)
        ? this.vaultSettings.revoked
        : []
      return new Set([
        ...onChain.map(normalizeAccount),
        ...readVaultBlocks(this.accountName)
      ])
    },
    applyBlocks () {
      const blocked = this.blockedAccounts()
      this.rows = this.rows.map(row => ({
        ...row,
        blocked: blocked.has(normalizeAccount(row.account))
      }))
      if (this.memberDetail) {
        this.memberDetail = {
          ...this.memberDetail,
          blocked: blocked.has(normalizeAccount(this.memberDetail.account))
        }
      }
    },
    persistRevoked (revoked) {
      const next = {
        ...this.vaultSettings,
        updatedAt: new Date().toISOString()
      }
      const cleaned = [...new Set((Array.isArray(revoked) ? revoked : []).map(normalizeAccount).filter(Boolean))]
      if (cleaned.length) next.revoked = cleaned
      else delete next.revoked
      const update = updateBlog(this.account, { ...this.blogSettings, vault: next })
      if (!update.ok || !update.operation) {
        return { ok: false, error: update.error || 'The public revocation list could not be updated.' }
      }
      this.$hiveStore.addToQueue([this.accountName, 'posting', update.operation])
      this.vaultSettings = next
      return { ok: true }
    },
    revokeMember (row) {
      this.actionError = ''
      this.actionNotice = ''
      if (!row || !this.isOwner) return
      this.$q.dialog({
        title: 'Revoke access for @' + row.account + '?',
        message: 'This blocks @' + row.account + ' and saves the account in your public ' +
          'revocation list, then queues an access update without their keys. Your relay ' +
          'honours the list. Their recurring payment is not cancelled. Access ends when ' +
          'the update is approved and broadcast.',
        cancel: true,
        persistent: true,
        ok: { label: 'Revoke access', color: 'negative', unelevated: true, noCaps: true }
      }).onOk(async () => {
        blockVaultAccount(this.accountName, row.account)
        const saved = this.persistRevoked([
          ...((this.vaultSettings && this.vaultSettings.revoked) || []),
          row.account
        ])
        this.applyBlocks()
        this.actionNotice = 'Blocked @' + row.account + '.'
        this.recordActivity({
          id: 'revoke:' + row.account + ':' + Date.now(),
          type: 'revoke',
          title: 'Member access revoked',
          detail: '@' + row.account,
          href: '/settings/blog/vault?account=' + encodeURIComponent(this.accountName)
        })
        if (!saved.ok) {
          this.actionError = 'Blocked on this device, but the public revocation list ' +
            'could not be updated, so a relay may still grant a renewal. ' + saved.error
          return
        }
        this.actionNotice += ' The public revocation list is queued as a posting update.'
        if (!this.vault) {
          this.actionError = 'Vault is locked, so the access update was not queued. ' +
            'Unlock the vault to publish it; until then their current grant remains.'
          return
        }
        const ok = await this.issueGrants({ excludeAccounts: [row.account] })
        if (ok) {
          this.actionNotice = 'Access update queued without @' + row.account +
            '. Approve it in your signing queue.'
          return
        }
        if (!this.rows.some(item => item.active && !item.blocked)) {
          this.actionError = 'No other active members to publish. @' + row.account +
            ' keeps their current grant until it expires; rotate the period to cut access immediately.'
        }
      })
    },
    restoreMember (row) {
      this.actionError = ''
      this.actionNotice = ''
      if (!row || !this.isOwner) return
      this.$q.dialog({
        title: 'Restore access for @' + row.account + '?',
        message: 'Remove the block and queue an access update. Their grant returns only ' +
          'if they still have an active payment.',
        cancel: true,
        persistent: true,
        ok: { label: 'Restore access', color: 'primary', unelevated: true, noCaps: true }
      }).onOk(async () => {
        unblockVaultAccount(this.accountName, row.account)
        const saved = this.persistRevoked(
          ((this.vaultSettings && this.vaultSettings.revoked) || [])
            .filter(name => normalizeAccount(name) !== normalizeAccount(row.account))
        )
        this.applyBlocks()
        this.actionNotice = 'Restored @' + row.account + '.'
        this.recordActivity({
          id: 'restore:' + row.account + ':' + Date.now(),
          type: 'restore',
          title: 'Member access restored',
          detail: '@' + row.account,
          href: '/settings/blog/vault?account=' + encodeURIComponent(this.accountName)
        })
        if (!saved.ok) {
          this.actionError = 'Restored on this device, but the public revocation list ' +
            'could not be updated, so a relay may still omit this member. ' + saved.error
          return
        }
        if (!this.vault) {
          this.actionError = 'Vault is locked, so the access update was not queued. ' +
            'Unlock the vault to publish it.'
          return
        }
        if (!this.rows.some(item => normalizeAccount(item.account) === normalizeAccount(row.account) && item.active)) {
          this.actionNotice += ' They have no active payment, so no grant was added.'
          return
        }
        const ok = await this.issueGrants({ excludeAccounts: [] })
        if (ok) this.actionNotice = 'Access update queued for @' + row.account + '.'
      })
    },
    refundMember (row) {
      this.actionError = ''
      this.actionNotice = ''
      if (!row || !this.isOwner) return
      if (!row.amount) {
        this.actionError = 'No payment amount is available to refund @' + row.account + '.'
        return
      }
      this.$q.dialog({
        title: 'Refund @' + row.account + '?',
        message: 'Queue a ' + row.amount + ' HBD refund to @' + row.account +
          '? This uses your active key. Access is not revoked: their membership continues until it expires.',
        cancel: true,
        persistent: true,
        ok: { label: 'Queue refund', color: 'primary', unelevated: true, noCaps: true }
      }).onOk(() => {
        const operation = buildOneTimeTransferOperation({
          from: this.accountName,
          to: row.account,
          amount: row.amount,
          memo: 'Banksia Vault refund'
        })
        if (!operation) {
          this.actionError = 'The refund could not be prepared.'
          return
        }
        this.$hiveStore.addToQueue([this.accountName, 'active', operation])
        this.actionNotice = 'Refund of ' + row.amount + ' to @' + row.account +
          ' queued. Approve it in your signing queue.'
        this.recordActivity({
          id: 'refund:' + row.account + ':' + Date.now(),
          type: 'refund',
          title: 'Refund queued',
          detail: '@' + row.account + ' · ' + row.amount,
          href: '/settings/blog/vault?account=' + encodeURIComponent(this.accountName)
        })
      })
    },
    copyCancelLink (row) {
      const origin = typeof location !== 'undefined' ? location.origin : ''
      return this.copyText(origin + '/subscriptions?account=' + row.account)
    },
    async copyText (text) {
      try {
        await navigator.clipboard.writeText(text)
        this.actionNotice = 'Copied to the clipboard.'
      } catch {
        this.actionNotice = 'Copy failed; select the value and copy it manually.'
      }
    },
    async vaultRingId () {
      if (!this.vault) return ''
      if (typeof this.vault.ringId === 'string' && this.vault.ringId) return this.vault.ringId
      // Older vaults have no stored id. A hash of the 256-bit random ring key is
      // a safe, stable identifier and rotates with the key.
      return sha256Hex(this.vault.ringKey)
    },
    async buildShardedBulletin ({ entries, shardCount, seq } = {}) {
      const existingCount = this.currentBulletin && this.currentBulletin.v === 2
        ? Number(this.currentBulletin.shardCount)
        : 0
      const ringId = await this.vaultRingId()
      const canReuse = existingCount === Number(shardCount) &&
        Boolean(this.currentBulletinRingId) &&
        this.currentBulletinRingId === ringId
      const plan = await planShardUpdates({
        blog: this.accountName,
        period: this.period,
        shardCount,
        entries,
        existingShards: canReuse ? this.currentShards : []
      })
      const operations = []
      for (const shard of plan.shards) {
        if (!shard.changed) continue
        const wrapper = { app: 'banksia.io', banksia_vault_shard: shard.object }
        const bytes = new TextEncoder().encode(JSON.stringify(wrapper)).length
        if (bytes > BULLETIN_MAX_BYTES) {
          throw new Error('Shard ' + shard.index + ' is ' + bytes + ' bytes; the limit is ' + BULLETIN_MAX_BYTES + '.')
        }
        const operation = buildVaultShardOperation({
          shard: shard.object,
          author: this.accountName,
          containerAuthor: this.accountName,
          containerPermlink: this.vaultSettings.container
        })
        if (!operation) throw new Error('A shard operation could not be built.')
        operations.push(operation)
      }
      const signAdapter = {
        sign: payload => signVaultPayload({
          username: this.accountName,
          loginType: this.$hiveStore.user.loginType,
          payload,
          smartlockSessionMs: this.$hiveStore.user.settings && this.$hiveStore.user.settings.smartlockSessionMinutes
            ? this.$hiveStore.user.settings.smartlockSessionMinutes * 60 * 1000
            : undefined,
          promptPassword: this.promptSmartlockPassword
        })
      }
      const bulletin = await buildVaultShardedBulletin({
        blog: this.accountName,
        period: this.period,
        seq,
        keyring: this.vault.keyring,
        ringKey: this.vault.ringKey,
        tierKeyrings: this.vault.tierKeys && Object.keys(this.vault.tierKeys).length
          ? this.vault.tierKeys
          : null,
        shardCount,
        shards: plan.descriptors,
        shardAlg: plan.shardAlg,
        signer: this.accountName,
        issued: new Date().toISOString(),
        ringId,
        signAdapter
      })
      return { bulletin, operations, shards: plan.shards }
    },
    async issueGrants ({ auto = false, excludeAccounts = [] } = {}) {
      this.actionError = ''
      this.actionNotice = ''
      if (!this.vault) {
        this.actionError = 'Unlock the vault before issuing grants.'
        return false
      }
      if (!this.isOwner) {
        this.actionError = 'Sign in as @' + this.accountName + ' to issue grants.'
        return false
      }
      if (!this.plan) {
        this.actionError = this.planError || 'The product plan is not available.'
        return false
      }
      const selected = new Set(this.selected)
      const excluded = new Set(excludeAccounts.map(normalizeAccount))
      for (const row of this.rows.filter(row => row.blocked)) {
        excluded.add(normalizeAccount(row.account))
      }
      const chosen = selected.size
        ? this.rows.filter(row => selected.has(row.readerKey) && !excluded.has(normalizeAccount(row.account)))
        : []
      // A bulletin is cumulative: readers look up this period's newest manifest.
      // Include every active subscriber row (some accounts hold more than one
      // level), plus explicitly selected rows, so issuing for a new device
      // cannot drop an existing member or a higher tier they paid for.
      const targets = [
        ...this.rows.filter(row => row.active && !excluded.has(normalizeAccount(row.account))),
        ...chosen
      ]
      if (!targets.length) {
        this.actionError = 'No active subscribers or selected readers to grant.'
        return false
      }
      const plansById = new Map((this.plans || []).map(plan => [String(plan.id || plan.plan || 'member'), plan]))
      const defaultPlan = this.plan || (this.plans && this.plans[0]) || null
      const readersByTier = new Map()
      const addTierReader = (tier, readerKey, expires) => {
        const name = String(tier || 'member').trim() || 'member'
        if (!readersByTier.has(name)) readersByTier.set(name, [])
        const list = readersByTier.get(name)
        if (!list.some(item => item.readerKey === readerKey)) list.push({ readerKey, expires })
      }
      for (const row of targets) {
        const plan = plansById.get(String(row.planId || defaultPlan && (defaultPlan.id || defaultPlan.plan) || 'member')) || defaultPlan
        const tier = plan ? (plan.tier || plan.plan || 'member') : 'member'
        const tiers = [tier, ...((plan && Array.isArray(plan.inherits)) ? plan.inherits : [])]
        const devices = Array.isArray(row.devices)
          ? row.devices
          : [{ readerKey: row.readerKey }]
        for (const device of devices) {
          const readerKey = typeof device === 'string' ? device : device.readerKey
          if (!readerKey) continue
          for (const name of new Set(tiers)) addTierReader(name, readerKey, row.expires)
        }
      }
      const readerCount = [...readersByTier.values()].reduce((total, list) => total + list.length, 0)

      this.busy = 'issue'
      try {
        const currentIsV2 = Boolean(this.currentBulletin && this.currentBulletin.v === 2)
        const useShards = currentIsV2 || readerCount > BULLETIN_MAX_ENTRIES
        const ringId = await this.vaultRingId()
        const sameRing = Boolean(this.currentBulletinRingId) && this.currentBulletinRingId === ringId
        const canReuseEntries = sameRing && (
          currentIsV2 ||
          (!useShards && this.currentBulletin && this.currentBulletin.period === this.period)
        )
        const tierKeyrings = this.vault.tierKeys && Object.keys(this.vault.tierKeys).length
          ? this.vault.tierKeys
          : null
        const entries = []
        const seenEntries = new Set()
        for (const [tier, readers] of readersByTier) {
          const keySet = tier === 'member'
            ? this.vault
            : (this.vault.tierKeys && this.vault.tierKeys[tier])
          if (!keySet || !keySet.ringKey) {
            throw new Error('The unlocked vault has no ' + tier + ' key set. Create level keys in Vault settings before issuing this tier.')
          }
          const tierEntries = await buildBulletinEntries({
            blog: this.accountName,
            period: this.period,
            ringKey: keySet.ringKey,
            readers,
            now: Date.now(),
            tier,
            compact: true,
            // Reuse wrapped keys only for the same ring key. A v1 -> v2 migration
            // re-wraps once so every tuple has the canonical expiry string.
            existingEntries: canReuseEntries ? this.bulletinEntries : []
          })
          for (const entry of tierEntries) {
            const key = (String(entry.tier || 'member').trim() || 'member') + ':' + entry.rkt
            if (seenEntries.has(key)) continue
            seenEntries.add(key)
            entries.push(entry)
          }
        }
        // A payment scan can be truncated on a busy account. The current
        // bulletin is cumulative and still represents valid grants, so carry
        // forward every unexpired entry the new scan did not see rather than
        // silently locking those members out. Revoked members are explicitly
        // excluded so carry-forward cannot restore their key.
        const blockedRkts = new Set()
        const blockReaderKey = async readerKey => {
          if (!readerKey) return
          try {
            blockedRkts.add(await readerKeyThumbprint(readerKey))
          } catch {
            // A malformed key cannot be matched; it also cannot be reused.
          }
        }
        for (const row of this.rows) {
          const blocked = new Set()
          if (excluded.has(normalizeAccount(row.account))) {
            if (row.readerKey) blocked.add(row.readerKey)
            for (const device of Array.isArray(row.devices) ? row.devices : []) {
              const readerKey = typeof device === 'string' ? device : device.readerKey
              if (readerKey) blocked.add(readerKey)
            }
          }
          for (const readerKey of Array.isArray(row.revoked) ? row.revoked : []) blocked.add(readerKey)
          for (const readerKey of blocked) await blockReaderKey(readerKey)
        }
        const nowMs = Date.now()
        const carried = canReuseEntries
          ? this.bulletinEntries.filter(entry => {
              if (!entry || typeof entry.rkt !== 'string' || !entry.rkt) return false
              if (blockedRkts.has(entry.rkt)) return false
              const expiry = Date.parse(entry.expires)
              const entryTier = String(entry.tier || '').trim() || 'member'
              return Number.isFinite(expiry) && expiry > nowMs &&
                !entries.some(item => item && item.rkt === entry.rkt &&
                  (String(item.tier || '').trim() || 'member') === entryTier)
            })
          : []
        const entriesForIssue = carried.length ? [...entries, ...carried] : entries
        const finalUseShards = currentIsV2 || entriesForIssue.length > BULLETIN_MAX_ENTRIES
        const currentSeq = Number(this.currentBulletin && this.currentBulletin.seq) || 0
        const seq = Math.max(Number(this.nextSequence) || 1, currentSeq + 1)
        const reusePermlink = this.currentBulletinAuthor === this.accountName &&
          this.currentBulletin &&
          this.currentBulletin.period === this.period &&
          /^[a-z0-9][a-z0-9._-]{0,255}$/.test(this.currentBulletinPermlink)
          ? this.currentBulletinPermlink
          : ''
        let bulletin
        let partOperations = []
        let shardOperations = []
        let currentShards = []
        if (finalUseShards) {
          const shardCount = shardCountForEntries(entriesForIssue.length)
          const sharded = await this.buildShardedBulletin({ entries: entriesForIssue, shardCount, seq })
          bulletin = sharded.bulletin
          shardOperations = sharded.operations
          currentShards = sharded.shards
        } else {
          const bundle = await buildVaultBulletinBundle({
            blog: this.accountName,
            period: this.period,
            seq,
            keyring: this.vault.keyring,
            ringKey: this.vault.ringKey,
            tierKeyrings,
            entries: entriesForIssue,
            signer: this.accountName,
            issued: new Date().toISOString(),
            compact: true,
            ringId,
            signAdapter: {
              sign: payload => signVaultPayload({
                username: this.accountName,
                loginType: this.$hiveStore.user.loginType,
                payload,
                smartlockSessionMs: this.$hiveStore.user.settings && this.$hiveStore.user.settings.smartlockSessionMinutes
                  ? this.$hiveStore.user.settings.smartlockSessionMinutes * 60 * 1000
                  : undefined,
                promptPassword: this.promptSmartlockPassword
              })
            }
          })
          bulletin = bundle.bulletin
          partOperations = bundle.parts
        }
        const payload = await buildBulletinSigningPayload(bulletin)
        const verified = await verifyVaultPayloadForAccount({
          payload,
          signature: bulletin.sig,
          account: this.account
        })
        if (!verified) throw new Error('The bulletin signature could not be verified against the posting key.')

        const size = isBulletinTooLarge(bulletin)
        if (size.tooLarge) throw new Error(size.reason)

        // Publish the shards/parts before the manifest. A reader must never see
        // a signed manifest that points at a comment which is not on chain yet.
        for (const part of partOperations) {
          const partOperation = buildVaultBulletinPartOperation({
            part: part.part,
            author: this.accountName,
            containerAuthor: this.accountName,
            containerPermlink: this.vaultSettings.container
          })
          if (!partOperation) throw new Error('A bulletin part operation could not be built.')
          this.$hiveStore.addToQueue([this.accountName, 'posting', partOperation])
        }
        for (const shardOperation of shardOperations) {
          this.$hiveStore.addToQueue([this.accountName, 'posting', shardOperation])
        }
        const operation = buildVaultBulletinOperation({
          bulletin,
          containerAuthor: this.accountName,
          containerPermlink: this.vaultSettings.container,
          permlink: reusePermlink
        })
        if (!operation) throw new Error('The bulletin operation could not be built.')
        this.$hiveStore.addToQueue([this.accountName, 'posting', operation])

        const permlink = reusePermlink || bulletinPermlink(this.period, seq)
        if (!reusePermlink) {
          const update = updateBlog(this.account, {
            ...this.blogSettings,
            vault: {
              ...this.vaultSettings,
              bulletin: { author: this.accountName, permlink }
            }
          })
          if (update.ok && update.operation) {
            this.$hiveStore.addToQueue([this.accountName, 'posting', update.operation])
          } else {
            this.actionError = update.error || 'The bulletin was queued but the blog pointer could not be updated.'
          }
        }

        this.nextSequence = seq + 1
        this.currentShards = currentShards
        this.currentBulletinRingId = ringId
        this.currentBulletin = { ...bulletin, entries: entriesForIssue }
        this.currentBulletinPermlink = permlink
        this.currentBulletinAuthor = this.accountName
        this.latestBulletin = bulletin
        this.selected = []
        this.rows = await this.enrichRows(this.rows, Date.now())
        this.autoIssueHoldUntil = Date.now() + Math.max(60000, this.autoIssueInterval() * 2)
        const shardNote = finalUseShards
          ? ' across ' + currentShards.length + ' shard' + (currentShards.length === 1 ? '' : 's') +
            ' (' + shardOperations.length + ' updated)'
          : (partOperations.length ? ' across ' + partOperations.length + ' parts' : '')
        this.actionNotice = (reusePermlink ? 'Updated bulletin ' : 'Bulletin ') + permlink +
          ' queued with ' + entriesForIssue.length + ' grant' +
          (entriesForIssue.length === 1 ? '' : 's') + shardNote +
          '. Approve all posting operations in your signing queue.'
        // The menu badge caches for a minute; clear it so the next open reads
        // the new state instead of the pre-issue count.
        import('src/services/vault/vaultPending')
          .then(module => module.clearPendingGrantCache(this.accountName))
          .catch(() => {})
        this.recordActivity({
          id: 'grant:' + permlink + ':' + seq,
          type: 'grant',
          title: 'Access update queued',
          detail: entriesForIssue.length + ' grant' + (entriesForIssue.length === 1 ? '' : 's') + ' to approve',
          href: '/settings/blog/vault?account=' + encodeURIComponent(this.accountName)
        })
        return true
      } catch (error) {
        this.actionError = error && error.message ? error.message : 'The grants could not be issued.'
        if (!auto) this.autoIssueError = ''
        return false
      } finally {
        this.busy = ''
      }
    },
    async cleanupBulletins () {
      if (!this.isOwner || this.cleanupBusy) return
      this.cleanupBusy = 'cleanup'
      this.cleanupNotice = ''
      this.cleanupError = ''
      try {
        const replies = await hive.api.callAsync('condenser_api.get_content_replies', [
          this.accountName,
          this.vaultSettings.container
        ])
        const pointerPermlink = this.vaultSettings &&
          this.vaultSettings.bulletin &&
          this.vaultSettings.bulletin.permlink
        const plan = planVaultCleanup({
          replies: Array.isArray(replies) ? replies : [],
          current: this.currentBulletin,
          currentPermlink: this.currentBulletinPermlink,
          blog: this.accountName,
          period: this.period,
          signer: this.accountName,
          keepPermlinks: pointerPermlink ? [pointerPermlink] : [],
          // Readers cache the bulletin for five minutes. Deleting a superseded
          // comment too early makes an in-flight read look like a tampered
          // bulletin, so keep a 15-minute grace window.
          minAgeMs: 15 * 60 * 1000
        })
        if (!plan.deletions.length) {
          this.cleanupNotice = 'No old bulletin comments to delete.'
          return
        }
        const confirmed = await new Promise(resolve => {
          this.$q.dialog({
            title: 'Delete old access-update comments?',
            message: 'Queue ' + plan.deletions.length + ' delete operation(s)? The current bulletin, comments with replies or votes, and other periods are kept.',
            cancel: true,
            ok: 'Delete',
            persistent: true
          }).onOk(() => resolve(true)).onCancel(() => resolve(false))
        })
        if (!confirmed) return
        for (const item of plan.deletions) {
          this.$hiveStore.addToQueue(deleteCommentQueueItem({
            username: this.accountName,
            author: item.author,
            permlink: item.permlink
          }))
        }
        this.cleanupNotice = 'Queued ' + plan.deletions.length +
          ' delete operation(s). Approve them in the signing queue.'
        this.actionNotice = this.cleanupNotice
      } catch (error) {
        this.cleanupError = error && error.message ? error.message : 'Cleanup failed.'
      } finally {
        this.cleanupBusy = ''
      }
    },
    promptSmartlockPassword () {
      return new Promise((resolve, reject) => {
        this.$q.dialog({
          title: 'Unlock SmartLock',
          message: 'Enter the SmartLock password to sign the Vault bulletin.',
          prompt: { model: '', type: 'password' },
          cancel: true,
          persistent: true
        }).onOk(value => resolve(value)).onCancel(() => reject(new Error('Signing was cancelled.')))
      })
    },
    /**
     * Sign and queue a relay certificate. Throws a readable error so both the
     * explicit "Re-issue" button and the automatic renewal share one path.
     */
    async queueRelayCertificate (relay) {
      if (!this.isOwner || !this.account) {
        throw new Error('Sign in as @' + this.accountName + ' to manage the relay certificate.')
      }
      const name = normalizeAccount(relay)
      if (!isValidHiveAccountName(name) || name === this.accountName) {
        throw new Error('Enter a dedicated relay account, separate from the blog.')
      }
      const relayAccount = await fetchAccount(name, { force: true })
      if (!relayAccount) throw new Error('@' + name + ' could not be loaded.')
      const keys = postingPublicKeys(relayAccount)
      if (!keys.length) throw new Error('The relay account has no posting key authority.')
      const unsigned = buildRelayCertificate({
        blog: this.accountName,
        delegateAccount: name,
        delegatePublicKey: keys[0],
        days: 365
      })
      const signed = await signRelayCertificate(unsigned, {
        sign: payload => signVaultPayload({
          username: this.accountName,
          loginType: this.$hiveStore.user.loginType,
          payload,
          smartlockSessionMs: this.$hiveStore.user.settings && this.$hiveStore.user.settings.smartlockSessionMinutes
            ? this.$hiveStore.user.settings.smartlockSessionMinutes * 60 * 1000
            : undefined,
          promptPassword: this.promptSmartlockPassword
        })
      })
      const checked = await verifyRelayCertificate({
        cert: signed,
        blog: this.accountName,
        relayAccount: name,
        relayPublicKey: keys[0],
        creatorAccount: this.account,
        relayAccountObject: relayAccount,
        verify: args => verifyVaultPayloadForAccount(args)
      })
      if (!checked.ok) throw new Error('The certificate could not be verified locally (' + checked.reason + ').')
      const update = updateBlog(this.account, {
        ...this.blogSettings,
        vault: { ...this.vaultSettings, relay: signed }
      })
      if (!update.ok || !update.operation) throw new Error(update.error || 'The certificate write could not be prepared.')
      this.$hiveStore.addToQueue([this.accountName, 'posting', update.operation])
      this.vaultSettings = { ...this.vaultSettings, relay: signed }
      this.relayCertificate = signed
      this.relayPublicKey = signed.delegate
      this.relayAccount = signed.delegate_account
      return signed
    },
    async generateRelayCertificate (selfHosted = false) {
      this.relayError = ''
      this.relayNotice = ''
      this.busy = 'relay'
      try {
        const cert = await this.queueRelayCertificate(this.relayAccount)
        this.relayState = writeRelayState(this.accountName, {
          relayAccount: cert.delegate_account,
          certExpiresAt: cert.notAfter,
          certRenewalQueuedAt: new Date().toISOString(),
          ...(selfHosted === true ? { selfHosted: true } : {})
        })
        this.relayNotice = 'Certificate queued. Approve the posting update; automatic access starts after it confirms.'
      } catch (error) {
        this.relayError = error && error.message ? error.message : 'The relay certificate could not be created.'
      } finally {
        this.busy = ''
      }
    },
    /** Repair a stale bundle or an expiring certificate without a click. */
    async catchUpRelay () {
      if (!this.vault || !this.isOwner) return
      if (this.relayCatchUpBusy || this.relaySyncBusy) return
      this.relayCatchUpBusy = true
      try {
        if (!this.relayState) this.relayState = readRelayState(this.accountName)
        if (!this.relaySettings) {
          // A provider listing can deep-link straight into a ready-to-run
          // connection. Unlocking the vault is the only author action left.
          if (this.connectMode && this.relayAccount) await this.connectRelay()
          return
        }
        await this.maybeRenewRelayCertificate()
        const state = readRelayState(this.accountName)
        this.relayState = state
        if (!state.selfHosted && relayNeedsBundle({ state, vault: this.vault })) {
          await this.syncRelay({ quiet: true })
        }
      } catch {
        // Background repair must never break the dashboard.
      } finally {
        this.relayCatchUpBusy = false
      }
    },
    async maybeRenewRelayCertificate () {
      if (!relayCertificateRenewalDue(this.relayCertStatus)) return false
      const state = this.relayState || readRelayState(this.accountName)
      const lastAttempt = Date.parse(state.certRenewalQueuedAt || '') || 0
      // Signing a certificate may prompt for a posting key. Do not nag: one
      // attempt per six hours is enough, and the queue item persists.
      if (lastAttempt && Date.now() - lastAttempt < 6 * 60 * 60 * 1000) return false
      const relay = (this.relaySettings && this.relaySettings.delegate_account) || this.relayAccount
      this.relayState = writeRelayState(this.accountName, { certRenewalQueuedAt: new Date().toISOString() })
      try {
        const cert = await this.queueRelayCertificate(relay)
        this.relayState = writeRelayState(this.accountName, {
          relayAccount: cert.delegate_account,
          certExpiresAt: cert.notAfter
        })
        this.relayNotice = 'Relay certificate renewed automatically.'
        return true
      } catch (error) {
        this.relayError = error && error.message ? error.message : 'The relay certificate could not be renewed.'
        return false
      }
    },
    revokeRelayCertificate () {
      this.relayError = ''
      this.relayNotice = ''
      if (!this.isOwner || !this.account) {
        this.relayError = 'Sign in as @' + this.accountName + ' to revoke the relay certificate.'
        return
      }
      const { relay: _relay, ...vault } = this.vaultSettings
      const update = updateBlog(this.account, { ...this.blogSettings, vault })
      if (!update.ok || !update.operation) {
        this.relayError = update.error || 'The revocation write could not be prepared.'
        return
      }
      this.$hiveStore.addToQueue([this.accountName, 'posting', update.operation])
      this.vaultSettings = vault
      this.relayCertificate = null
      this.relayLatest = null
      this.relayState = writeRelayState(this.accountName, {
        uploadedPeriod: '',
        uploadedAt: '',
        pendingUpload: false,
        lastClaim: '',
        lastError: ''
      })
      this.relayNotice = 'Automatic access is off. The relay stops at its next certificate check; readers hide delegated bulletins.'
    },
    async relayBundleFile (passphrase) {
      const bundle = await createRelayBundle({
        blog: this.accountName,
        relayAccount: this.relaySettings.delegate_account,
        keyring: this.vault.keyring,
        ringKid: this.vault.ringKid,
        ringKey: this.vault.ringKey,
        period: this.vault.ringKid,
        ringId: await this.vaultRingId(),
        tierKeys: this.vault.tierKeys,
        passphrase
      })
      return {
        bundle,
        name: 'banksia-relay-' + this.accountName + '-' + this.vault.ringKid + '.json'
      }
    },
    async exportRelayBundle () {
      this.relayError = ''
      this.relayNotice = ''
      if (!this.vault) {
        this.relayError = 'Unlock the vault before exporting a relay bundle.'
        return
      }
      if (!this.relaySettings) {
        this.relayError = 'Create a relay certificate before exporting a bundle.'
        return
      }
      if (!this.relayPassphrase || this.relayPassphrase.length < 12) {
        this.relayError = 'Use a relay-bundle passphrase of at least 12 characters.'
        return
      }
      this.busy = 'relay'
      try {
        const { bundle, name } = await this.relayBundleFile(this.relayPassphrase)
        download(name, JSON.stringify(bundle, null, 2))
        this.relayBundleName = name
        this.relayPassphrase = ''
        this.relayNotice = 'Encrypted relay bundle downloaded. Send it and its passphrase to your relay operator over a secure channel.'
      } catch (error) {
        this.relayError = error && error.message ? error.message : 'The relay bundle could not be exported.'
      } finally {
        this.busy = ''
      }
    },
    /**
     * Send the current period bundle to the relay. Idempotent: the portal
     * verifies the subscription payment on every claim, and a new bundle simply
     * replaces the stored one.
     */
    async syncRelay ({ quiet = false } = {}) {
      if (this.relaySyncBusy) return false
      this.relayError = ''
      if (!quiet) this.relayNotice = ''
      if (!this.vault) {
        this.relayError = 'Unlock the vault before refreshing automatic access.'
        return false
      }
      if (!this.isOwner) {
        this.relayError = 'Sign in as @' + this.accountName + ' to manage automatic access.'
        return false
      }
      if (!this.relaySettings) {
        this.relayError = 'Choose a relay account first.'
        return false
      }
      const relayAccount = this.relaySettings.delegate_account
      const state = this.relayState || readRelayState(this.accountName)
      let portalUrl = normalizePortalUrl(state.portalUrl)
      if (!portalUrl) {
        portalUrl = normalizePortalUrl(this.relayUploadUrl)
        // A custom provider publishes its own portal. Prefer it over the
        // default host so a bundle is never posted to the wrong relay.
        if (!portalUrl || portalUrl === VAULT_RELAY_DEFAULT_PORTAL) {
          try {
            const status = parseRelayAccountStatus(await fetchAccount(relayAccount, { force: true }))
            if (status && status.portal) portalUrl = normalizePortalUrl(status.portal) || portalUrl
          } catch {
            // Fall back to the typed URL.
          }
        }
      }
      if (!portalUrl) {
        this.relayError = 'Add the relay upload URL from your provider.'
        return false
      }
      this.relaySyncBusy = true
      if (!quiet) this.relayNotice = 'Sending this period\'s access bundle…'
      try {
        const result = await syncRelayBundle({
          blog: this.accountName,
          relayAccount,
          vault: this.vault,
          portalUrl,
          ringId: await this.vaultRingId()
        })
        if (!result.ok) {
          this.relayState = writeRelayState(this.accountName, {
            relayAccount,
            portalUrl,
            pendingUpload: true,
            lastError: result.message,
            ...(result.reason === 'payment' ? { lastClaim: 'unpaid' } : {})
          })
          this.relayError = result.message
          if (result.reason === 'payment' && this.relayProviderPath) {
            this.relayError += ' Open the relay plan to renew.'
          }
          return false
        }
        this.relayState = writeRelayState(this.accountName, {
          relayAccount,
          portalUrl,
          uploadedPeriod: result.period,
          uploadedAt: result.uploadedAt,
          certExpiresAt: this.relayCertStatus.expiresAt,
          pendingUpload: false,
          lastClaim: 'paid',
          lastError: ''
        })
        this.relayNotice = 'Automatic access is on. New members get grants without you being online.'
        if (!quiet) this.actionNotice = this.relayNotice
        return true
      } catch (error) {
        this.relayError = error && error.message ? error.message : 'Automatic access could not be refreshed.'
        return false
      } finally {
        this.relaySyncBusy = false
        this.loadRelayStatus()
      }
    },
    async connectRelay () {
      this.relayError = ''
      this.relayNotice = ''
      if (!this.vault) {
        this.relayError = 'Unlock the vault before turning on automatic access.'
        return
      }
      if (!this.isOwner) {
        this.relayError = 'Sign in as @' + this.accountName + ' to manage automatic access.'
        return
      }
      let certificateQueued = false
      if (!this.relaySettings || this.relayCertStatus.state !== 'valid') {
        this.busy = 'relay'
        try {
          const cert = await this.queueRelayCertificate(
            (this.relaySettings && this.relaySettings.delegate_account) || this.relayAccount
          )
          this.relayState = writeRelayState(this.accountName, {
            relayAccount: cert.delegate_account,
            certExpiresAt: cert.notAfter,
            certRenewalQueuedAt: new Date().toISOString(),
            selfHosted: false
          })
          certificateQueued = true
        } catch (error) {
          this.relayError = error && error.message ? error.message : 'The relay certificate could not be created.'
          return
        } finally {
          this.busy = ''
        }
      }
      this.relayUploadUrl = normalizePortalUrl(this.relayUploadUrl) ||
        normalizePortalUrl(this.relayState && this.relayState.portalUrl)
      const synced = await this.syncRelay()
      if (synced && certificateQueued) {
        this.relayNotice = 'Almost done: approve the certificate update in the signing queue. The bundle is already uploaded.'
      }
    },
    async rotate () {
      this.keyError = ''
      if (!this.vault) return
      if (!this.rotatePassphrase) {
        this.keyError = 'Enter the passphrase to save the rotated vault.'
        return
      }
      if (this.rotatePassphrase !== this.rotateConfirm) {
        this.keyError = 'The rotation passphrases do not match.'
        return
      }
      this.busy = 'rotate'
      try {
        const next = rotatePeriod(this.vault)
        await saveCreatorVault(this.accountName, next, this.rotatePassphrase)
        setCreatorVaultSession(this.accountName, next)
        this.vault = next
        this.rotatePassphrase = ''
        this.rotateConfirm = ''
        this.actionNotice = 'Rotated to ' + next.ringKid + '.'
        if (this.relaySettings && !this.relaySelfHosted) {
          // The managed relay should never wait for a separate upload click.
          this.actionNotice += ' Refreshing automatic access…'
          this.syncRelay({ quiet: true }).then(ok => {
            this.actionNotice = 'Rotated to ' + next.ringKid +
              (ok ? '. Automatic access refreshed.' : '. Automatic access still needs a refresh.')
          })
        } else if (this.relaySelfHosted) {
          this.actionNotice += ' Download a fresh bundle from Relay details for your relay.'
        } else {
          this.actionNotice += ' Export a new backup and issue grants for the new period.'
        }
      } catch (error) {
        this.keyError = error && error.message ? error.message : 'The vault could not be rotated.'
      } finally {
        this.busy = ''
      }
    },
    async exportVault () {
      this.keyError = ''
      if (!this.vault) return
      if (!this.exportPassphrase) {
        this.keyError = 'Enter the passphrase for the export.'
        return
      }
      if (this.exportPassphrase !== this.exportConfirm) {
        this.keyError = 'The export passphrases do not match.'
        return
      }
      this.busy = 'export'
      try {
        const data = await exportCreatorVault(this.vault, this.exportPassphrase)
        download('banksia-vault-' + this.accountName + '.json', JSON.stringify(data, null, 2))
        this.exportPassphrase = ''
        this.exportConfirm = ''
        this.actionNotice = 'Encrypted vault export downloaded.'
      } catch (error) {
        this.keyError = error && error.message ? error.message : 'The vault could not be exported.'
      } finally {
        this.busy = ''
      }
    },
    pickImportFile (event) {
      const files = event && event.target && event.target.files
      this.importFile = files && files[0] ? files[0] : null
    },
    async importVault () {
      this.keyError = ''
      if (!this.importFile) return
      if (!this.importPassphrase) {
        this.keyError = 'Enter the passphrase for the import.'
        return
      }
      const confirmed = await new Promise(resolve => {
        this.$q.dialog({
          title: 'Replace the vault on this device?',
          message: 'Importing overwrites the encrypted vault stored for @' + this.accountName +
            ' on this device. Export the current vault first if you might need it.',
          cancel: true,
          ok: 'Import',
          persistent: true
        }).onOk(() => resolve(true)).onCancel(() => resolve(false))
      })
      if (!confirmed) return
      this.busy = 'import'
      try {
        const text = await this.importFile.text()
        const vault = await importCreatorVault(text, this.importPassphrase)
        if (vault.account !== this.accountName) {
          throw new Error('That backup belongs to @' + vault.account + ', not @' + this.accountName + '.')
        }
        await saveCreatorVault(this.accountName, vault, this.importPassphrase)
        setCreatorVaultSession(this.accountName, vault)
        this.vault = vault
        this.importFile = null
        this.importPassphrase = ''
        this.actionNotice = 'Encrypted vault imported and unlocked.'
      } catch (error) {
        this.keyError = error && error.message ? error.message : 'The vault could not be imported.'
      } finally {
        this.busy = ''
      }
    },
    downloadCsv () {
      if (!this.payments.length) return
      const header = ['timestamp', 'from', 'amount', 'txid', 'reader_key', 'period']
      const lines = [header.map(csvCell).join(',')]
      for (const payment of this.payments) {
        lines.push([
          payment.timestamp,
          payment.from,
          payment.amount,
          payment.txid,
          payment.readerKey,
          periodFor(payment.timestamp)
        ].map(csvCell).join(','))
      }
      download('banksia-vault-payments-' + this.accountName + '.csv', lines.join('\n'), 'text/csv')
    },
    downloadMembersCsv () {
      if (!this.rows.length) return
      const header = [
        'account', 'reader_key', 'devices', 'plan', 'status', 'grant_status',
        'last_payment', 'next_payment', 'grant_expires'
      ]
      const lines = [header.map(csvCell).join(',')]
      for (const row of this.rows) {
        const status = row.pending
          ? (row.grantStatus === 'valid' ? 'expiring' : 'pending')
          : (row.active ? 'active' : 'expired')
        lines.push([
          row.account,
          row.readerKey,
          Array.isArray(row.devices) ? row.devices.length : 1,
          row.plan,
          status,
          row.grantStatus,
          row.lastPayment,
          row.nextPayment,
          row.grantExpires
        ].map(csvCell).join(','))
      }
      download('banksia-vault-members-' + this.accountName + '.csv', lines.join('\n'), 'text/csv')
    },
    shortKey (value) {
      if (!value) return 'unknown'
      return value.length > 10 ? value.slice(0, 6) + '…' + value.slice(-4) : value
    },
    shortDate (value) {
      const text = formatOrderDate(value)
      return text || '—'
    },
    grantLabel (row) {
      if (row.grantStatus === 'valid') {
        return 'expires ' + this.shortDate(row.grantExpires)
      }
      if (row.grantStatus === 'expired') return 'expired'
      return 'not granted'
    },
    updateMeta () {
      setPageMeta({
        title: 'Vault dashboard — Banksia',
        description: 'Manage Banksia Vault subscribers, grants, keys and revenue.',
        url: '/settings/blog/vault',
        type: 'website',
        noindex: true
      })
    }
  }
}
</script>
