<template>
  <q-page class="net-page">
    <div class="net-shell witness-console">
      <header class="net-head">
        <div class="net-head__text">
          <div class="net-eyebrow">
            <span class="home-live-dot" :class="{ 'is-live': !loading && Boolean(witness) }" aria-hidden="true"></span>
            Witness console
          </div>
          <h1 class="net-head__title">Witness settings</h1>
          <p class="net-intro">
            Signing, price feed, rank, voters, earnings and safety in one place. Every
            broadcast is previewed and queued for active-key signing.
          </p>
        </div>
        <div class="net-actions">
          <q-btn no-caps outline color="primary" icon="how_to_vote" label="Witness directory" to="/witnesses" />
          <q-btn
            v-if="witness"
            no-caps
            outline
            color="primary"
            icon="public"
            label="Public page"
            :to="publicUrl"
          />
          <q-btn flat round dense icon="refresh" aria-label="Refresh witness data" title="Refresh witness data" :loading="loading" @click="init" />
        </div>
      </header>

      <q-card v-if="!username" flat bordered class="net-state witness-edit__state">
        <q-icon name="login" size="2.2em" color="primary" aria-hidden="true" />
        <h2 class="witness-edit__state-title">Log in to manage a witness</h2>
        <p>
          Use the account menu in the header to log in. Only the witness account itself can
          broadcast a witness update, and the transaction needs that account's active key.
        </p>
        <q-btn no-caps outline color="primary" icon="how_to_vote" label="Browse witnesses" to="/witnesses" />
      </q-card>

      <q-card v-else-if="loading && !witness" flat bordered class="witness-edit__state">
        <q-skeleton type="rect" height="120px" />
        <q-skeleton type="rect" height="320px" class="q-mt-md" />
      </q-card>

      <template v-else>
        <witness-alert-list :alerts="alerts" :checked="Boolean(witness) && !loading" @action="handleAlertAction" />

        <nav class="witness-jump" aria-label="Witness console sections">
          <a href="#witness-overview" @click.prevent="scrollTo('witness-overview')">Overview</a>
          <a href="#witness-production" @click.prevent="scrollTo('witness-production')">Production</a>
          <a href="#witness-feed" @click.prevent="scrollTo('witness-feed')">Price feed</a>
          <a href="#witness-rank" @click.prevent="scrollTo('witness-rank')">Rank &amp; voters</a>
          <a href="#witness-earnings" @click.prevent="scrollTo('witness-earnings')">Earnings</a>
          <a href="#witness-security" @click.prevent="scrollTo('witness-security')">Security</a>
          <a href="#witness-governance" @click.prevent="scrollTo('witness-governance')">Governance</a>
          <a href="#witness-renewals" @click.prevent="scrollTo('witness-renewals')">Renewals</a>
          <a href="#witness-compare" @click.prevent="scrollTo('witness-compare')">Compare</a>
          <a href="#witness-journal" @click.prevent="scrollTo('witness-journal')">Journal</a>
          <a href="#witness-operations" @click.prevent="scrollTo('witness-operations')">Operations</a>
          <a href="#witness-settings" @click.prevent="scrollTo('witness-settings')">Settings</a>
        </nav>

        <template v-if="witness">
          <section id="witness-overview" class="net-section" aria-labelledby="witness-overview-title">
            <div class="net-section__head">
              <div>
                <h2 id="witness-overview-title" class="net-section__title">At a glance</h2>
                <span class="net-section__hint">Live values from the chain for @{{ username }}</span>
              </div>
              <router-link :to="'/@' + username" class="witness-edit__profile-link">Open profile</router-link>
            </div>

            <div class="net-stat-grid">
              <health-stat-card
                label="Vote rank"
                :value="rankAvailable && rankInfo.activeRank ? '#' + rankInfo.activeRank : '—'"
                icon="leaderboard"
                :status-label="rankStatus.label"
                :status-color="rankStatus.color"
                :status-text-color="rankStatus.color === 'blue-grey-9' ? 'white' : 'black'"
                :hint="rankHint"
              />
              <health-stat-card
                label="Approval"
                :value="votesHp"
                icon="how_to_vote"
                :hint="rankBufferLabel"
              />
              <health-stat-card
                label="Signing"
                :value="production.status.label"
                icon="sensors"
                :status-label="production.disabled ? 'Disabled' : (production.scheduled ? 'Scheduled' : 'Standby')"
                :status-color="production.status.color"
                :status-text-color="production.status.color === 'negative' ? 'white' : 'black'"
                :hint="production.gapLabel + ' · ' + production.lastRewardLabel"
              />
              <health-stat-card
                label="Price feed"
                :value="feed.label"
                icon="price_change"
                :status-label="feed.countsForMedian ? 'In median' : 'Not in median'"
                :status-color="feed.color"
                :hint="feedHint"
              />
              <health-stat-card
                label="Version"
                :value="'v' + (witness.running_version || '?')"
                icon="system_update"
                :status-label="versionStatus.label"
                :status-color="versionStatus.color"
                :hint="'Majority v' + (schedule?.majority_version || hardforkVersion || '—')"
              />
              <health-stat-card
                label="Governance"
                :value="governance.available ? Math.max(0, Math.ceil(governance.daysLeft)) + 'd' : '—'"
                icon="how_to_vote"
                :status-label="governance.expiring ? 'Refresh' : 'Tracked'"
                :status-color="governance.expiring ? 'orange' : 'green'"
                :hint="governanceHint"
              />
            </div>

            <q-card flat bordered class="witness-edit__panel witness-overview-panel">
              <q-card-section class="witness-overview-panel__body">
                <div class="witness-overview-panel__head">
                  <div>
                    <div class="witness-edit__panel-eyebrow">Since your last visit</div>
                    <h3 class="witness-edit__panel-title">What changed</h3>
                  </div>
                  <span v-if="monitorTrendData.available" class="witness-edit__panel-note">
                    Tracking since {{ formatDate(monitorTrendData.firstAt) }}
                  </span>
                </div>

                <div v-if="sinceLastVisit.available" class="witness-since-grid">
                  <div>
                    <span>Approval</span>
                    <strong :class="deltaClass(sinceLastVisit.approvalDeltaHp)">{{ signedHp(sinceLastVisit.approvalDeltaHp) }}</strong>
                  </div>
                  <div>
                    <span>Rank</span>
                    <strong :class="deltaClass(sinceLastVisit.rankDelta)">{{ signedNumber(sinceLastVisit.rankDelta) }}</strong>
                  </div>
                  <div>
                    <span>Missed blocks</span>
                    <strong :class="sinceLastVisit.missedDelta ? 'is-warn' : ''">+{{ sinceLastVisit.missedDelta.toLocaleString('en-US') }}</strong>
                  </div>
                  <div>
                    <span>Feed</span>
                    <strong>{{ sinceLastVisit.feedChanged ? 'Updated' : 'No change' }}</strong>
                  </div>
                  <div>
                    <span>Version</span>
                    <strong>{{ sinceLastVisit.versionChanged ? 'Changed' : 'No change' }}</strong>
                  </div>
                  <div>
                    <span>Signing key</span>
                    <strong>{{ sinceLastVisit.keyChanged ? 'Changed' : 'No change' }}</strong>
                  </div>
                </div>
                <p v-else class="witness-edit__field-note">
                  This is the first visit recorded in this browser. Deltas and trends appear after the next visit.
                </p>

                <div v-if="monitorTrendData.available" class="witness-sparkline">
                  <svg viewBox="0 0 100 30" role="img" aria-label="Approval HP trend across local snapshots">
                    <polyline :points="approvalSparkline" fill="none" stroke="currentColor" stroke-width="1.6" vector-effect="non-scaling-stroke" />
                  </svg>
                  <div class="witness-sparkline__legend">
                    <span>{{ monitorTrendData.snapshots }} local snapshots</span>
                    <span :class="deltaClass(monitorTrendData.approvalDeltaHp)">{{ signedHp(monitorTrendData.approvalDeltaHp) }} since first</span>
                  </div>
                </div>

                <div class="witness-watch">
                  <div>
                    <strong>Browser alerts</strong>
                    <span>Checked while this tab is open. Enable notifications to be warned about a stale feed, missed slot or version drift.</span>
                  </div>
                  <div class="witness-watch__actions">
                    <q-btn
                      v-if="!preferences.alertsEnabled"
                      flat
                      dense
                      no-caps
                      color="primary"
                      icon="notifications_active"
                      label="Enable alerts"
                      @click="enableNotifications"
                    />
                    <template v-else>
                      <q-badge color="green-9" text-color="white">Enabled</q-badge>
                      <q-btn flat dense no-caps color="primary" icon="notification_add" label="Test" @click="testNotification" />
                      <q-btn flat dense no-caps color="grey" icon="notifications_off" label="Disable" @click="savePreference('alertsEnabled', false)" />
                    </template>
                  </div>
                </div>
              </q-card-section>
            </q-card>
          </section>

          <section id="witness-production" class="net-section" aria-labelledby="witness-production-title">
            <div class="net-section__head">
              <div>
                <h2 id="witness-production-title" class="net-section__title">Block production</h2>
                <span class="net-section__hint">Signing status, schedule position and recent producer rewards</span>
              </div>
              <q-btn flat dense no-caps color="primary" icon="refresh" label="Refresh" :loading="loading" @click="init" />
            </div>

            <q-card flat bordered class="witness-edit__panel witness-production">
              <q-card-section class="witness-production__body">
                <div class="witness-production__status" :class="'is-' + production.status.key">
                  <span class="witness-production__dot" aria-hidden="true"></span>
                  <div>
                    <strong>{{ production.status.label }}</strong>
                    <span>Current producer <router-link v-if="production.currentProducer" :to="'/@' + production.currentProducer">@{{ production.currentProducer }}</router-link><template v-else>unknown</template></span>
                  </div>
                  <q-badge :color="production.status.color" :text-color="production.status.color === 'negative' ? 'white' : 'black'">
                    {{ production.scheduled ? 'In signing set' : 'Not scheduled' }}
                  </q-badge>
                </div>

                <dl class="witness-production__facts">
                  <div>
                    <dt>Last confirmed</dt>
                    <dd>{{ production.lastConfirmedLabel }}</dd>
                  </div>
                  <div>
                    <dt>Head gap</dt>
                    <dd :class="production.gap > 60 ? 'is-warn' : ''">{{ production.gapLabel }}</dd>
                  </div>
                  <div>
                    <dt>Next shuffle</dt>
                    <dd>{{ production.nextShuffleIn ? 'in ' + production.nextShuffleIn + ' blocks' : '—' }}</dd>
                  </div>
                  <div>
                    <dt>Shuffle position</dt>
                    <dd>{{ production.schedulePosition ? 'slot ' + production.schedulePosition + ' of ' + production.scheduleSize : 'not listed' }}</dd>
                  </div>
                  <div>
                    <dt>Producer rewards 24h</dt>
                    <dd>{{ production.rewardCount24h.toLocaleString('en-US') }}</dd>
                  </div>
                  <div>
                    <dt>HP from rewards 24h</dt>
                    <dd>{{ formatHp(production.rewardHp24h) }}</dd>
                  </div>
                </dl>

                <div class="witness-production__chart" role="img" aria-label="Producer rewards per hour over the last 24 hours">
                  <span
                    v-for="(bucket, index) in production.hourly"
                    :key="index"
                    class="witness-production__bar"
                    :style="{ height: productionBarHeight(bucket.count) + '%' }"
                    :title="bucket.count + ' reward' + (bucket.count === 1 ? '' : 's')"
                  ></span>
                </div>
                <p class="witness-edit__field-note">
                  Bars show producer rewards in the last 24 hours. The shuffle position is advisory:
                  Hive exposes the current schedule list, and the chain can reshuffle at the next boundary.
                </p>

                <ul v-if="production.recentSignings.length" class="witness-production__recent" aria-label="Recent producer rewards">
                  <li v-for="event in production.recentSignings" :key="event.at">
                    <span>Block {{ event.block }}</span>
                    <code>{{ formatHp(vestsToHp(event.vests, globalProps)) }}</code>
                    <span>{{ event.label }}</span>
                  </li>
                </ul>
                <p v-else class="witness-edit__field-note">
                  No producer rewards were found in the last 24 hours. If you are scheduled, check the node and signing key.
                </p>
              </q-card-section>
            </q-card>
          </section>

          <section id="witness-feed" class="net-section" aria-labelledby="witness-feed-title">
            <div class="net-section__head">
              <div>
                <h2 id="witness-feed-title" class="net-section__title">Price feed</h2>
                <span class="net-section__hint">Publish a fresh HBD/HIVE feed with active authority</span>
              </div>
              <span class="net-key-hint"><q-icon name="key" size="14px" aria-hidden="true" /> Requires active key</span>
            </div>

            <q-card flat bordered class="witness-edit__panel witness-feed">
              <q-card-section class="witness-feed__body">
                <div class="witness-feed__current">
                  <div>
                    <div class="witness-edit__panel-eyebrow">Current on-chain feed</div>
                    <strong>{{ feed.rate ? feedRateLabel(feed.rate) : 'No feed' }}</strong>
                    <span>{{ feed.ageLabel }} · {{ feed.deviationLabel }} from median</span>
                  </div>
                  <q-badge :color="feed.color" text-color="black">{{ feed.label }}</q-badge>
                </div>

                <div class="witness-feed__grid">
                  <q-input
                    v-model.number="feedForm.hbdPerHive"
                    outlined
                    dense
                    type="number"
                    step="0.001"
                    min="0.001"
                    max="1000"
                    label="HBD per 1 HIVE"
                    suffix="HBD"
                    :error="Boolean(feedValidation.error)"
                    :error-message="feedValidation.error"
                  >
                    <template #prepend><q-icon name="price_change" aria-hidden="true" /></template>
                  </q-input>
                  <div class="witness-feed__preview">
                    <span>Broadcast as</span>
                    <code>{{ feedBaseLabel }} / 1.000 HIVE</code>
                    <span :class="Math.abs(feedDeviation || 0) > 5 ? 'is-warn' : ''">
                      {{ feedDeviationLabel }} from the current median
                    </span>
                  </div>
                </div>

                <div class="witness-feed__actions">
                  <q-btn flat dense no-caps color="primary" icon="functions" label="Use Hive median" @click="useMedianFeed" />
                  <q-btn flat dense no-caps color="primary" icon="trending_up" label="Use market" @click="useMarketFeed" />
                  <q-btn flat dense no-caps color="primary" icon="history" label="Use current feed" @click="useCurrentFeed" />
                  <q-btn
                    no-caps
                    color="primary"
                    icon="publish"
                    label="Queue feed publish"
                    :disable="!feedValidation.valid"
                    @click="confirmFeed = true"
                  />
                  <q-btn flat no-caps color="grey" icon="content_copy" label="Copy CLI" :disable="!feedCli" @click="copyFeedCli" />
                </div>

                <div class="witness-feed__preview-json">
                  <span class="net-eyebrow">feed_publish preview</span>
                  <code>{{ feedPreviewJson }}</code>
                </div>

                <div class="witness-feed__cadence">
                  <q-input
                    v-model.number="preferences.feedTargetHours"
                    outlined
                    dense
                    type="number"
                    min="1"
                    max="168"
                    label="Remind me every"
                    suffix="hours"
                    @blur="savePreference('feedTargetHours', preferences.feedTargetHours)"
                  />
                  <span>
                    Last feed {{ feed.ageLabel }}. Your target is every {{ preferences.feedTargetHours }} hours;
                    the console raises an alert when the feed passes it.
                  </span>
                </div>

                <p class="witness-edit__field-note">
                  The feed is stored as HBD base and HIVE quote. A value of
                  <code>{{ feedBaseLabel || '0.034 HBD' }}</code> means one HIVE is worth that many HBD.
                  Only the top 21 witnesses' feeds count toward the chain median.
                </p>
              </q-card-section>
            </q-card>
          </section>

          <section id="witness-rank" class="net-section" aria-labelledby="witness-rank-title">
            <div class="net-section__head">
              <div>
                <h2 id="witness-rank-title" class="net-section__title">Rank and voters</h2>
                <span class="net-section__hint">Election buffer, direct voters and voter concentration</span>
              </div>
              <q-btn flat dense no-caps color="primary" icon="content_copy" label="Copy public link" @click="copyShareLink" />
            </div>

            <div class="witness-rank__grid">
              <q-card flat bordered class="witness-edit__panel">
                <q-card-section>
                  <div class="witness-rank__head">
                    <span class="witness-rank__number">#{{ rankAvailable && rankInfo.activeRank ? rankInfo.activeRank : '—' }}</span>
                    <q-badge :color="rankStatus.color" :text-color="rankStatus.color === 'blue-grey-9' ? 'white' : 'black'">{{ rankStatus.label }}</q-badge>
                  </div>
                  <template v-if="rankAvailable">
                    <div class="witness-rank__bar">
                      <q-linear-progress
                        :value="rankInfo.progress"
                        color="primary"
                        rounded
                        size="8px"
                        :aria-label="'Approval is ' + Math.round(rankInfo.progress * 100) + '% of the top-20 cutoff'"
                      />
                    </div>
                    <dl class="witness-rank__facts">
                      <div>
                        <dt>Approval</dt>
                        <dd>{{ votesHp }}</dd>
                      </div>
                      <div>
                        <dt>#20 cutoff</dt>
                        <dd>{{ formatHp(rankInfo.cutoffHp) }}</dd>
                      </div>
                      <div>
                        <dt>{{ rankInfo.inTopTwenty ? 'Buffer above #20' : 'Gap to #20' }}</dt>
                        <dd :class="rankInfo.inTopTwenty ? 'is-good' : 'is-warn'">{{ rankBufferLabel }}</dd>
                      </div>
                      <div>
                        <dt>Raw rank</dt>
                        <dd>#{{ rankInfo.rawRank || '—' }} of {{ rankInfo.totalRaw }}</dd>
                      </div>
                      <div v-if="rankInfo.above">
                        <dt>Above</dt>
                        <dd>@{{ rankInfo.above.owner }} · {{ formatHp(rankInfo.above.hp) }}</dd>
                      </div>
                      <div v-if="rankInfo.below">
                        <dt>Below</dt>
                        <dd>@{{ rankInfo.below.owner }} · {{ formatHp(rankInfo.below.hp) }}</dd>
                      </div>
                    </dl>
                  </template>
                  <p v-else class="witness-edit__field-note">
                    The ranked witness list could not be loaded. Approval is still shown from the
                    witness row, but rank, cutoff and buffer are unavailable.
                  </p>
                  <p class="witness-edit__field-note">
                    Active rank skips witnesses with the null signing key. The raw rank includes them,
                    so a disabled witness can sit above active witnesses in the directory list.
                  </p>
                </q-card-section>
              </q-card>

              <q-card flat bordered class="witness-edit__panel">
                <q-card-section>
                  <div class="witness-rank__head">
                    <span class="witness-edit__panel-title">Direct voters</span>
                    <q-btn
                      flat
                      dense
                      no-caps
                      size="sm"
                      color="primary"
                      icon="groups"
                      :loading="voterCountLoading"
                      label="Refresh count"
                      @click="loadVoterCount"
                    />
                  </div>
                  <div class="witness-rank__voters">
                    <strong>{{ voterCount === null ? '—' : voterCount.toLocaleString('en-US') }}{{ voterCountTruncated ? '+' : '' }}</strong>
                    <span>accounts vote for @{{ username }} directly</span>
                    <span v-if="sinceLastVisit.available && sinceLastVisit.voterDelta" :class="deltaClass(sinceLastVisit.voterDelta)">
                      {{ signedNumber(sinceLastVisit.voterDelta) }} since your last visit
                    </span>
                  </div>
                  <p class="witness-edit__field-note">
                    Approval can include proxied stake; the voter list only shows direct voters.
                    The voter analysis below samples accounts for HP and age bands.
                  </p>
                  <div class="witness-rank__actions">
                    <q-btn flat dense no-caps color="primary" icon="share" label="Copy vote ask" @click="copyVoteAsk" />
                    <q-btn flat dense no-caps color="primary" icon="link" label="Copy public link" @click="copyShareLink" />
                    <q-btn v-if="!selfVoted && !account?.proxy" flat dense no-caps color="green-9" icon="how_to_vote" label="Vote for yourself" @click="voteForSelf" />
                  </div>
                </q-card-section>
              </q-card>
            </div>

            <witness-voter-segments
              :witnesses="witnesses"
              :global-props="globalProps"
              :default-owner="username"
            />

            <witness-vote-calculator
              :account="account"
              :global-props="globalProps"
              :witnesses="witnesses"
              :proxy="account?.proxy || ''"
              :default-owner="username"
              class="witness-rank__calculator"
            />
          </section>

          <section id="witness-earnings" class="net-section" aria-labelledby="witness-earnings-title">
            <div class="net-section__head">
              <div>
                <h2 id="witness-earnings-title" class="net-section__title">Earnings and runway</h2>
                <span class="net-section__hint">Producer rewards, monthly projection and optional server cost</span>
              </div>
              <q-btn
                flat
                dense
                no-caps
                color="primary"
                icon="download"
                label="Export CSV"
                :disable="rewardHistoryLoading"
                @click="exportRewards"
              />
            </div>

            <q-card flat bordered class="witness-edit__panel witness-earnings">
              <q-card-section>
                <div v-if="rewardHistoryLoading" class="witness-earnings__loading" role="status" aria-live="polite">
                  <q-skeleton type="rect" height="64px" />
                  <span>Reading producer rewards from account history…</span>
                </div>
                <template v-else>
                  <div class="witness-earnings__grid">
                    <div>
                      <span>Last 7 days</span>
                      <strong>{{ formatHp(earningsSummary.hp) }}</strong>
                      <small>{{ formatUsd(earningsSummary.usd) }} · {{ earningsSummary.count.toLocaleString('en-US') }} rewards</small>
                    </div>
                    <div>
                      <span>Per day</span>
                      <strong>{{ formatHp(earningsSummary.perDay.hp) }}</strong>
                      <small>{{ formatUsd(earningsSummary.perDay.usd) }}</small>
                    </div>
                    <div>
                      <span>30-day projection</span>
                      <strong>{{ formatHp(earningsSummary.monthly.hp) }}</strong>
                      <small>{{ formatUsd(earningsSummary.monthly.usd) }}</small>
                    </div>
                    <div>
                      <span>Net after cost</span>
                      <strong :class="netEarnings.profitable ? 'is-good' : 'is-warn'">{{ formatUsd(netEarnings.netUsd) }}</strong>
                      <small v-if="netEarnings.runwayMonths !== null">{{ netEarnings.runwayMonths.toFixed(2) }} months of runway</small>
                      <small v-else>{{ netEarnings.profitable ? 'Covered by rewards' : 'Set a monthly cost to see runway' }}</small>
                    </div>
                  </div>

                  <div class="witness-earnings__chart" role="img" aria-label="Producer rewards per day over the loaded window">
                    <span
                      v-for="row in earningsSummary.daily"
                      :key="row.date"
                      class="witness-earnings__bar"
                      :style="{ height: earningsBarHeight(row.hp) + '%' }"
                      :title="row.date + ': ' + formatHp(row.hp)"
                    ></span>
                  </div>
                </template>

                <div class="witness-earnings__cost">
                  <q-input
                    v-model.number="preferences.monthlyCostUsd"
                    outlined
                    dense
                    type="number"
                    min="0"
                    prefix="$"
                    label="Monthly server / infrastructure cost"
                    @blur="savePreference('monthlyCostUsd', preferences.monthlyCostUsd)"
                  />
                  <span>Stored in this browser only. Used to estimate net profit and runway.</span>
                </div>

                <dl v-if="walletSummary" class="witness-earnings__wallet">
                  <div><dt>Liquid</dt><dd>{{ tidyAmount(walletSummary.liquidHive.toFixed(3) + ' HIVE') }} · {{ tidyAmount(walletSummary.liquidHbd.toFixed(3) + ' HBD') }}</dd></div>
                  <div><dt>Own HP</dt><dd>{{ formatHp(walletSummary.stakedHive) }}</dd></div>
                  <div><dt>Effective HP</dt><dd>{{ formatHp(walletSummary.effectiveHp) }}</dd></div>
                  <div><dt>Powerdown</dt><dd>{{ walletSummary.powerdownHp ? formatHp(walletSummary.powerdownHp) + ' / week' : 'None' }}</dd></div>
                </dl>

                <p class="witness-edit__field-note">
                  Producer rewards are paid in VESTS and shown as HP-equivalent. The 7-day window is
                  read from account history; 30-day figures are an estimate. {{ rewardHistoryNote }}
                </p>
              </q-card-section>
            </q-card>
          </section>

          <section id="witness-security" class="net-section" aria-labelledby="witness-security-title">
            <div class="net-section__head">
              <div>
                <h2 id="witness-security-title" class="net-section__title">Security and keys</h2>
                <span class="net-section__hint">Signing-key hygiene, authorities, resource credits and maintenance</span>
              </div>
              <router-link :to="'/recovery/@' + username" class="witness-edit__profile-link">Open recovery</router-link>
            </div>

            <div class="witness-security__grid">
              <q-card flat bordered class="witness-edit__panel">
                <q-card-section>
                  <div class="witness-edit__panel-head">
                    <div>
                      <div class="witness-edit__panel-eyebrow">Block signing</div>
                      <h3 class="witness-edit__panel-title">Published key</h3>
                    </div>
                    <q-badge :color="witnessSigningDisabled ? 'red-9' : 'green-9'" text-color="white">
                      {{ witnessSigningDisabled ? 'Disabled' : 'Enabled' }}
                    </q-badge>
                  </div>
                  <code class="witness-security__key">{{ shortKey(witness.signing_key) }}</code>
                  <ul v-if="keyFindings.length" class="witness-security__findings">
                    <li v-for="finding in keyFindings" :key="finding.id" :class="'is-' + finding.severity">
                      <q-icon :name="finding.icon" size="16px" aria-hidden="true" />
                      <span><strong>{{ finding.label }}:</strong> {{ finding.detail }}</span>
                    </li>
                  </ul>
                  <p v-else class="witness-edit__field-note">No key-reuse signals were found in the current witness set.</p>

                  <div class="witness-security__node-key">
                    <q-input
                      v-model="nodeKeyInput"
                      outlined
                      dense
                      label="Public key from your node config.ini"
                      placeholder="STM..."
                      @blur="checkNodeKey"
                    />
                    <q-badge v-if="nodeKeyChecked" :color="nodeKeyMatch ? 'green-9' : 'red-9'" text-color="white">
                      {{ nodeKeyMatch ? 'Matches on-chain key' : 'Does not match' }}
                    </q-badge>
                  </div>
                  <p class="witness-edit__field-note">
                    Compare the public key in your node configuration with the key published on chain.
                    The private key never belongs in this browser.
                  </p>
                </q-card-section>
              </q-card>

              <q-card flat bordered class="witness-edit__panel">
                <q-card-section>
                  <div class="witness-edit__panel-head">
                    <div>
                      <div class="witness-edit__panel-eyebrow">Resource credits</div>
                      <h3 class="witness-edit__panel-title">Broadcast budget</h3>
                    </div>
                    <q-badge color="blue-grey-9" text-color="white">{{ rcStats ? 'Live' : 'Unavailable' }}</q-badge>
                  </div>
                  <dl class="witness-security__rc">
                    <div><dt>Feed publish</dt><dd>{{ rcBudget.feedAffordable === null ? '—' : rcBudget.feedAffordable.toLocaleString('en-US') + ' left' }}</dd></div>
                    <div><dt>Witness update</dt><dd>{{ rcBudget.updateAffordable === null ? '—' : rcBudget.updateAffordable.toLocaleString('en-US') + ' left' }}</dd></div>
                    <div><dt>Witness vote</dt><dd>{{ rcBudget.voteAffordable === null ? '—' : rcBudget.voteAffordable.toLocaleString('en-US') + ' left' }}</dd></div>
                  </dl>
                  <p class="witness-edit__field-note">
                    Approximate counts from the current RC pool and per-operation average costs. Actual
                    costs vary with chain state.
                  </p>
                </q-card-section>
              </q-card>
            </div>

            <authority-risk-card v-if="account" :account="account" :witness="witness" class="witness-security__authority" />

            <div class="witness-security__grid">
              <q-card flat bordered class="witness-edit__panel">
                <q-card-section>
                  <div class="witness-edit__panel-head">
                    <div>
                      <div class="witness-edit__panel-eyebrow">Rotation</div>
                      <h3 class="witness-edit__panel-title">Signing-key checklist</h3>
                    </div>
                    <q-btn flat dense no-caps size="sm" color="primary" icon="enhanced_encryption" label="Generate key" @click="scrollTo('witness-settings')" />
                  </div>
                  <ul class="witness-security__steps">
                    <li v-for="step in rotationSteps" :key="step.key">
                      <q-checkbox
                        :model-value="step.done"
                        dense
                        :label="step.label"
                        @update:model-value="toggleRotationStep(step.key, $event)"
                      />
                      <span v-if="step.hint" class="witness-security__step-hint">{{ step.hint }}</span>
                    </li>
                  </ul>
                  <p class="witness-edit__field-note">
                    The checklist is stored locally. Generate the keypair in Settings, configure the node,
                    publish the public key, verify producer rewards resume, then remove the old key.
                  </p>
                </q-card-section>
              </q-card>

              <q-card flat bordered class="witness-edit__panel">
                <q-card-section>
                  <div class="witness-edit__panel-head">
                    <div>
                      <div class="witness-edit__panel-eyebrow">Maintenance</div>
                      <h3 class="witness-edit__panel-title">Signing controls</h3>
                    </div>
                  </div>
                  <p class="witness-edit__field-note">
                    Disabling signing publishes the null key and removes the witness from the schedule.
                    It stops producer rewards and shows a signing-disabled warning to voters. Use it only
                    for planned maintenance or an incident.
                  </p>
                  <div class="witness-security__actions">
                    <q-btn flat dense no-caps color="primary" icon="tune" label="Open signing settings" @click="scrollTo('witness-settings')" />
                    <q-btn v-if="!witnessSigningDisabled" flat dense no-caps color="red" icon="key_off" label="Disable signing" @click="confirmDisable = true" />
                  </div>
                </q-card-section>
              </q-card>
            </div>
          </section>

          <section id="witness-governance" class="net-section" aria-labelledby="witness-governance-title">
            <div class="net-section__head">
              <div>
                <h2 id="witness-governance-title" class="net-section__title">Governance and profile</h2>
                <span class="net-section__hint">Witness votes, DHF votes, expiry and the public witness description</span>
              </div>
              <q-btn flat dense no-caps color="primary" icon="refresh" label="Refresh governance" :loading="proposalsLoading" @click="loadGovernance" />
            </div>

            <div class="witness-governance__grid">
              <q-card flat bordered class="witness-edit__panel">
                <q-card-section>
                  <div class="witness-edit__panel-head">
                    <div>
                      <div class="witness-edit__panel-eyebrow">Witness votes</div>
                      <h3 class="witness-edit__panel-title">{{ witnessVotes.length }} / 30 cast</h3>
                    </div>
                    <q-badge :color="account?.proxy ? 'orange-9' : 'blue-grey-9'" :text-color="account?.proxy ? 'black' : 'white'">
                      {{ account?.proxy ? 'Proxy @' + account.proxy : 'Direct' }}
                    </q-badge>
                  </div>
                  <p v-if="account?.proxy" class="witness-edit__field-note">
                    Votes are controlled by proxy @{{ account.proxy }}. Clear the proxy on the directory before voting directly.
                  </p>
                  <ul v-if="witnessVotes.length" class="witness-governance__chips" aria-label="Witness votes">
                    <li v-for="name in witnessVotes" :key="name">
                      <router-link :to="'/@' + name">@{{ name }}</router-link>
                    </li>
                  </ul>
                  <p v-else class="witness-edit__field-note">No witness votes are set.</p>
                  <div class="witness-governance__expiry" :class="{ 'is-warn': governance.expiring }">
                    <q-icon name="schedule" size="15px" aria-hidden="true" />
                    <span>{{ governance.label }}</span>
                    <q-btn
                      flat
                      dense
                      no-caps
                      size="sm"
                      color="primary"
                      label="Refresh votes"
                      :disable="!governanceSummary.votedActive.length"
                      @click="confirmGovernanceRefresh = true"
                    />
                  </div>
                </q-card-section>
              </q-card>

              <q-card flat bordered class="witness-edit__panel">
                <q-card-section>
                  <div class="witness-edit__panel-head">
                    <div>
                      <div class="witness-edit__panel-eyebrow">DHF</div>
                      <h3 class="witness-edit__panel-title">Proposal votes</h3>
                    </div>
                    <q-badge color="blue-grey-9" text-color="white">{{ governanceSummary.votedActive.length }} active</q-badge>
                  </div>
                  <dl class="witness-governance__stats">
                    <div><dt>Voted</dt><dd>{{ governanceSummary.votedCount }}</dd></div>
                    <div><dt>Active</dt><dd>{{ governanceSummary.votedActive.length }}</dd></div>
                    <div><dt>Funded</dt><dd>{{ governanceSummary.fundedCount }}</dd></div>
                    <div><dt>Ending soon</dt><dd>{{ governanceSummary.expiringCount }}</dd></div>
                  </dl>
                  <ul v-if="governanceSummary.topVoted.length" class="witness-governance__proposals">
                    <li v-for="proposal in governanceSummary.topVoted" :key="proposal.id">
                      <router-link :to="'/proposals/' + proposal.id">{{ proposal.subject || 'Proposal #' + proposal.id }}</router-link>
                      <span>{{ proposal.daysLeft }}d left</span>
                    </li>
                  </ul>
                  <p v-else class="witness-edit__field-note">No active proposal votes are recorded for this account.</p>
                  <q-btn flat dense no-caps color="primary" icon="account_balance" label="Open proposals" to="/proposals" />
                </q-card-section>
              </q-card>
            </div>

            <div id="witness-renewals" class="witness-governance__extra">
              <governance-renewal-center
                :account="account"
                :proposals="proposals"
                :voted-proposal-ids="renewalVotedIds"
                @renewed="onGovernanceQueued"
              />
            </div>

            <div id="witness-compare" class="witness-governance__extra">
              <witness-ballot-compare
                :username="username"
                :my-votes="witnessVotes"
                :witnesses="witnesses"
                :global-props="globalProps"
                :hardfork-version="hardforkVersion"
                :proxy="account?.proxy || ''"
                @queued="onCompareQueued"
              />
            </div>

            <div id="witness-journal" class="witness-governance__extra">
              <governance-journal :account="account || username" />
            </div>

            <q-card flat bordered class="witness-edit__panel">
              <q-card-section>
                <div class="witness-edit__panel-head">
                  <div>
                    <div class="witness-edit__panel-eyebrow">Public identity</div>
                    <h3 class="witness-edit__panel-title">Witness description</h3>
                  </div>
                  <span class="net-key-hint"><q-icon name="edit_note" size="14px" aria-hidden="true" /> Requires posting key</span>
                </div>
                <q-input
                  v-model="witnessDescription"
                  outlined
                  dense
                  type="textarea"
                  autogrow
                  maxlength="2000"
                  counter
                  label="How voters see your witness"
                  hint="Stored in posting_json_metadata.profile.witness_description"
                />
                <div class="witness-governance__description-actions">
                  <q-btn
                    color="primary"
                    no-caps
                    icon="save"
                    label="Save description"
                    :disable="!descriptionDirty || descriptionSaving"
                    :loading="descriptionSaving"
                    @click="saveDescription"
                  />
                  <q-btn flat no-caps color="grey" icon="undo" label="Reset" :disable="!descriptionDirty" @click="resetDescription" />
                  <span class="witness-edit__field-note">Updates posting metadata only. The active key is not requested.</span>
                </div>
              </q-card-section>
            </q-card>
          </section>

          <section id="witness-operations" class="net-section" aria-labelledby="witness-operations-title">
            <div class="net-section__head">
              <div>
                <h2 id="witness-operations-title" class="net-section__title">Operations and upgrades</h2>
                <span class="net-section__hint">Version alignment, RPC probe, node config and incident runbooks</span>
              </div>
              <q-btn no-caps outline color="primary" icon="dns" label="API nodes" to="/nodes" />
            </div>

            <div class="witness-operations__grid">
              <q-card flat bordered class="witness-edit__panel">
                <q-card-section>
                  <div class="witness-edit__panel-head">
                    <div>
                      <div class="witness-edit__panel-eyebrow">Version</div>
                      <h3 class="witness-edit__panel-title">{{ versionStatus.label }}</h3>
                    </div>
                    <q-badge :color="versionStatus.color" text-color="black">v{{ witness.running_version || '?' }}</q-badge>
                  </div>
                  <dl class="witness-operations__facts">
                    <div><dt>Running</dt><dd>v{{ witness.running_version || '—' }}</dd></div>
                    <div><dt>Schedule majority</dt><dd>v{{ schedule?.majority_version || '—' }}</dd></div>
                    <div><dt>Hardfork version</dt><dd>v{{ hardforkVersion || '—' }}</dd></div>
                    <div><dt>Required witnesses</dt><dd>{{ schedule?.hardfork_required_witnesses || '—' }}</dd></div>
                    <div><dt>Hardfork vote</dt><dd>v{{ witness.hardfork_version_vote || '—' }}</dd></div>
                    <div><dt>Hardfork time vote</dt><dd>{{ witness.hardfork_time_vote || '—' }}</dd></div>
                  </dl>
                  <div class="witness-operations__actions">
                    <q-btn flat dense no-caps color="primary" icon="open_in_new" label="Release notes" :href="versionLink" target="_blank" rel="noopener noreferrer" />
                    <q-btn flat dense no-caps color="primary" icon="health_and_safety" label="Network health" to="/health" />
                  </div>
                </q-card-section>
              </q-card>

              <q-card flat bordered class="witness-edit__panel">
                <q-card-section>
                  <div class="witness-edit__panel-head">
                    <div>
                      <div class="witness-edit__panel-eyebrow">RPC</div>
                      <h3 class="witness-edit__panel-title">Probe your node</h3>
                    </div>
                    <q-badge :color="nodeProbe?.ok ? 'green-9' : nodeProbe ? 'red-9' : 'blue-grey-9'" text-color="white">
                      {{ nodeProbe ? (nodeProbe.ok ? 'Online' : 'Unreachable') : 'Not checked' }}
                    </q-badge>
                  </div>
                  <q-input
                    v-model="preferences.rpcUrl"
                    outlined
                    dense
                    label="Your RPC endpoint"
                    placeholder="https://api.example.com"
                    @blur="savePreference('rpcUrl', preferences.rpcUrl)"
                  />
                  <div class="witness-operations__actions">
                    <q-btn no-caps color="primary" icon="network_check" label="Probe node" :loading="nodeProbeLoading" @click="probeNode" />
                    <q-btn v-if="nodeProbe" flat dense no-caps color="primary" icon="open_in_new" label="Open" :href="preferences.rpcUrl" target="_blank" rel="noopener noreferrer" />
                  </div>
                  <dl v-if="nodeProbe" class="witness-operations__facts witness-operations__facts--probe">
                    <div><dt>Head</dt><dd>{{ nodeProbe.head ? nodeProbe.head.toLocaleString('en-US') : '—' }}</dd></div>
                    <div><dt>Latency</dt><dd>{{ Number.isFinite(nodeProbe.latency) ? Math.round(nodeProbe.latency) + ' ms' : '—' }}</dd></div>
                    <div><dt>Version</dt><dd>{{ nodeProbe.version || '—' }}</dd></div>
                    <div><dt>Chain</dt><dd>{{ nodeProbe.chainId ? shortKey(nodeProbe.chainId) : '—' }}</dd></div>
                  </dl>
                  <p v-if="nodeProbe && !nodeProbe.ok" class="witness-edit__field-note is-warn">{{ nodeProbe.error || 'The node did not answer.' }}</p>
                </q-card-section>
              </q-card>
            </div>

            <q-card flat bordered class="witness-edit__panel">
              <q-card-section>
                <div class="witness-edit__panel-head">
                  <div>
                    <div class="witness-edit__panel-eyebrow">Node handoff</div>
                    <h3 class="witness-edit__panel-title">config.ini template</h3>
                  </div>
                  <q-btn flat dense no-caps color="primary" icon="content_copy" label="Copy template" @click="copyConfig" />
                </div>
                <pre class="witness-operations__config" tabindex="0" aria-label="Witness config template">{{ configTemplate }}</pre>
                <p class="witness-edit__field-note">
                  Placeholders only. Keep the signing WIF on the node, never in this browser or a shared document.
                </p>
              </q-card-section>
            </q-card>

            <q-card flat bordered class="witness-edit__panel">
              <q-card-section>
                <div class="witness-edit__panel-head">
                  <div>
                    <div class="witness-edit__panel-eyebrow">Runbook</div>
                    <h3 class="witness-edit__panel-title">Common incidents</h3>
                  </div>
                </div>
                <ol class="witness-operations__runbook">
                  <li><strong>Signing disabled:</strong> generate or restore a key in Settings, configure the node, publish the public key, then watch producer rewards resume.</li>
                  <li><strong>Key compromise:</strong> generate a new keypair, update the node, publish the new public key, verify signing, then remove the old key. Use the recovery console for account authorities.</li>
                  <li><strong>Node down:</strong> publish the null signing key to leave the schedule, restore the node, then publish the saved key and verify the first reward.</li>
                  <li><strong>Feed stale:</strong> check the price source, publish a feed inside the median band, and keep the reminder interval realistic.</li>
                  <li><strong>Version behind:</strong> compare running and majority versions above, read the release notes, upgrade in a maintenance window, then confirm the next signed block.</li>
                </ol>
              </q-card-section>
            </q-card>
          </section>
        </template>

        <q-card v-if="!witness" flat bordered class="witness-edit__notice">
          <q-card-section>
            <div class="witness-edit__notice-head">
              <q-icon name="fiber_new" color="green" size="22px" aria-hidden="true" />
              <h2 id="witness-register-title" class="net-section__title">Register a new witness</h2>
            </div>
            <p>
              @{{ username }} is not registered as a witness. Fill in the signing key and URL
              for your node, then queue a witness update with the active key. Registration also
              uses the <code>witness_update</code> operation.
            </p>
            <ol class="witness-launch-list">
              <li>Generate a fresh signing keypair and store the private half on the node.</li>
              <li>Set the witness URL and the public signing key in the form below.</li>
              <li>Queue the registration, then publish a price feed.</li>
              <li>Vote for yourself and monitor the first producer rewards.</li>
            </ol>
          </q-card-section>
        </q-card>

        <section id="witness-settings" class="net-section" aria-labelledby="witness-settings-title">
          <div class="net-section__head">
            <div>
              <h2 id="witness-settings-title" class="net-section__title">
                {{ witness ? 'Witness properties' : 'Registration properties' }}
              </h2>
              <span class="net-section__hint">Changes are previewed before they are queued.</span>
            </div>
            <span class="net-key-hint">
              <q-icon name="key" size="14px" aria-hidden="true" />
              Requires active key
            </span>
          </div>

          <q-card v-if="witness && schedule?.median_props" flat bordered class="witness-edit__panel witness-median">
            <q-card-section>
              <div class="witness-edit__panel-head">
                <div>
                  <div class="witness-edit__panel-eyebrow">Network baseline</div>
                  <h3 class="witness-edit__panel-title">Median witness properties</h3>
                </div>
                <div class="witness-median__actions">
                  <q-badge :color="propsComparison.allMatch ? 'green-9' : 'orange-9'" :text-color="propsComparison.allMatch ? 'white' : 'black'">
                    {{ propsComparison.allMatch ? 'All aligned' : propsComparison.mismatchCount + ' differ' }}
                  </q-badge>
                  <q-btn flat dense no-caps color="primary" icon="sync" label="Use network median" @click="useMedianProps" />
                </div>
              </div>
              <table class="witness-median__table">
                <caption class="sr-only">Witness properties compared with the network median</caption>
                <thead>
                  <tr>
                    <th scope="col">Property</th>
                    <th scope="col">Yours</th>
                    <th scope="col">Median</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in propsComparison.rows" :key="row.key">
                    <th scope="row">{{ row.label }}</th>
                    <td>{{ row.value }}</td>
                    <td>{{ row.median }}</td>
                    <td>
                      <span class="witness-median__status" :class="'is-' + row.status">{{ row.detail }}</span>
                    </td>
                  </tr>
                </tbody>
              </table>

              <div class="witness-subsidies">
                <div>
                  <span>Witness subsidy pool</span>
                  <strong>{{ Number(witness?.available_witness_account_subsidies || 0).toLocaleString('en-US') }}</strong>
                </div>
                <div>
                  <span>Chain subsidy pool</span>
                  <strong>{{ Number(globalProps?.available_account_subsidies || 0).toLocaleString('en-US') }}</strong>
                </div>
                <p>
                  Subsidies are a separate budget for creating accounts at a reduced or zero HIVE fee.
                  Your <strong>budget</strong> and <strong>decay</strong> control how quickly the witness pool refills;
                  the pool above is the current balance. The chain decides the real RC cost per account,
                  so this is a budget — not a fixed number of accounts.
                </p>
              </div>
            </q-card-section>
          </q-card>

          <q-card flat bordered class="witness-edit__form-card">
            <q-card-section>
              <h3 class="witness-edit__subhead">Public identity</h3>
              <div class="witness-edit__fields">
                <q-input
                  v-model="form.url"
                  outlined
                  dense
                  label="Witness URL"
                  type="url"
                  placeholder="https://your-witness.example"
                  :error="Boolean(fieldError('url'))"
                  :error-message="fieldError('url')"
                  @blur="attempted = true"
                >
                  <template #prepend><q-icon name="link" aria-hidden="true" /></template>
                </q-input>
                <q-input
                  v-model="form.signingKey"
                  outlined
                  dense
                  label="Public signing key"
                  placeholder="STM..."
                  :error="Boolean(fieldError('signingKey'))"
                  :error-message="fieldError('signingKey')"
                  @blur="attempted = true"
                >
                  <template #prepend><q-icon name="key" aria-hidden="true" /></template>
                </q-input>
                <div class="witness-edit__key-actions">
                  <q-btn
                    flat
                    dense
                    no-caps
                    color="primary"
                    icon="enhanced_encryption"
                    label="Generate a fresh signing keypair"
                    @click="keypairDialog = true"
                  />
                  <span>Generates a public/private pair locally. The private key is never stored.</span>
                </div>

                <div class="witness-edit__keys" role="group" aria-labelledby="saved-keys-title">
                  <div class="witness-edit__keys-head">
                    <h4 id="saved-keys-title" class="witness-edit__keys-title">Saved signing keys</h4>
                    <q-btn
                      flat
                      dense
                      no-caps
                      color="primary"
                      icon="bookmark_add"
                      label="Save current key"
                      @click="openKeyDialog"
                    />
                  </div>

                  <p v-if="!savedKeys.length" class="witness-edit__keys-empty">
                    Save the current public key with a label to switch between node signing keys later.
                  </p>

                  <ul v-else class="witness-edit__keys-list">
                    <li v-for="saved in savedKeys" :key="saved.key" class="witness-edit__key">
                      <button
                        type="button"
                        class="witness-edit__key-apply"
                        :aria-label="'Use signing key ' + saved.label"
                        @click="applySavedKey(saved)"
                      >
                        <span class="witness-edit__key-label">{{ saved.label }}</span>
                        <code>{{ shortSigningKey(saved.key) }}</code>
                        <q-icon
                          v-if="saved.key === form.signingKey.trim()"
                          name="check_circle"
                          color="green"
                          size="16px"
                          aria-label="Currently selected"
                        />
                      </button>
                      <q-btn
                        flat
                        dense
                        round
                        color="grey"
                        icon="delete_outline"
                        :aria-label="'Delete saved signing key ' + saved.label"
                        title="Delete saved key"
                        @click="deleteSavedKey(saved)"
                      />
                    </li>
                  </ul>

                  <p class="witness-edit__keys-note">
                    Saved in this browser only. These are public keys, never private keys.
                  </p>
                </div>

                <p class="witness-edit__field-note">
                  Use the public key from your witness node's <code>config.ini</code>.
                  Never paste a private key. The null key
                  <code>{{ disabledKey }}</code> disables block signing.
                </p>
              </div>

              <h3 class="witness-edit__subhead">Chain parameters</h3>
              <div class="witness-edit__fields">
                <q-input
                  v-model="form.accountCreationFee"
                  outlined
                  dense
                  label="Account creation fee"
                  hint="HIVE asset, or a fee schedule is not supported here"
                  :error="Boolean(fieldError('accountCreationFee'))"
                  :error-message="fieldError('accountCreationFee')"
                  @blur="attempted = true"
                />
                <q-input
                  v-model.number="form.maximumBlockSize"
                  outlined
                  dense
                  type="number"
                  label="Maximum block size"
                  suffix="bytes"
                  :error="Boolean(fieldError('maximumBlockSize'))"
                  :error-message="fieldError('maximumBlockSize')"
                  @blur="attempted = true"
                />
                <q-input
                  v-model.number="form.hbdInterestPercent"
                  outlined
                  dense
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  label="HBD savings interest"
                  suffix="% APR"
                  :error="Boolean(fieldError('hbdInterestPercent'))"
                  :error-message="fieldError('hbdInterestPercent')"
                  @blur="attempted = true"
                />
                <p class="witness-edit__field-note">
                  The chain stores the HBD rate in basis points; {{ Number(form.hbdInterestPercent || 0).toFixed(2) }}%
                  is broadcast as {{ Math.round(Number(form.hbdInterestPercent || 0) * 100) }}.
                </p>
              </div>

              <h3 class="witness-edit__subhead">Advanced account subsidies</h3>
              <div class="witness-edit__fields">
                <q-input
                  v-model.number="form.subsidyBudget"
                  outlined
                  dense
                  type="number"
                  label="Account subsidy budget"
                  :error="Boolean(fieldError('subsidyBudget'))"
                  :error-message="fieldError('subsidyBudget')"
                  @blur="attempted = true"
                />
                <q-input
                  v-model.number="form.subsidyDecay"
                  outlined
                  dense
                  type="number"
                  label="Account subsidy decay"
                  :error="Boolean(fieldError('subsidyDecay'))"
                  :error-message="fieldError('subsidyDecay')"
                  @blur="attempted = true"
                />
              </div>
            </q-card-section>

            <q-separator />

            <q-card-actions class="witness-edit__actions">
              <q-btn
                no-caps
                :color="witness ? 'primary' : 'green-9'"
                :icon="witness ? 'publish' : 'person_add'"
                :label="witness ? 'Queue witness update' : 'Queue witness registration'"
                @click="submit"
              />
              <q-btn
                v-if="witness && !signingDisabled"
                flat
                no-caps
                color="red"
                icon="key_off"
                label="Disable signing"
                @click="confirmDisable = true"
              />
              <q-btn flat no-caps color="grey" icon="undo" label="Reset changes" :disable="!isDirty" @click="reset" />
              <q-space />
              <span v-if="isDirty" class="net-chip net-chip--warning">Unsaved changes</span>
              <span v-else class="net-key-hint">No changes yet</span>
            </q-card-actions>
          </q-card>
        </section>

        <section class="net-section" aria-labelledby="witness-preview-title">
          <div class="net-section__head">
            <div>
              <h2 id="witness-preview-title" class="net-section__title">Transaction preview</h2>
              <span class="net-section__hint">This is exactly what will enter the signing queue.</span>
            </div>
            <q-btn flat dense no-caps color="primary" icon="content_copy" label="Copy cli_wallet command" @click="copyCli" />
          </div>

          <q-card flat bordered class="witness-edit__preview">
            <q-card-section>
              <ul v-if="formDiff.length" class="witness-diff" aria-label="Changed witness properties">
                <li v-for="row in formDiff" :key="row.key">
                  <span>{{ row.label }}</span>
                  <code>{{ row.from }}</code>
                  <q-icon name="arrow_forward" size="14px" aria-hidden="true" />
                  <code>{{ row.to }}</code>
                </li>
              </ul>
              <p v-else class="witness-edit__field-note">No property changes are pending.</p>
              <div class="witness-edit__cli">
                <code>{{ cli }}</code>
              </div>
              <json-viewer :data="payload" class="witness-edit__json" tabindex="0" role="region" aria-label="Witness update JSON preview" />
            </q-card-section>
          </q-card>
        </section>
      </template>
    </div>

    <q-dialog v-model="confirmFeed">
      <q-card class="witness-edit__dialog">
        <q-card-section>
          <h2 class="text-h6 q-my-none">Publish this price feed?</h2>
          <p>
            Queues <code>feed_publish</code> with active authority for @{{ username }}:
            <strong>{{ feedBaseLabel }} per 1.000 HIVE</strong>.
            {{ feedDeviationLabel }} from the current median.
          </p>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" v-close-popup />
          <q-btn color="primary" no-caps icon="publish" label="Queue feed publish" @click="publishFeed" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="confirmGovernanceRefresh">
      <q-card class="witness-edit__dialog">
        <q-card-section>
          <h2 class="text-h6 q-my-none">Refresh governance votes?</h2>
          <p>
            Queues one <code>update_proposal_votes</code> for the {{ governanceSummary.votedActive.length }} active proposals
            you currently support. This refreshes their expiry and requires your active key.
          </p>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" v-close-popup />
          <q-btn color="primary" no-caps icon="how_to_vote" label="Queue refresh" @click="refreshGovernanceVotes" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="confirmDisable">
      <q-card class="witness-edit__dialog">
        <q-card-section>
          <h2 class="text-h6 q-my-none">Disable block signing?</h2>
          <p>
            This queues a witness update with the null signing key. Your witness will stop
            signing blocks until you publish a new valid public key. The update requires your
            active key.
          </p>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" v-close-popup />
          <q-btn color="red" no-caps icon="key_off" label="Disable signing" @click="disableSigning" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="confirmRegister">
      <q-card class="witness-edit__dialog">
        <q-card-section>
          <h2 class="text-h6 q-my-none">Register @{{ username }} as a witness?</h2>
          <p>
            This queues a <code>witness_update</code> with the properties shown in the preview.
            Registration and every later update require your active key. You can edit the
            properties again after registration.
          </p>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" v-close-popup />
          <q-btn color="green-9" no-caps icon="person_add" label="Queue registration" @click="queueUpdate" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="keyDialog">
      <q-card class="witness-edit__dialog">
        <q-card-section>
          <h2 class="text-h6 q-my-none">Save public signing key</h2>
          <p>
            Give this key a label so you can switch between node signing keys quickly.
            Only the public key is stored, locally in this browser.
          </p>
          <q-input
            v-model="keyLabel"
            outlined
            dense
            label="Label"
            placeholder="e.g. Primary node"
            maxlength="40"
            class="q-mt-md"
            :error="Boolean(keyError)"
            :error-message="keyError"
            autofocus
            @keyup.enter="saveCurrentKey"
          />
          <div class="witness-edit__key-preview">
            <span>Public key</span>
            <code>{{ form.signingKey }}</code>
          </div>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" v-close-popup />
          <q-btn color="primary" no-caps icon="bookmark_add" label="Save key" @click="saveCurrentKey" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <witness-signing-key-dialog
      v-model="keypairDialog"
      :account="account || $hiveStore.accounts[username] || null"
      @use="applyGeneratedSigningKey"
    />
  </q-page>
</template>

<style scoped>
.witness-console {
  min-width: 0;
}

#witness-overview,
#witness-production,
#witness-feed,
#witness-rank,
#witness-earnings,
#witness-security,
#witness-governance,
#witness-operations,
#witness-settings {
  scroll-margin-top: 84px;
}

.witness-edit__state {
  gap: var(--space-3);
  padding: var(--space-6) var(--space-4);
}

.witness-edit__state-title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-md);
}

.witness-edit__state p {
  max-width: 56ch;
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.witness-edit__profile-link {
  color: var(--c-link);
  font-size: var(--fs-xs);
  font-weight: 600;
  text-decoration: none;
}

.witness-jump {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
  margin-bottom: var(--space-4);
}

.witness-jump a {
  padding: 0.28rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: 999px;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  text-decoration: none;
}

.witness-jump a:hover,
.witness-jump a:focus-visible {
  color: var(--c-text);
  border-color: color-mix(in srgb, var(--c-link) 40%, transparent);
  background: color-mix(in srgb, var(--c-link) 8%, transparent);
}

.witness-edit__panel {
  overflow: hidden;
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.witness-edit__panel + .witness-edit__panel {
  margin-top: var(--space-3);
}

.witness-edit__panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.witness-edit__panel-eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.witness-edit__panel-title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
}

.witness-edit__panel-note {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.witness-overview-panel {
  margin-top: var(--space-3);
}

.witness-overview-panel__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.witness-overview-panel__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.witness-since-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: var(--space-2);
}

.witness-since-grid > div {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
  padding: 0.5rem 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.witness-since-grid span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.witness-since-grid strong {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.witness-since-grid strong.is-good { color: var(--c-positive); }
.witness-since-grid strong.is-warn { color: var(--c-warning-soft); }

.witness-sparkline {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-link) 4%, transparent);
  color: var(--c-link);
}

.witness-sparkline svg {
  width: 100%;
  height: 46px;
  overflow: visible;
}

.witness-sparkline__legend {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.witness-sparkline__legend .is-good { color: var(--c-positive); }
.witness-sparkline__legend .is-warn { color: var(--c-warning-soft); }

.witness-watch {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.witness-watch > div:first-child {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
}

.witness-watch strong {
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
}

.witness-watch span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.witness-watch__actions {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  flex-wrap: wrap;
}

.witness-subsidies {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2) var(--space-3);
  margin-top: 0.65rem;
  padding-top: 0.6rem;
  border-top: 1px solid var(--border-subtle);
}

.witness-subsidies > div {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
  padding: 0.45rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.witness-subsidies span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.witness-subsidies strong {
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.witness-subsidies p {
  grid-column: 1 / -1;
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.witness-subsidies p strong { color: var(--c-text-soft); font-size: inherit; }

.witness-production__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.witness-production__status {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.6rem 0.7rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.witness-production__status > div {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
}

.witness-production__status strong {
  color: var(--c-text);
  font-size: var(--fs-base);
}

.witness-production__status span {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.witness-production__status a {
  color: var(--c-link);
  text-decoration: none;
}

.witness-production__dot {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--c-text-faint);
}

.witness-production__status.is-signing .witness-production__dot { background: var(--c-positive); }
.witness-production__status.is-disabled .witness-production__dot { background: var(--c-negative); }
.witness-production__status.is-missed .witness-production__dot { background: var(--c-warning); }

.witness-production__facts,
.witness-rank__facts,
.witness-operations__facts,
.witness-governance__stats,
.witness-security__rc,
.witness-earnings__wallet {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr));
  gap: 0.45rem 0.8rem;
  margin: 0;
}

.witness-production__facts div,
.witness-rank__facts div,
.witness-operations__facts div,
.witness-governance__stats div,
.witness-security__rc div,
.witness-earnings__wallet div {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
  padding: 0.45rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.witness-production__facts dt,
.witness-rank__facts dt,
.witness-operations__facts dt,
.witness-governance__stats dt,
.witness-security__rc dt,
.witness-earnings__wallet dt {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.witness-production__facts dd,
.witness-rank__facts dd,
.witness-operations__facts dd,
.witness-governance__stats dd,
.witness-security__rc dd,
.witness-earnings__wallet dd {
  margin: 0;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.witness-production__facts dd.is-warn,
.witness-rank__facts dd.is-warn { color: var(--c-warning-soft); }
.witness-rank__facts dd.is-good { color: var(--c-positive); }

.witness-production__chart {
  display: flex;
  align-items: flex-end;
  gap: 2px;
  height: 54px;
  padding: 0.35rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.witness-production__bar {
  flex: 1;
  min-width: 2px;
  min-height: 2px;
  border-radius: 2px 2px 0 0;
  background: color-mix(in srgb, var(--c-link) 70%, transparent);
}

.witness-production__recent {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.witness-production__recent li {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  padding: 0.25rem 0.35rem;
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.witness-production__recent li:first-child { border-top: 0; }
.witness-production__recent code { color: var(--c-positive); font-size: var(--fs-2xs); }

.witness-feed__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.witness-feed__current {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.witness-feed__current > div {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
}

.witness-feed__current strong {
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.witness-feed__current span {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.witness-feed__grid {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
  gap: var(--space-3);
  align-items: start;
}

.witness-feed__preview {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.witness-feed__preview span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.witness-feed__preview code {
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  overflow-wrap: anywhere;
}

.witness-feed__preview .is-warn { color: var(--c-warning-soft); }

.witness-feed__actions,
.witness-feed__cadence,
.witness-rank__actions,
.witness-security__actions,
.witness-operations__actions,
.witness-governance__description-actions,
.witness-median__actions {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.witness-feed__preview-json {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: var(--c-bg-deep);
}

.witness-feed__preview-json code {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.witness-feed__cadence {
  align-items: flex-start;
}

.witness-feed__cadence > :first-child {
  flex: 0 1 190px;
  min-width: 150px;
}

.witness-feed__cadence > span {
  flex: 1 1 280px;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.witness-governance__extra {
  margin-top: var(--space-3);
  scroll-margin-top: 84px;
}

.witness-rank__grid,
.witness-security__grid,
.witness-governance__grid,
.witness-operations__grid,
.witness-earnings__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}

.witness-rank__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.witness-rank__number {
  color: var(--c-text);
  font-size: var(--fs-xl);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.witness-rank__bar {
  margin: 0.55rem 0 0.75rem;
}

.witness-rank__voters {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  margin: 0.35rem 0 0.6rem;
}

.witness-rank__voters strong {
  color: var(--c-text);
  font-size: var(--fs-xl);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.witness-rank__calculator {
  margin-top: var(--space-3);
}

.witness-rank__voters span {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.witness-earnings__grid {
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin-bottom: var(--space-3);
}

.witness-earnings__grid > div {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.witness-earnings__grid span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.witness-earnings__grid strong {
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.witness-earnings__grid strong.is-good { color: var(--c-positive); }
.witness-earnings__grid strong.is-warn { color: var(--c-warning-soft); }

.witness-earnings__grid small {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.witness-earnings__loading {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin-bottom: var(--space-3);
}

.witness-earnings__loading span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.witness-earnings__chart {
  display: flex;
  align-items: flex-end;
  gap: 3px;
  height: 58px;
  margin-bottom: var(--space-3);
  padding: 0.35rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.witness-earnings__bar {
  flex: 1;
  min-width: 3px;
  min-height: 2px;
  border-radius: 2px 2px 0 0;
  background: color-mix(in srgb, var(--c-positive) 65%, transparent);
}

.witness-earnings__cost {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}

.witness-earnings__cost > :first-child {
  flex: 0 1 280px;
  min-width: 220px;
}

.witness-earnings__cost > span {
  flex: 1 1 240px;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.witness-earnings__wallet {
  margin-top: var(--space-2);
}

.witness-security__key {
  display: block;
  margin-top: 0.45rem;
  padding: 0.45rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: var(--c-bg-deep);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  overflow-wrap: anywhere;
}

.witness-security__findings {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0.55rem 0 0;
  padding: 0;
  list-style: none;
}

.witness-security__findings li {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  padding: 0.35rem 0.45rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.witness-security__findings li.is-critical {
  border-color: color-mix(in srgb, var(--c-negative) 40%, transparent);
  color: var(--c-negative);
}

.witness-security__node-key {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
  margin-top: 0.65rem;
}

.witness-security__node-key > :first-child {
  flex: 1 1 260px;
  min-width: 0;
}

.witness-security__steps {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  margin: 0.4rem 0 0;
  padding: 0;
  list-style: none;
}

.witness-security__steps li {
  display: flex;
  flex-direction: column;
  gap: 0.05rem;
  padding: 0.2rem 0;
  border-top: 1px solid var(--border-subtle);
}

.witness-security__steps li:first-child { border-top: 0; }

.witness-security__step-hint {
  margin-left: 2.4rem;
  color: var(--c-positive);
  font-size: var(--fs-2xs);
}

.witness-security__authority {
  margin-bottom: var(--space-3);
}

.witness-governance__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin: 0.45rem 0;
  padding: 0;
  list-style: none;
}

.witness-governance__chips li {
  padding: 0.15rem 0.45rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  font-size: var(--fs-2xs);
}

.witness-governance__chips a {
  color: var(--c-link);
  text-decoration: none;
}

.witness-governance__expiry {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  margin-top: var(--space-3);
  padding: 0.4rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.witness-governance__expiry.is-warn {
  border-color: color-mix(in srgb, var(--c-warning) 40%, transparent);
  color: var(--c-warning-soft);
}

.witness-governance__proposals {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0.45rem 0;
  padding: 0;
  list-style: none;
}

.witness-governance__proposals li {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  padding: 0.3rem 0;
  border-top: 1px solid var(--border-subtle);
  font-size: var(--fs-2xs);
}

.witness-governance__proposals a {
  overflow: hidden;
  color: var(--c-link);
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.witness-governance__proposals span { color: var(--c-text-faint); white-space: nowrap; }

.witness-operations__config {
  max-height: 240px;
  overflow: auto;
  margin: 0.45rem 0 0;
  padding: 0.6rem 0.7rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: var(--c-bg-deep);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.5;
  white-space: pre-wrap;
}

.witness-operations__runbook {
  margin: 0.45rem 0 0;
  padding-left: 1.15rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.witness-operations__runbook li { margin-top: 0.25rem; }
.witness-operations__runbook strong { color: var(--c-text-soft); }

.witness-median {
  margin-bottom: var(--space-3);
}

.witness-median__table {
  width: 100%;
  margin-top: 0.55rem;
  border-collapse: collapse;
  font-size: var(--fs-xs);
}

.witness-median__table th,
.witness-median__table td {
  padding: 0.35rem 0.3rem;
  border-top: 1px solid var(--border-subtle);
  text-align: left;
  vertical-align: top;
}

.witness-median__table thead th {
  border-top: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 500;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.witness-median__table tbody th { color: var(--c-text-soft); font-weight: 600; }
.witness-median__table td { color: var(--c-text-subtle); }

.witness-median__status {
  padding: 0.08rem 0.35rem;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 8%, transparent);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.witness-median__status.is-match { background: color-mix(in srgb, var(--c-positive) 14%, transparent); color: var(--c-positive); }
.witness-median__status.is-above,
.witness-median__status.is-below,
.witness-median__status.is-different { background: color-mix(in srgb, var(--c-warning) 14%, transparent); color: var(--c-warning-soft); }

.witness-diff {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0 0 0.55rem;
  padding: 0;
  list-style: none;
}

.witness-diff li {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  padding: 0.3rem 0.4rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.witness-diff li > span { min-width: 8rem; color: var(--c-text-soft); }
.witness-diff code { color: var(--c-text-muted); overflow-wrap: anywhere; }

.witness-launch-list {
  margin: 0.5rem 0 0;
  padding-left: 1.15rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.witness-edit__warnings {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  margin: var(--space-3) 0 0;
  padding: 0;
  list-style: none;
}

.witness-edit__warnings li {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  padding: 0.45rem 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.witness-edit__warning--critical {
  border-color: color-mix(in srgb, var(--c-negative) 40%, transparent) !important;
  color: var(--c-negative) !important;
}

.witness-edit__warning--warning {
  border-color: color-mix(in srgb, var(--c-warning) 40%, transparent) !important;
  color: var(--c-warning-soft) !important;
}

.witness-edit__notice {
  margin-top: var(--space-4);
  overflow: hidden;
  border-color: color-mix(in srgb, var(--c-positive) 35%, transparent);
  background: color-mix(in srgb, var(--c-positive) 6%, transparent);
}

.witness-edit__notice-head {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin-bottom: 0.35rem;
}

.witness-edit__notice p {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.witness-edit__form-card,
.witness-edit__preview {
  overflow: hidden;
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.witness-edit__subhead {
  margin: 0.2rem 0 0.6rem;
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.witness-edit__subhead:not(:first-child) {
  margin-top: 1.2rem;
}

.witness-edit__fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.55rem var(--space-3);
}

.witness-edit__field-note {
  grid-column: 1 / -1;
  margin: -0.15rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.witness-edit__field-note.is-warn { color: var(--c-warning-soft); }
.witness-edit__field-note--error { color: var(--c-negative); }

.witness-edit__keys {
  grid-column: 1 / -1;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.witness-edit__key-actions {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-top: -0.15rem;
}

.witness-edit__key-actions span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.witness-edit__keys-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.witness-edit__keys-title {
  margin: 0;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.witness-edit__keys-empty,
.witness-edit__keys-note {
  margin: 0.2rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.witness-edit__keys-note { margin-top: 0.4rem; }

.witness-edit__keys-list {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0.45rem 0 0;
  padding: 0;
  list-style: none;
}

.witness-edit__key {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  min-width: 0;
}

.witness-edit__key-apply {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex: 1;
  min-width: 0;
  padding: 0.35rem 0.45rem;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
  color: var(--c-text-soft);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.witness-edit__key-apply:hover,
.witness-edit__key-apply:focus-visible {
  border-color: color-mix(in srgb, var(--c-link) 40%, transparent);
  background: color-mix(in srgb, var(--c-link) 8%, transparent);
}

.witness-edit__key-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-size: var(--fs-xs);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.witness-edit__key-apply code {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.witness-edit__key-preview {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  margin-top: 0.65rem;
  padding: 0.45rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.witness-edit__key-preview span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.witness-edit__key-preview code {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  overflow-wrap: anywhere;
}

@media (max-width: 499px) {
  .witness-edit__key-apply {
    align-items: flex-start;
    flex-direction: column;
    gap: 0.1rem;
  }
}

.witness-edit__field-note code,
.witness-edit__notice code {
  padding: 0.08em 0.3em;
  border-radius: 4px;
  background: color-mix(in srgb, var(--c-text) 7%, transparent);
  color: var(--c-text-soft);
  overflow-wrap: anywhere;
}

.witness-edit__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem;
  padding: 0.7rem 1rem;
}

.witness-edit__cli {
  margin-bottom: 0.55rem;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: var(--c-bg-deep);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.witness-edit__cli code {
  white-space: pre-wrap;
  word-break: break-word;
}

.witness-edit__json {
  max-height: 280px;
  overflow: auto;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  padding: 0.35rem;
}

.witness-edit__dialog {
  width: 100%;
  max-width: 460px;
  border-radius: var(--radius-card);
}

.witness-edit__dialog p {
  margin: 0.5rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

@media (max-width: 999px) {
  .witness-since-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .witness-earnings__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (max-width: 799px) {
  .witness-rank__grid,
  .witness-security__grid,
  .witness-governance__grid,
  .witness-operations__grid,
  .witness-feed__grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .witness-edit__fields { grid-template-columns: minmax(0, 1fr); }
}

@media (max-width: 599px) {
  .witness-since-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .witness-earnings__grid { grid-template-columns: minmax(0, 1fr); }
  .witness-subsidies { grid-template-columns: minmax(0, 1fr); }

  .witness-feed__cadence,
  .witness-earnings__cost {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>

<script>
import { copyToClipboard, exportFile } from 'quasar'
import { defineAsyncComponent } from 'vue'
const jsonViewer = defineAsyncComponent(() => import('components/JsonViewer.vue'))
import HealthStatCard from 'components/health/HealthStatCard.vue'
import WitnessAlertList from 'components/witness/WitnessAlertList.vue'
import WitnessSigningKeyDialog from 'components/witness/WitnessSigningKeyDialog.vue'
import WitnessVoterSegments from 'components/witness/WitnessVoterSegments.vue'
import WitnessVoteCalculator from 'components/witness/WitnessVoteCalculator.vue'
import AuthorityRiskCard from 'components/account/AuthorityRiskCard.vue'
import GovernanceRenewalCenter from 'components/governance/GovernanceRenewalCenter.vue'
import WitnessBallotCompare from 'components/governance/WitnessBallotCompare.vue'
import GovernanceJournal from 'components/governance/GovernanceJournal.vue'
import { recordJournalEntry, recordQueuedAction } from 'src/services/governance/governanceJournal'
import { setPageMeta } from 'src/utils/pageMeta'
import {
  fetchAccount,
  fetchAccountRewardHistory,
  fetchMedianHistoryPrice,
  fetchWitnessByAccount,
  fetchWitnessSnapshot
} from 'src/services/chain/chainData'
import { fetchRcStats, fetchWitnessSchedule } from 'src/services/witness/witnessData'
import {
  DISABLED_SIGNING_KEY,
  buildWitnessUpdate,
  cliWalletCommand,
  formatHp,
  formFromWitness,
  hardforkTagUrl,
  validateSigningKey,
  validateWitnessForm,
  vestsToHp,
  witnessUpdateQueueItem,
  witnessVotesHp
} from 'src/services/witness/witnesses'
import {
  buildFeedPublish,
  feedDeviationPercent,
  feedPublishCliCommand,
  feedPublishQueueItem,
  feedRateLabel,
  feedStatus,
  formatFeedBase,
  medianHbdPerHive,
  validateFeedHbdPerHive,
  witnessFeedRate
} from 'src/services/witness/witnessFeed'
import {
  producerRewardsCsv,
  summarizeProducerRewards,
  earningsNet
} from 'src/services/witness/witnessEarnings'
import {
  DEFAULT_WITNESS_PREFERENCES,
  loadWitnessPreferences,
  saveWitnessPreferences
} from 'src/services/witness/witnessPreferences'
import {
  loadMonitorHistory,
  monitorSinceLastVisit,
  monitorTrend,
  recordMonitorSnapshot,
  snapshotWitnessState
} from 'src/services/witness/witnessMonitorHistory'
import {
  formFromMedianProps,
  governanceExpiry,
  signingKeySafety,
  witnessAlerts,
  witnessFormDiff,
  witnessProductionSummary,
  witnessPropsComparison,
  witnessRankInfo,
  witnessVersionStatus
} from 'src/services/witness/witnessControl'
import {
  addSavedKey,
  loadSavedKeys,
  removeSavedKey,
  saveSavedKeys,
  shortSigningKey
} from 'src/services/witness/witnessKeys'
import {
  getVoterVoteIds,
  isFunded,
  listProposals,
  proposalPhase,
  daysRemaining,
  proposalVotesRefreshQueueItem
} from 'src/services/proposals'
import {
  MAX_ACCOUNT_METADATA_BYTES,
  accountMetadataSize,
  buildPostingMetadataOperation,
  parseAccountMetadata,
  profileFromMetadata,
  setProfileField
} from 'src/services/account/accountMetadata'
import { getHivePrices } from 'src/services/prices'
import { probeHiveNodeFull } from 'src/services/hive/hive'
import { buildPortfolio, formatUsd, tidyAmount } from 'src/services/wallet/wallet'
import { fetchWitnessVoters } from 'src/services/witness/witnessVoters'

function cloneForm (form) {
  return JSON.parse(JSON.stringify(form))
}

function signedNumber (value) {
  const number = Number(value) || 0
  return number > 0 ? '+' + number.toLocaleString('en-US') : number.toLocaleString('en-US')
}

export default {
  name: 'WitnessEdit',
  components: {
    jsonViewer,
    HealthStatCard,
    WitnessAlertList,
    WitnessSigningKeyDialog,
    WitnessVoterSegments,
    WitnessVoteCalculator,
    AuthorityRiskCard,
    GovernanceRenewalCenter,
    WitnessBallotCompare,
    GovernanceJournal
  },
  data () {
    return {
      witness: null,
      witnesses: [],
      rankAvailable: false,
      schedule: null,
      hardforkVersion: '',
      account: null,
      loading: false,
      initToken: 0,
      attempted: false,
      confirmDisable: false,
      confirmRegister: false,
      confirmFeed: false,
      confirmGovernanceRefresh: false,
      form: formFromWitness(null),
      initialForm: formFromWitness(null),
      disabledKey: DISABLED_SIGNING_KEY,
      savedKeys: loadSavedKeys(),
      keyDialog: false,
      keypairDialog: false,
      keyLabel: '',
      keyError: '',
      nowTick: Date.now(),
      medianPrice: null,
      prices: null,
      rcStats: null,
      rewardHistory: null,
      rewardHistoryLoading: false,
      preferences: { ...DEFAULT_WITNESS_PREFERENCES },
      monitorHistory: [],
      sinceLastVisit: { available: false },
      feedForm: { hbdPerHive: 0 },
      voterCount: null,
      voterCountTruncated: false,
      voterCountLoading: false,
      voterToken: 0,
      proposals: [],
      votedIds: new Set(),
      proposalsLoading: false,
      governanceToken: 0,
      witnessDescription: '',
      initialWitnessDescription: '',
      descriptionSaving: false,
      nodeKeyInput: '',
      nodeKeyChecked: false,
      nodeProbe: null,
      nodeProbeLoading: false,
      watchTimer: null,
      lastNotifiedAlertIds: []
    }
  },
  computed: {
    username () {
      return this.$hiveStore.user.username
    },
    globalProps () {
      return this.$hiveStore.globalProps
    },
    hiveUsd () {
      const price = Number(this.prices?.hive?.usd)
      if (Number.isFinite(price) && price > 0) return price
      const median = medianHbdPerHive(this.medianPrice)
      return median > 0 ? median : 0
    },
    hbdUsd () {
      const price = Number(this.prices?.hive_dollar?.usd)
      return Number.isFinite(price) && price > 0 ? price : 1
    },
    votesHp () {
      return this.witness ? formatHp(witnessVotesHp(this.witness.votes, this.globalProps)) : '—'
    },
    medianRate () {
      return medianHbdPerHive(this.medianPrice)
    },
    rankInfo () {
      return witnessRankInfo(this.witnesses, this.username, this.globalProps)
    },
    rankStatus () {
      if (!this.rankAvailable) return { label: 'Rank unavailable', color: 'grey' }
      if (!this.rankInfo.found) return { label: 'Not ranked', color: 'grey' }
      if (this.rankInfo.inTopTwenty) return { label: 'Elected', color: 'green' }
      if (this.rankInfo.inConsensus) return { label: 'Runner-up', color: 'orange' }
      return { label: 'Backup', color: 'blue-grey-9' }
    },
    rankHint () {
      if (!this.rankAvailable) return 'The ranked witness list is unavailable right now'
      if (!this.rankInfo.found) return 'Not in the loaded witness list'
      return 'Raw #' + (this.rankInfo.rawRank || '—') + ' of ' + this.rankInfo.totalRaw + ' loaded · active rank skips disabled witnesses'
    },
    rankBufferLabel () {
      if (!this.rankAvailable) return 'Rank and cutoff unavailable'
      if (!this.rankInfo.found) return '—'
      if (this.rankInfo.inTopTwenty) return 'Buffer ' + formatHp(this.rankInfo.bufferHp) + ' above #20'
      return 'Gap ' + formatHp(this.rankInfo.gapHp) + ' to #20'
    },
    production () {
      return witnessProductionSummary({
        witness: this.witness,
        globalProps: this.globalProps,
        schedule: this.schedule,
        rewards: this.rewardHistory?.rows || [],
        scheduled: this.rankAvailable && this.rankInfo.found ? this.rankInfo.activeRank <= 21 : false,
        now: this.nowTick
      })
    },
    feed () {
      return feedStatus({
        witness: this.witness,
        median: this.medianRate,
        now: this.nowTick,
        rank: this.rankAvailable ? this.rankInfo.activeRank : null
      })
    },
    feedHint () {
      if (!this.feed.available) return 'Publish a feed to join the median'
      return this.feed.deviationLabel + ' from median · ' + this.feed.ageLabel
    },
    versionStatus () {
      return witnessVersionStatus({
        runningVersion: this.witness?.running_version,
        majorityVersion: this.schedule?.majority_version,
        hardforkVersion: this.hardforkVersion
      })
    },
    governance () {
      return governanceExpiry(this.account, this.nowTick)
    },
    renewalVotedIds () {
      return this.votedIds instanceof Set ? [...this.votedIds] : null
    },
    governanceHint () {
      const votes = Array.isArray(this.account?.witness_votes) ? this.account.witness_votes.length : 0
      return votes + '/30 witness votes · ' + this.governanceSummary.votedActive.length + ' active DHF votes'
    },
    witnessVotes () {
      return Array.isArray(this.account?.witness_votes) ? this.account.witness_votes : []
    },
    selfVoted () {
      return this.witnessVotes.map(name => name.toLowerCase()).includes(String(this.username).toLowerCase())
    },
    keyFindings () {
      return signingKeySafety({
        witness: this.witness,
        account: this.account,
        witnesses: this.witnesses
      })
    },
    rcBudget () {
      const stats = this.rcStats?.rc_stats || null
      const pool = Number(stats?.pool?.[0]) || 0
      const costs = stats?.ops || {}
      const feedCost = Number(costs.feed_publish_operation?.avg_cost) || 0
      const updateCost = Number(costs.witness_update_operation?.avg_cost) || 0
      const voteCost = Number(costs.account_witness_vote_operation?.avg_cost) || 0
      const affordable = cost => cost > 0 ? Math.floor(pool / cost) : null
      return {
        pool,
        feedCost,
        updateCost,
        voteCost,
        feedAffordable: affordable(feedCost),
        updateAffordable: affordable(updateCost),
        voteAffordable: affordable(voteCost)
      }
    },
    alerts () {
      if (!this.witness) return []
      return witnessAlerts({
        witness: this.witness,
        account: this.account,
        globalProps: this.globalProps,
        schedule: this.schedule,
        rankInfo: this.rankInfo,
        rankAvailable: this.rankAvailable,
        feed: this.feed,
        rc: this.rcBudget,
        keyFindings: this.keyFindings,
        governance: this.governance,
        production: this.production,
        hardforkVersion: this.hardforkVersion,
        now: this.nowTick,
        feedTargetHours: this.preferences.feedTargetHours
      })
    },
    feedValidation () {
      return validateFeedHbdPerHive(this.feedForm.hbdPerHive)
    },
    feedBaseLabel () {
      return this.feedValidation.valid ? formatFeedBase(this.feedValidation.value) : '—'
    },
    feedOperation () {
      if (!this.username || !this.feedValidation.valid) return null
      return buildFeedPublish({ publisher: this.username, hbdPerHive: this.feedValidation.value })
    },
    feedPreviewJson () {
      return this.feedOperation ? JSON.stringify(this.feedOperation[1], null, 2) : 'Enter a valid feed price'
    },
    feedCli () {
      return this.feedValidation.valid ? feedPublishCliCommand(this.username, this.feedValidation.value) : ''
    },
    feedDeviation () {
      return feedDeviationPercent(this.feedForm.hbdPerHive, this.medianRate)
    },
    feedDeviationLabel () {
      if (this.feedDeviation === null) return '—'
      return (this.feedDeviation >= 0 ? '+' : '') + this.feedDeviation.toFixed(2) + '%'
    },
    propsComparison () {
      return witnessPropsComparison(this.witness?.props, this.schedule?.median_props)
    },
    validation () {
      return validateWitnessForm(this.form)
    },
    isDirty () {
      return JSON.stringify(this.form) !== JSON.stringify(this.initialForm)
    },
    formDiff () {
      return witnessFormDiff(this.form, this.initialForm)
    },
    payload () {
      return buildWitnessUpdate({ owner: this.username || '', form: this.form })
    },
    cli () {
      return cliWalletCommand(this.payload)
    },
    signingDisabled () {
      return this.form.signingKey === DISABLED_SIGNING_KEY
    },
    witnessSigningDisabled () {
      return this.witness?.signing_key === DISABLED_SIGNING_KEY
    },
    nodeKeyMatch () {
      const value = this.nodeKeyInput.trim()
      return Boolean(value) && value === this.witness?.signing_key
    },
    earningsSummary () {
      return summarizeProducerRewards(this.rewardHistory?.rows || [], this.globalProps, {
        windowDays: 7,
        priceUsd: this.hiveUsd,
        now: this.nowTick
      })
    },
    netEarnings () {
      return earningsNet(this.earningsSummary, this.preferences.monthlyCostUsd)
    },
    rewardHistoryNote () {
      if (this.rewardHistoryLoading) return 'Reading producer rewards from account history; totals update when it finishes.'
      if (!this.rewardHistory) return 'Account history is unavailable right now.'
      if (this.rewardHistory.truncated) return 'The history read hit its page limit, so the window is a sample.'
      if (this.rewardHistory.failed) return 'Part of the history read failed; the summary keeps the rows already read.'
      return 'The history read completed within its page budget.'
    },
    walletSummary () {
      if (!this.account || !this.globalProps) return null
      return buildPortfolio({
        account: this.account,
        globalProps: this.globalProps,
        hivePriceUsd: this.hiveUsd,
        hbdPriceUsd: this.hbdUsd,
        hiveChange: null,
        hbdChange: null
      })
    },
    monitorTrendData () {
      return monitorTrend(this.monitorHistory)
    },
    approvalSparkline () {
      const points = this.monitorTrendData.points
      if (points.length < 2) return ''
      const values = points.map(point => Number(point.approvalHp) || 0)
      const min = Math.min(...values)
      const max = Math.max(...values)
      const spread = max - min || 1
      return values.map((value, index) => {
        const x = (index / (values.length - 1)) * 100
        const y = 28 - ((value - min) / spread) * 26
        return x.toFixed(2) + ',' + y.toFixed(2)
      }).join(' ')
    },
    governanceSummary () {
      const voted = this.votedIds instanceof Set ? this.votedIds : new Set()
      const active = this.proposals.filter(proposal => proposalPhase(proposal, new Date(this.nowTick)) === 'active')
      const votedActive = active.filter(proposal => voted.has(Number(proposal.id)))
      const returnProposal = this.proposals.find(proposal => Number(proposal.id) === 0)
      const returnVotes = Number(returnProposal?.total_votes) || 0
      const funded = votedActive.filter(proposal => isFunded(proposal, returnVotes))
      const expiring = votedActive.filter(proposal => {
        const days = daysRemaining(proposal, new Date(this.nowTick))
        return days >= 0 && days <= 30
      })
      const topVoted = votedActive
        .map(proposal => ({
          ...proposal,
          daysLeft: Math.max(0, Math.ceil(daysRemaining(proposal, new Date(this.nowTick))))
        }))
        .sort((a, b) => a.daysLeft - b.daysLeft)
        .slice(0, 5)
      return {
        votedCount: voted.size,
        votedActive,
        fundedCount: funded.length,
        expiringCount: expiring.length,
        topVoted
      }
    },
    descriptionDirty () {
      return this.witnessDescription !== this.initialWitnessDescription
    },
    rotationSteps () {
      const checklist = this.preferences.rotationChecklist || {}
      return [
        { key: 'generated', label: 'Generate a new keypair', done: Boolean(checklist.generated) },
        { key: 'configured', label: 'Configure the node with the new private key', done: Boolean(checklist.configured) },
        {
          key: 'published',
          label: 'Publish the new public key on chain',
          done: Boolean(checklist.published),
          hint: this.witness?.signing_key === this.form.signingKey.trim() ? 'On-chain key matches the form' : ''
        },
        { key: 'verified', label: 'Verify signing and producer rewards resume', done: Boolean(checklist.verified) },
        { key: 'retired', label: 'Remove the old key from the node', done: Boolean(checklist.retired) }
      ]
    },
    publicUrl () {
      return this.username ? '/witness/' + this.username : ''
    },
    shareUrl () {
      if (typeof window === 'undefined') return this.publicUrl
      return window.location.origin + this.publicUrl
    },
    voteAskText () {
      return [
        'I run the Hive witness @' + this.username + '.',
        '',
        'Rank: #' + (this.rankAvailable ? (this.rankInfo.activeRank || '—') : '—') + ' · Approval: ' + this.votesHp + ' · Feed: ' + this.feed.label,
        'If you support independent infrastructure, my witness page and vote link are here:',
        this.shareUrl,
        '',
        'You can vote at ' + (typeof window !== 'undefined' ? window.location.origin : '') + '/witnesses?search=' + encodeURIComponent(this.username)
      ].join('\n')
    },
    versionLink () {
      return hardforkTagUrl(this.schedule?.majority_version || this.hardforkVersion)
    },
    configTemplate () {
      const witnessUrl = String(this.witness?.url || 'https://your-witness.example')
      return [
        '# Hive witness node configuration (placeholders)',
        'witness = "' + (this.username || 'your-witness') + '"',
        'private-key = "<WITNESS_SIGNING_WIF>"',
        'shared-file-size = 5000000',
        'witness-url = ' + JSON.stringify(witnessUrl),
        'seed-node = "any"',
        'p2p-endpoint = "0.0.0.0:2001"',
        'rpc-endpoint = "127.0.0.1:8090"',
        'plugin = "witness"',
        'plugin = "rc"',
        'plugin = "database_api"',
        'plugin = "network_broadcast_api"',
        '',
        '# Keep the WIF on the node only. Never paste it into a chat, post or website.',
        '# Public key to publish on chain:',
        '# ' + (this.witness?.signing_key || 'STM...')
      ].join('\n')
    }
  },
  watch: {
    username (value) {
      this.initToken += 1
      this.voterToken += 1
      this.governanceToken += 1
      if (value) {
        this.init()
        return
      }
      this.witness = null
      this.witnesses = []
      this.rankAvailable = false
      this.schedule = null
      this.account = null
      this.rewardHistory = null
      this.rewardHistoryLoading = false
      this.rcStats = null
      this.form = formFromWitness(null)
      this.initialForm = formFromWitness(null)
      this.attempted = false
      this.loading = false
      this.monitorHistory = []
      this.sinceLastVisit = { available: false }
      this.nodeKeyInput = ''
      this.nodeKeyChecked = false
      this.nodeProbe = null
      this.voterCount = null
      this.voterCountTruncated = false
      this.proposals = []
      this.votedIds = new Set()
    }
  },
  mounted () {
    setPageMeta({
      title: 'Hive witness console — signing, feed, rank and earnings',
      description: 'Review signing, publish a price feed, track rank and voters, estimate producer rewards, audit keys and operate a Hive witness.',
      url: '/witness'
    })
    if (this.username) this.init()
    this.startWatch()
  },
  beforeUnmount () {
    if (this.watchTimer) clearInterval(this.watchTimer)
    this.watchTimer = null
  },
  methods: {
    formatHp,
    formatUsd,
    tidyAmount,
    vestsToHp,
    feedRateLabel,
    shortKey (value) {
      const text = String(value || '')
      return text.length > 22 ? text.slice(0, 10) + '…' + text.slice(-8) : text
    },
    shortSigningKey,
    formatDate (value) {
      if (!value) return '—'
      return new Date(Number(value)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    },
    signedNumber,
    signedHp (value) {
      const number = Number(value) || 0
      return (number > 0 ? '+' : '') + formatHp(number)
    },
    deltaClass (value) {
      const number = Number(value) || 0
      if (number > 0) return 'is-good'
      if (number < 0) return 'is-warn'
      return ''
    },
    productionBarHeight (count) {
      const max = Math.max(...this.production.hourly.map(bucket => bucket.count), 1)
      return Math.max(3, Math.round((Number(count) / max) * 100))
    },
    earningsBarHeight (hp) {
      const max = Math.max(...this.earningsSummary.daily.map(row => row.hp), 1)
      return Math.max(3, Math.round((Number(hp) / max) * 100))
    },
    fieldError (field) {
      if (!this.attempted) return ''
      return this.validation.errors[field] || ''
    },
    openKeyDialog () {
      const key = String(this.form.signingKey || '').trim()
      if (!validateSigningKey(key)) {
        this.$q.notify({ type: 'warning', message: 'Enter a valid public signing key before saving it.' })
        return
      }
      const existing = this.savedKeys.find(item => item.key === key)
      this.keyLabel = existing?.label || ''
      this.keyError = ''
      this.keyDialog = true
    },
    saveCurrentKey () {
      const key = String(this.form.signingKey || '').trim()
      if (!validateSigningKey(key)) {
        this.keyError = 'Enter a valid public signing key first.'
        return
      }
      const label = String(this.keyLabel || '').trim()
      if (!label) {
        this.keyError = 'Add a short label for this key.'
        return
      }

      this.savedKeys = addSavedKey(this.savedKeys, key, label)
      saveSavedKeys(this.savedKeys)
      this.keyDialog = false
      this.keyError = ''
      this.$q.notify({
        type: 'positive',
        message: 'Saved public signing key “' + label.slice(0, 40) + '”.'
      })
    },
    applySavedKey (saved) {
      this.form.signingKey = saved.key
      this.$q.notify({
        type: 'info',
        message: 'Using saved key “' + saved.label + '”. The transaction preview is updated.'
      })
    },
    applyGeneratedSigningKey (publicKey) {
      this.form.signingKey = publicKey
      this.attempted = false
      this.$q.notify({
        type: 'info',
        message: 'Fresh public signing key placed in the form.',
        caption: 'Review the witness update, then queue it with your active key.'
      })
    },
    deleteSavedKey (saved) {
      this.savedKeys = removeSavedKey(this.savedKeys, saved.key)
      saveSavedKeys(this.savedKeys)
      this.$q.notify({ type: 'info', message: 'Removed saved key “' + saved.label + '”.' })
    },
    async init () {
      if (!this.username) return
      const token = ++this.initToken
      const requested = this.username
      this.loading = true
      try {
        const results = await Promise.allSettled([
          fetchWitnessSnapshot(300),
          fetchWitnessByAccount(requested, { force: true }),
          fetchWitnessSchedule(),
          this.$hive.api.callAsync('condenser_api.get_hardfork_version', []),
          fetchAccount(requested),
          fetchRcStats(requested),
          fetchMedianHistoryPrice(),
          getHivePrices()
        ])

        // A login switch while these reads were in flight must not put A's
        // witness (and signing key/URL) into B's editable form.
        if (token !== this.initToken || this.username !== requested) return

        const [snapshotResult, witnessResult, scheduleResult, hardforkResult, accountResult, rcResult, medianResult, pricesResult] = results

        const witness = witnessResult.status === 'fulfilled' ? witnessResult.value : null
        const snapshot = snapshotResult.status === 'fulfilled' ? snapshotResult.value : null
        const list = snapshot?.witnesses?.length
          ? snapshot.witnesses
          : (witness ? [witness] : [])
        if (witness && !list.some(row => row.owner === witness.owner)) list.push(witness)

        this.witness = witness || null
        this.witnesses = list
        this.rankAvailable = Boolean(snapshot?.witnesses?.length)
        if (snapshot?.globalProps) this.$hiveStore.updateGlobalProps(snapshot.globalProps)
        this.schedule = scheduleResult.status === 'fulfilled' ? scheduleResult.value : null
        this.hardforkVersion = hardforkResult.status === 'fulfilled' ? (hardforkResult.value || '') : ''
        this.account = accountResult.status === 'fulfilled'
          ? (accountResult.value || this.$hiveStore.accounts[requested] || null)
          : (this.$hiveStore.accounts[requested] || null)
        this.rcStats = rcResult.status === 'fulfilled' ? rcResult.value : null
        this.medianPrice = medianResult.status === 'fulfilled' ? medianResult.value : null
        this.prices = pricesResult.status === 'fulfilled' ? pricesResult.value : null
        this.form = formFromWitness(witness)
        this.initialForm = cloneForm(this.form)
        this.attempted = false
        this.preferences = loadWitnessPreferences(requested)
        this.feedForm.hbdPerHive = witnessFeedRate(witness) || medianHbdPerHive(this.medianPrice) || 0
        this.witnessDescription = profileFromMetadata(parseAccountMetadata(this.account?.posting_json_metadata).value).witness_description || ''
        this.initialWitnessDescription = this.witnessDescription
        this.nowTick = Date.now()
        this.voterCount = null
        this.voterCountTruncated = false

        this.updateMonitorSnapshot()

        if (witness) {
          this.loadVoterCount()
          this.loadGovernance()
          this.loadRewardHistory(requested)
        }
      } catch {
        if (token !== this.initToken || this.username !== requested) return
        this.$q.notify({ type: 'negative', message: 'Could not load witness data' })
      } finally {
        if (token === this.initToken) this.loading = false
      }
    },
    async loadRewardHistory (requested = this.username) {
      if (!requested) return
      const token = this.initToken
      this.rewardHistoryLoading = true
      try {
        // The 7-day producer-reward window can span ten 1,000-row history
        // pages, which is far slower than the core status reads. Load it after
        // the console renders instead of holding the whole page on it.
        const history = await fetchAccountRewardHistory(requested, { windowDays: 7, maxPages: 10 })
        if (token !== this.initToken || this.username !== requested) return
        this.rewardHistory = history
        this.updateMonitorSnapshot(this.sinceLastVisit.available)
      } catch {
        if (token !== this.initToken || this.username !== requested) return
        this.rewardHistory = null
      } finally {
        if (token === this.initToken) this.rewardHistoryLoading = false
      }
    },
    updateMonitorSnapshot (recompute = true) {
      if (!this.username || !this.witness) return
      const current = snapshotWitnessState({
        witness: this.witness,
        rankInfo: this.rankAvailable ? this.rankInfo : { ...this.rankInfo, activeRank: 0 },
        feed: this.feed,
        producerRewards: this.earningsSummary.count,
        voterCount: this.voterCount,
        at: Date.now()
      })
      if (!current) return
      const history = loadMonitorHistory(this.username)
      if (recompute) this.sinceLastVisit = monitorSinceLastVisit(history, current)
      this.monitorHistory = recordMonitorSnapshot(this.username, current)
    },
    async loadVoterCount () {
      if (!this.username) return
      const token = ++this.voterToken
      this.voterCountLoading = true
      try {
        const voters = await fetchWitnessVoters(this.username, { limit: 5000 })
        if (token !== this.voterToken) return
        this.voterCount = voters.length
        this.voterCountTruncated = voters.length >= 5000
        this.updateMonitorSnapshot(this.sinceLastVisit.available)
      } catch {
        if (token !== this.voterToken) return
        this.voterCount = null
      } finally {
        if (token === this.voterToken) this.voterCountLoading = false
      }
    },
    async loadGovernance () {
      if (!this.username) return
      const token = ++this.governanceToken
      this.proposalsLoading = true
      try {
        const [proposals, votedIds] = await Promise.all([
          listProposals({ force: true }),
          getVoterVoteIds(this.username)
        ])
        if (token !== this.governanceToken) return
        this.proposals = Array.isArray(proposals) ? proposals : []
        this.votedIds = votedIds instanceof Set ? votedIds : new Set(Array.isArray(votedIds) ? votedIds : [])
      } catch {
        if (token !== this.governanceToken) return
        this.proposals = []
        this.votedIds = new Set()
      } finally {
        if (token === this.governanceToken) this.proposalsLoading = false
      }
    },
    savePreference (key, value) {
      this.preferences = saveWitnessPreferences(this.username, { ...this.preferences, [key]: value })
    },
    useMedianFeed () {
      const value = Math.round(this.medianRate * 1000) / 1000
      if (value > 0) this.feedForm.hbdPerHive = value
    },
    useMarketFeed () {
      const value = Math.round((this.hiveUsd / (this.hbdUsd || 1)) * 1000) / 1000
      if (value > 0) this.feedForm.hbdPerHive = value
    },
    useCurrentFeed () {
      const value = witnessFeedRate(this.witness)
      if (value > 0) this.feedForm.hbdPerHive = Math.round(value * 1000) / 1000
    },
    publishFeed () {
      this.confirmFeed = false
      const item = feedPublishQueueItem(this.username, this.feedValidation.value)
      if (!item) {
        this.$q.notify({ type: 'negative', message: 'Enter a valid feed price first.' })
        return
      }
      this.$hiveStore.addToQueue(item)
      this.$q.notify({
        type: 'positive',
        message: 'Feed publish queued. Requires your active key.',
        caption: 'The on-chain feed changes after the transaction is broadcast.'
      })
    },
    copyFeedCli () {
      if (!this.feedCli) return
      copyToClipboard(this.feedCli)
      this.$q.notify({ type: 'positive', message: 'Feed cli_wallet command copied' })
    },
    useMedianProps () {
      const median = formFromMedianProps(this.schedule?.median_props)
      this.form = { ...this.form, ...median }
      this.attempted = false
      this.$q.notify({ type: 'info', message: 'Network median properties placed in the form.' })
    },
    saveDescription () {
      if (!this.account || !this.descriptionDirty) return
      const parsed = parseAccountMetadata(this.account.posting_json_metadata)
      if (!parsed.ok) {
        this.$q.notify({ type: 'negative', message: 'The current posting metadata is not valid JSON. Open the profile editor to repair it.' })
        return
      }
      const next = setProfileField(parsed.value, 'witness_description', this.witnessDescription.trim())
      if (accountMetadataSize(next) > MAX_ACCOUNT_METADATA_BYTES && accountMetadataSize(next) > accountMetadataSize(parsed.value)) {
        this.$q.notify({
          type: 'negative',
          message: 'The posting metadata would exceed ' + MAX_ACCOUNT_METADATA_BYTES.toLocaleString('en-US') + ' bytes. Shorten the description.'
        })
        return
      }
      const operation = buildPostingMetadataOperation(this.username, JSON.stringify(next))
      this.descriptionSaving = true
      try {
        this.$hiveStore.addToQueue([this.username, 'posting', operation])
        this.account = { ...this.account, posting_json_metadata: JSON.stringify(next) }
        this.initialWitnessDescription = this.witnessDescription
        this.$q.notify({
          type: 'positive',
          message: 'Witness description queued. Requires your posting key.',
          caption: 'The profile updates after the transaction is broadcast.'
        })
      } finally {
        this.descriptionSaving = false
      }
    },
    resetDescription () {
      this.witnessDescription = this.initialWitnessDescription
    },
    refreshGovernanceVotes () {
      this.confirmGovernanceRefresh = false
      const ids = this.governanceSummary.votedActive.map(proposal => Number(proposal.id)).filter(Number.isInteger)
      const item = proposalVotesRefreshQueueItem(this.username, ids)
      if (!item) {
        this.$q.notify({ type: 'warning', message: 'There are no governance votes to refresh.' })
        return
      }
      this.$hiveStore.addToQueue(item)
      recordJournalEntry(this.username, {
        type: 'renewal',
        summary: 'Proposal ballot renewal queued for ' + ids.length + ' active proposal' + (ids.length === 1 ? '' : 's'),
        meta: { proposals: ids }
      })
      this.$q.notify({
        type: 'positive',
        message: 'Governance vote refresh queued for ' + ids.length + ' proposal' + (ids.length === 1 ? '' : 's') + '.',
        caption: 'Requires your active key.'
      })
    },
    voteForSelf () {
      if (!this.username) return
      this.$hiveStore.addToQueue([this.username, 'active', ['account_witness_vote', {
        account: this.username,
        witness: this.username,
        approve: true
      }]])
      recordQueuedAction(this.username, {
        type: 'witness-vote',
        summary: 'Self-vote queued for @' + this.username,
        meta: { witness: this.username, approve: true }
      })
      this.$q.notify({ type: 'positive', message: 'Self-vote queued. Requires your active key.' })
    },
    onGovernanceQueued () {
      this.$q.notify({ type: 'info', message: 'Renewal added to the signing queue. Nothing is broadcast until you sign.' })
    },
    onCompareQueued ({ owners }) {
      if (!this.account || !owners?.length) return
      const current = new Set(Array.isArray(this.account.witness_votes) ? this.account.witness_votes : [])
      for (const owner of owners) current.add(owner)
      this.account = { ...this.account, witness_votes: [...current] }
    },
    checkNodeKey () {
      this.nodeKeyChecked = Boolean(this.nodeKeyInput.trim())
    },
    toggleRotationStep (key, value) {
      const checklist = { ...(this.preferences.rotationChecklist || {}), [key]: Boolean(value) }
      this.savePreference('rotationChecklist', checklist)
    },
    copyShareLink () {
      copyToClipboard(this.shareUrl)
      this.$q.notify({ type: 'positive', message: 'Public witness link copied', caption: this.shareUrl })
    },
    copyVoteAsk () {
      copyToClipboard(this.voteAskText)
      this.$q.notify({ type: 'positive', message: 'Vote request copied' })
    },
    copyConfig () {
      copyToClipboard(this.configTemplate)
      this.$q.notify({ type: 'positive', message: 'config.ini template copied' })
    },
    exportRewards () {
      if (!this.earningsSummary.count) {
        this.$q.notify({ type: 'warning', message: 'There are no producer rewards in the loaded window.' })
        return
      }
      const csv = producerRewardsCsv(this.earningsSummary, this.globalProps, this.hiveUsd)
      const status = exportFile(this.username + '-producer-rewards.csv', csv, 'text/csv')
      if (status !== true) this.$q.notify({ type: 'negative', message: 'The browser could not download the rewards file.' })
    },
    async probeNode () {
      const url = String(this.preferences.rpcUrl || '').trim()
      if (!/^https?:\/\//i.test(url)) {
        this.$q.notify({ type: 'warning', message: 'Enter an http:// or https:// RPC endpoint first.' })
        return
      }
      this.nodeProbeLoading = true
      this.nodeProbe = null
      try {
        this.nodeProbe = await probeHiveNodeFull(url)
      } catch {
        this.nodeProbe = { ok: false, error: 'The node could not be reached.' }
      } finally {
        this.nodeProbeLoading = false
      }
    },
    scrollTo (id) {
      if (typeof document === 'undefined') return
      const element = document.getElementById(id)
      if (element) element.scrollIntoView({ behavior: 'smooth', block: 'start' })
    },
    handleAlertAction (action) {
      const map = {
        feed: 'witness-feed',
        production: 'witness-production',
        rank: 'witness-rank',
        security: 'witness-security',
        governance: 'witness-governance',
        operations: 'witness-operations'
      }
      this.scrollTo(map[action] || 'witness-overview')
    },
    startWatch () {
      if (this.watchTimer) clearInterval(this.watchTimer)
      this.watchTimer = setInterval(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
        this.nowTick = Date.now()
        this.notifyNewAlerts()
      }, 60000)
    },
    notifyNewAlerts () {
      if (!this.preferences.alertsEnabled) return
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
      const ids = this.alerts.map(alert => alert.id)
      const newAlerts = this.alerts.filter(alert => !this.lastNotifiedAlertIds.includes(alert.id))
      this.lastNotifiedAlertIds = ids
      if (!newAlerts.length) return
      const first = newAlerts[0]
      new Notification('Witness console: ' + first.label, {
        body: first.detail,
        tag: 'hive-witness-' + first.id
      })
    },
    async enableNotifications () {
      if (typeof Notification === 'undefined') {
        this.$q.notify({ type: 'warning', message: 'Browser notifications are not available here.' })
        return
      }
      let permission
      try {
        permission = await Notification.requestPermission()
      } catch {
        permission = 'denied'
      }
      if (permission === 'granted') {
        this.savePreference('alertsEnabled', true)
        this.lastNotifiedAlertIds = this.alerts.map(alert => alert.id)
        this.$q.notify({ type: 'positive', message: 'Witness alerts enabled for this browser.' })
      } else {
        this.savePreference('alertsEnabled', false)
        this.$q.notify({ type: 'warning', message: 'Browser notification permission was not granted.' })
      }
    },
    testNotification () {
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
        this.enableNotifications()
        return
      }
      new Notification('Witness console test', {
        body: 'Alerts will appear here while this browser tab is open.',
        tag: 'hive-witness-test'
      })
    },
    async submit () {
      this.attempted = true
      if (!this.validation.valid) {
        const first = Object.values(this.validation.errors)[0]
        this.$q.notify({ type: 'negative', message: first || 'Check the witness properties.' })
        return
      }
      if (!this.witness) {
        this.confirmRegister = true
        return
      }
      this.queueUpdate()
    },
    queueUpdate () {
      this.confirmRegister = false
      const payload = buildWitnessUpdate({ owner: this.username, form: this.form })
      this.$hiveStore.addToQueue(witnessUpdateQueueItem(this.username, payload))
      this.initialForm = cloneForm(this.form)
      this.attempted = false
      this.$q.notify({
        type: 'positive',
        message: (this.witness ? 'Witness update' : 'Witness registration') + ' queued. Requires your active key.'
      })
    },
    reset () {
      this.form = cloneForm(this.initialForm)
      this.attempted = false
    },
    disableSigning () {
      this.form.signingKey = DISABLED_SIGNING_KEY
      this.confirmDisable = false
      const payload = buildWitnessUpdate({ owner: this.username, form: this.form })
      this.$hiveStore.addToQueue(witnessUpdateQueueItem(this.username, payload))
      this.initialForm = cloneForm(this.form)
      this.attempted = false
      this.$q.notify({
        type: 'info',
        message: 'Signing disabled and witness update queued. A new valid key is required to sign again.'
      })
    },
    copyCli () {
      copyToClipboard(this.cli)
      this.$q.notify({ type: 'positive', message: 'cli_wallet command copied to clipboard' })
    }
  }
}
</script>
