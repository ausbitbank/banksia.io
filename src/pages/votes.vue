<template>
  <q-page class="dv-page">
    <profile-skin :account="account" :author="username" context="profile">
    <account-header v-if="account" :account="account" />

    <div class="dv-shell">
      <header class="dv-head">
        <div>
          <div class="dv-eyebrow">{{ voteTitle }}</div>
          <h1 class="dv-title">@{{ username }} {{ voteNounPlural }}</h1>
          <p class="dv-intro">{{ voteIntro }}</p>
        </div>
        <div class="dv-actions">
          <q-btn flat dense no-caps icon="refresh" :label="$t('votesPage.refresh')" :loading="loading" @click="load({ force: true })" />
          <q-btn flat dense no-caps icon="person" :label="$t('userLogin.accountHeading')" :to="'/@' + username" />
          <q-btn flat dense no-caps icon="bookmark" :label="$t('votesPage.views')">
            <q-menu>
              <div class="dv-views">
                <button type="button" class="dv-views__item" v-close-popup @click="promptSaveView">
                  <q-icon name="bookmark_add" size="18px" aria-hidden="true" />
                  <span>{{ $t('votesPage.saveCurrentView') }}</span>
                </button>
                <button type="button" class="dv-views__item" v-close-popup @click="copyViewLink">
                  <q-icon name="link" size="18px" aria-hidden="true" />
                  <span>{{ $t('votesPage.copyFilterLink') }}</span>
                </button>
                <div v-for="view in savedViews" :key="'view-' + view.name" class="dv-views__row">
                  <button type="button" class="dv-views__item" v-close-popup @click="loadView(view)">
                    <span>{{ view.name }}</span>
                    <small>{{ view.summary || $t('votesPage.savedFilters') }}</small>
                  </button>
                  <button type="button" class="dv-views__delete" :aria-label="$t('votesPage.deleteViewAria', { name: view.name })" @click.stop="deleteView(view.name)">×</button>
                </div>
                <p v-if="!savedViews.length" class="dv-views__empty">{{ $t('votesPage.noSavedViews') }}</p>
              </div>
            </q-menu>
          </q-btn>
        </div>
      </header>

      <nav class="dv-vote-nav" :aria-label="$t('votesPage.voteHistoryControls')">
        <div class="dv-segment" role="group" :aria-label="$t('votesPage.voteType')">
          <router-link
            :to="'/@' + username + '/upvotes'"
            class="dv-segment__item"
            :class="{ 'dv-segment__item--active': isUp }"
            :aria-current="isUp ? 'page' : undefined"
          >
            <q-icon name="thumb_up_alt" size="18px" aria-hidden="true" />
            <span>{{ $t('votesPage.upvotes') }}</span>
          </router-link>
          <router-link
            :to="'/@' + username + '/downvotes'"
            class="dv-segment__item"
            :class="{ 'dv-segment__item--active': !isUp }"
            :aria-current="!isUp ? 'page' : undefined"
          >
            <q-icon name="thumb_down_alt" size="18px" aria-hidden="true" />
            <span>{{ $t('votesPage.downvotes') }}</span>
          </router-link>
        </div>

        <div class="dv-segment" role="group" :aria-label="$t('votesPage.voteFlow')">
          <button
            type="button"
            class="dv-segment__item"
            :class="{ 'dv-segment__item--active': direction === 'received' }"
            :aria-pressed="direction === 'received'"
            @click="setDirection('received')"
          >
            <q-icon name="call_received" size="18px" aria-hidden="true" />
            <span>{{ $t('votesPage.received') }}</span>
          </button>
          <button
            type="button"
            class="dv-segment__item"
            :class="{ 'dv-segment__item--active': direction === 'given' }"
            :aria-pressed="direction === 'given'"
            @click="setDirection('given')"
          >
            <q-icon name="call_made" size="18px" aria-hidden="true" />
            <span>{{ $t('votesPage.given') }}</span>
          </button>
        </div>

        <div class="dv-segment dv-segment--view" role="group" :aria-label="$t('votesPage.browseAs')">
          <button
            type="button"
            class="dv-segment__item"
            :class="{ 'dv-segment__item--active': viewMode === 'table' }"
            :aria-pressed="viewMode === 'table'"
            @click="viewMode = 'table'"
          >
            <q-icon name="table_rows" size="18px" aria-hidden="true" />
            <span>{{ $t('votesPage.table') }}</span>
          </button>
          <button
            type="button"
            class="dv-segment__item"
            :class="{ 'dv-segment__item--active': viewMode === 'feed' }"
            :aria-pressed="viewMode === 'feed'"
            @click="viewMode = 'feed'"
          >
            <q-icon name="dynamic_feed" size="18px" aria-hidden="true" />
            <span>{{ $t('votesPage.postFeed') }}</span>
          </button>
        </div>
      </nav>

      <p class="dv-viewing">
        {{ $t('votesPage.viewing') }} <strong>{{ voteNounPlural }} {{ directionLabel }}</strong> · {{ voteScopeDescription }}
        <span v-if="viewMode === 'feed'"> · {{ $t('votesPage.postsShownAsFeed') }}</span>
      </p>

      <div v-if="error" class="dv-state dv-state--error" role="alert">
        <q-icon name="error_outline" size="1.4em" aria-hidden="true" />
        <span>{{ error }}</span>
        <q-btn flat dense no-caps color="primary" icon="refresh" :label="$t('votesPage.retry')" @click="load({ force: true })" />
      </div>

      <div role="status" v-else-if="loading && !rows.length" class="dv-skeletons" :aria-label="$t('votesPage.loadingAria', { votes: voteNounPlural })">
        <q-skeleton type="rect" height="86px" />
        <q-skeleton type="rect" height="260px" />
      </div>

      <template v-else>
        <section class="dv-summary" :aria-label="isUp ? $t('votesPage.upvoteSummary') : $t('votesPage.downvoteSummary')">
          <div class="dv-stat">
            <span>{{ isUp ? $t('votesPage.upvotes') : $t('votesPage.downvotes') }} {{ directionLabel }}</span>
            <strong>{{ summary.count }}</strong>
            <small>{{ $t('votesPage.targetCount', { count: summary.distinctTargets }) }}</small>
          </div>
          <div class="dv-stat">
            <span>{{ $t('votesPage.distinctVoters') }}</span>
            <strong>{{ summary.distinctVoters }}</strong>
            <small>{{ $t('votesPage.rawChainActivity') }}</small>
          </div>
          <div class="dv-stat">
            <span>{{ isUp ? $t('votesPage.totalAdded') : $t('votesPage.totalDeducted') }}</span>
            <strong>{{ moneyLabel(impactSummary.totalUsd, { approximate: impactSummary.exactCount < impactSummary.effectiveCount }) }}</strong>
            <small v-if="impactSummary.effectiveCount">
              {{ $t('votesPage.exactOfFinalized', { exact: impactSummary.exactCount, total: impactSummary.effectiveCount, finalized: moneyLabel(impactSummary.finalizedUsd) }) }}
            </small>
            <small v-else>{{ $t('votesPage.estimateUnavailable') }}</small>
          </div>
          <div class="dv-stat">
            <span>{{ isUp ? $t('votesPage.largestUpvote') : $t('votesPage.largestDeduction') }}</span>
            <strong>{{ moneyLabel(impactSummary.largestUsd, { approximate: true }) }}</strong>
            <small>{{ impactSummary.pendingUsd ? $t('votesPage.pendingAmount', { amount: moneyLabel(impactSummary.pendingUsd) }) : $t('votesPage.finalizedPayouts') }}</small>
          </div>
          <div class="dv-stat">
            <span>{{ $t('votesPage.afterPayout') }}</span>
            <strong>{{ impactSummary.afterPayoutCount }}</strong>
            <small>{{ $t('votesPage.signalOnlyVotes') }}</small>
          </div>
          <div class="dv-stat">
            <span>{{ $t('votesPage.sinceLastVisit') }}</span>
            <strong>{{ firstVisit ? '—' : newCount }}</strong>
            <small v-if="firstVisit">{{ $t('votesPage.firstVisitRecorded') }}</small>
            <small v-else>{{ moneyLabel(newUsd, { approximate: true }) }} · {{ lastVisitLabel }}</small>
          </div>
        </section>

        <p v-if="valuationLoading" class="dv-note">{{ $t('votesPage.estimatingValue') }}</p>
        <p v-else-if="allVotes.length && !impactSummary.totalUsd" class="dv-note">
          {{ valuationError || $t('votesPage.valuationUnavailable') }}
        </p>

        <section class="dv-controls" :aria-label="$t('votesPage.filtersAria', { votes: voteNounPlural })">
          <q-select v-model="range" :options="rangeOptions" dense outlined emit-value map-options :label="$t('votesPage.timeRange')" class="dv-control" />
          <q-select v-model="relationshipFilter" :options="relationshipOptions" dense outlined emit-value map-options :label="$t('votesPage.voterRelationship')" class="dv-control" />
          <q-select v-model="minWeight" :options="weightOptions" dense outlined emit-value map-options :label="$t('votesPage.minimumWeight')" class="dv-control" />
          <q-select v-model="impactFilter" :options="impactFilterOptions" dense outlined emit-value map-options :label="$t('votesPage.impact')" class="dv-control" />
          <q-select v-model="groupBy" :options="groupOptions" dense outlined emit-value map-options :label="$t('votesPage.groupBy')" class="dv-control" />
          <q-input v-model="voterFilter" dense outlined clearable :label="$t('votesPage.voter')" class="dv-control" />
          <q-input v-model="targetFilter" dense outlined clearable :label="$t('votesPage.target')" class="dv-control" />
          <q-toggle v-model="showIgnored" :label="$t('votesPage.showIgnoredVoters')" dense class="dv-control" />
          <q-toggle v-model="noteFilter" :label="noteCount ? $t('votesPage.withNotesCount', { count: noteCount }) : $t('votesPage.withNotes')" dense class="dv-control" />
          <q-toggle v-model="watchFilter" :label="watchedCount ? $t('votesPage.watchedOnlyCount', { count: watchedCount }) : $t('votesPage.watchedOnly')" dense class="dv-control" />
          <q-toggle v-model="newOnly" :label="newCount ? $t('votesPage.newOnlyCount', { count: newCount }) : $t('votesPage.newOnly')" dense class="dv-control" />
          <q-btn v-if="!firstVisit && newCount" flat dense no-caps icon="done_all" :label="$t('votesPage.markSeen')" @click="markSeen" />
          <q-btn flat dense no-caps icon="filter_alt_off" :label="$t('votesPage.clearFilters')" @click="clearFilters" />
          <q-btn flat dense no-caps icon="download" :label="$t('votesPage.exportCsv')" @click="exportCsv" />
          <q-btn flat dense no-caps icon="content_copy" :label="$t('votesPage.copyReport')" @click="copyReport" />
          <span class="dv-controls__count">{{ $t('votesPage.loadedCount', { shown: filtered.length, total: allVotes.length }) }}</span>
        </section>
        <div v-if="voterFilter || targetFilter" class="dv-focus">
          <span>
            {{ $t('votesPage.focusedOn') }}
            <strong v-if="voterFilter">@{{ voterFilter }}</strong>
            <strong v-if="targetFilter">{{ targetFilter }}</strong>
          </span>
          <q-btn flat dense no-caps :label="$t('votesPage.clearFocus')" @click="clearFocus" />
        </div>

        <section class="dv-panel" aria-labelledby="dv-financial-title">
          <div class="dv-panel__head">
            <div>
              <div class="dv-eyebrow">{{ isUp ? $t('votesPage.rewardContribution') : $t('votesPage.financialImpact') }}</div>
              <h2 id="dv-financial-title" class="dv-subtitle">{{ isUp ? $t('votesPage.upvotesAdded') : $t('votesPage.downvotesCost') }}</h2>
            </div>
            <q-badge color="blue-grey-8">{{ $t('votesPage.exactCoverage', { percent: exactCoveragePercent }) }}</q-badge>
          </div>
          <div class="dv-metrics">
            <div class="dv-metric">
              <span>{{ $t('votesPage.finalized') }}</span>
              <strong>{{ moneyLabel(filteredImpactSummary.finalizedUsd) }}</strong>
            </div>
            <div class="dv-metric">
              <span>{{ $t('votesPage.stillPending') }}</span>
              <strong>{{ moneyLabel(filteredImpactSummary.pendingUsd) }}</strong>
            </div>
            <div class="dv-metric">
              <span>{{ $t('votesPage.authorShareApprox') }}</span>
              <strong>{{ moneyLabel(filteredImpactSummary.authorUsd) }}</strong>
            </div>
            <div class="dv-metric">
              <span>{{ $t('votesPage.curatorsBeneficiaries') }}</span>
              <strong>{{ moneyLabel(filteredImpactSummary.curatorUsd) }}</strong>
            </div>
            <div class="dv-metric">
              <span>{{ $t('votesPage.exactRows') }}</span>
              <strong>{{ filteredImpactSummary.exactCount }} / {{ filteredImpactSummary.effectiveCount }}</strong>
            </div>
            <div class="dv-metric">
              <span>{{ isUp ? $t('votesPage.afterPayout') : $t('votesPage.signalVotes') }}</span>
              <strong>{{ filteredImpactSummary.afterPayoutCount }}</strong>
            </div>
          </div>
          <div class="dv-panel__actions">
            <q-btn
              outline
              no-caps
              color="primary"
              icon="calculate"
              :label="isUp ? $t('votesPage.calculateExactValue') : $t('votesPage.calculateExactImpact')"
              :loading="impactLoading"
              :disable="!missingTargetCount && !impactError"
              @click="hydrateAllImpact"
            />
            <span v-if="impactProgress.total" class="dv-note">{{ $t('votesPage.targetPostsReadProgress', { done: impactProgress.done, total: impactProgress.total }) }}</span>
            <span v-else-if="hydratedTargetCount" class="dv-note">{{ $t('votesPage.targetPostsRead', { count: hydratedTargetCount }) }}</span>
            <q-btn flat no-caps color="primary" icon="compare_arrows" :label="$t('votesPage.compareWithEarnings')" :loading="rewardsLoading" @click="loadRewardsComparison" />
          </div>
          <p v-if="impactError" class="dv-note">{{ impactError }}</p>
          <div v-if="rewardsComparison" class="dv-rewards">
            <div class="dv-metric">
              <span>{{ $t('votesPage.authorRewardsInPeriod') }}</span>
              <strong>{{ moneyLabel(rewardsComparison.rewardsUsd) }}</strong>
            </div>
            <div class="dv-metric">
              <span>{{ isUp ? $t('votesPage.finalizedUpvoteValue') : $t('votesPage.finalizedDownvoteLoss') }}</span>
              <strong>{{ moneyLabel(rewardsComparison.lossUsd) }}</strong>
            </div>
            <div class="dv-metric">
              <span>{{ isUp ? $t('votesPage.shareOfAuthorRewards') : $t('votesPage.reductionVsCounterfactual') }}</span>
              <strong>{{ rewardsComparison.sharePercent === null ? '—' : rewardsComparison.sharePercent.toFixed(1) + '%' }}</strong>
            </div>
            <p class="dv-note">
              {{ rewards?.truncated ? $t('votesPage.rewardHistorySample', { days: rewards?.days }) : $t('votesPage.rewardHistory', { days: rewards?.days }) }}
              {{ $t('votesPage.rewardHistoryNote') }}
            </p>
          </div>
          <p v-else-if="rewardsError" class="dv-note">{{ rewardsError }}</p>
        </section>

        <section v-if="showCuration" class="dv-panel dv-curation" aria-labelledby="dv-curation-title">
          <div class="dv-panel__head">
            <div>
              <div class="dv-eyebrow">{{ $t('votesPage.curationRewards') }}</div>
              <h2 id="dv-curation-title" class="dv-subtitle">{{ $t('votesPage.whatYourUpvotesEarned') }}</h2>
            </div>
            <div class="dv-panel__actions">
              <span class="dv-note">{{ $t('votesPage.lastDays', { count: curationWindowDays }) }}</span>
              <q-btn flat dense no-caps color="primary" icon="refresh" :label="$t('votesPage.refresh')" :loading="curationLoading" @click="loadCurationRewards({ force: true })" />
            </div>
          </div>

          <div v-if="curationLoading && !curationTracker.hasData" class="dv-skeletons" role="status" :aria-label="$t('votesPage.loadingCurationRewards')">
            <q-skeleton type="rect" height="86px" />
          </div>
          <p v-else-if="curationError" class="dv-note">{{ curationError }}</p>
          <template v-else>
            <div class="dv-metrics">
              <div class="dv-metric">
                <span>{{ $t('votesPage.finalized') }}</span>
                <strong>{{ curationHpLabel(curationTracker.finalized.rewardHp) }}</strong>
                <small>{{ moneyLabel(curationTracker.finalized.rewardUsd) }} · {{ $t('votesPage.postCount', { count: curationTracker.finalized.posts }) }}</small>
              </div>
              <div class="dv-metric">
                <span>{{ $t('votesPage.pendingEstimate') }}</span>
                <strong>≈ {{ curationHpLabel(curationTracker.pending.estimateHp) }}</strong>
                <small>{{ curationPendingLabel }} · ≈ {{ moneyLabel(curationTracker.pending.estimateUsd) }}</small>
              </div>
              <div class="dv-metric">
                <span>{{ $t('votesPage.totalEarned') }}</span>
                <strong>{{ curationHpLabel(curationTracker.totalHp) }}</strong>
                <small>{{ moneyLabel(curationTracker.totalUsd) }}</small>
              </div>
              <div class="dv-metric">
                <span>{{ $t('votesPage.curationApr') }}</span>
                <strong>{{ curationTracker.apr === null ? '—' : '~' + curationTracker.apr.toFixed(1) + '%' }}</strong>
                <small>{{ $t('votesPage.annualisedHpEstimate') }}</small>
              </div>
            </div>

            <p class="dv-note">
              {{ $t('votesPage.curationNote') }}
            </p>

            <div
              v-if="curationTracker.timeline.buckets.length"
              class="dv-chart"
              role="img"
              :aria-label="$t('votesPage.curationChartAria', { count: curationTracker.timeline.buckets.length })"
            >
              <div
                v-for="(bucket, index) in curationTracker.timeline.buckets"
                :key="'curation-' + bucket.date"
                class="dv-chart__bar"
                :title="bucket.date + ': ' + curationHpLabel(bucket.hp) + ', ' + moneyLabel(bucket.usd)"
              >
                <div class="dv-chart__track">
                  <div class="dv-chart__fill" :style="{ height: barHeight(bucket.hp, curationTracker.timeline.maxHp) }" />
                </div>
                <span v-if="showDayLabel(index, curationTracker.timeline.buckets.length)" class="dv-chart__label">{{ shortDay(bucket.date) }}</span>
              </div>
            </div>

            <div class="dv-two-col">
              <div>
                <h3 class="dv-mini-title">{{ $t('votesPage.topRewardedPosts') }}</h3>
                <ul v-if="curationTracker.topPosts.length" class="dv-rank">
                  <li v-for="post in curationTracker.topPosts.slice(0, 6)" :key="post.target">
                    <div class="dv-rank__head">
                      <router-link :to="'/@' + post.author + '/' + post.permlink" class="dv-rank__key dv-link">{{ post.title }}</router-link>
                      <span class="dv-rank__meta">
                        {{ curationHpLabel(post.rewardHp) }}
                        <q-badge v-if="post.pending" color="orange-9" text-color="black">{{ $t('votesPage.estimate') }}</q-badge>
                      </span>
                    </div>
                    <div class="dv-rank__bar"><div :style="{ width: barWidth(curationPostValue(post), curationTopMax) }" /></div>
                  </li>
                </ul>
                <p v-else class="dv-note">{{ $t('votesPage.noRewardedPosts') }}</p>
              </div>
              <div>
                <h3 class="dv-mini-title">{{ $t('votesPage.finalizedPayouts') }}</h3>
                <ul v-if="curationTracker.rewards.length" class="dv-rank dv-curation__list">
                  <li v-for="reward in curationTracker.rewards.slice(0, 6)" :key="reward.trxId + '-' + reward.index">
                    <div class="dv-rank__head">
                      <router-link :to="'/@' + reward.author + '/' + reward.permlink" class="dv-rank__key dv-link">@{{ reward.author }}/{{ reward.permlink }}</router-link>
                      <span class="dv-rank__meta">{{ curationHpLabel(reward.rewardHp) }} · {{ timeLabel(reward.timestamp) }}</span>
                    </div>
                  </li>
                </ul>
                <p v-else class="dv-note">{{ $t('votesPage.noFinalizedCurationRewards') }}</p>
              </div>
            </div>

            <p v-if="curationMeta.truncated || curationMeta.failed" class="dv-note">
              {{ curationMeta.truncated ? $t('votesPage.curationHistorySample') : $t('votesPage.curationHistoryIncomplete') }}
              <template v-if="curationMeta.failed"> {{ curationMeta.failed }}</template>
            </p>
          </template>
        </section>

        <section class="dv-panel" aria-labelledby="dv-timeline-title">
          <div class="dv-panel__head">
            <div>
              <div class="dv-eyebrow">{{ $t('votesPage.timing') }}</div>
              <h2 id="dv-timeline-title" class="dv-subtitle">{{ $t('votesPage.whenVotesArrive', { votes: voteNounPlural }) }}</h2>
            </div>
            <span class="dv-note">{{ $t('votesPage.votesAndValue', { count: timeline.totalCount, amount: moneyLabel(timeline.totalUsd, { approximate: true }) }) }}</span>
          </div>
          <div
            v-if="timeline.buckets.length"
            class="dv-chart"
            role="img"
            :aria-label="$t('votesPage.timelineChartAria', { votes: voteNounPlural, count: timeline.buckets.length })"
          >
            <div
              v-for="(bucket, index) in timeline.buckets"
              :key="bucket.date"
              class="dv-chart__bar"
              :title="$t('votesPage.bucketTip', { date: bucket.date, count: bucket.count, amount: moneyLabel(bucket.usd, { approximate: true }) })"
            >
              <div class="dv-chart__track">
                <div class="dv-chart__fill" :style="{ height: barHeight(bucket.count, timeline.maxCount) }" />
              </div>
              <span v-if="showDayLabel(index, timeline.buckets.length)" class="dv-chart__label">{{ shortDay(bucket.date) }}</span>
            </div>
          </div>
          <p v-else class="dv-note">{{ $t('votesPage.noVotesInRange', { votes: voteNounPlural }) }}</p>
          <div v-if="timeline.cumulative.length > 1" class="dv-spark">
            <span class="dv-note">{{ $t('votesPage.cumulativeDeducted') }}</span>
            <sparkline :data="timeline.cumulative" :width="680" :height="54" stroke="var(--c-primary)" fill="none" />
          </div>
          <div class="dv-two-col">
            <div>
              <h3 class="dv-mini-title">{{ $t('votesPage.postAgeAtVote') }}</h3>
              <ul class="dv-rank">
                <li v-for="bucket in ageBuckets" :key="bucket.key">
                  <div class="dv-rank__head">
                    <span class="dv-rank__key">{{ bucket.label }}</span>
                    <span class="dv-rank__meta">{{ $t('votesPage.votesAndValue', { count: bucket.count, amount: moneyLabel(bucket.usd, { approximate: true }) }) }}</span>
                  </div>
                  <div class="dv-rank__bar"><div :style="{ width: barWidth(bucket.count, maxAgeCount) }" /></div>
                </li>
              </ul>
            </div>
            <div>
              <h3 class="dv-mini-title">{{ $t('votesPage.utcHour') }}</h3>
              <div class="dv-hour-chart" role="img" :aria-label="$t('votesPage.hourChartAria', { votes: voteNounPlural })">
                <div
                  v-for="(bucket, index) in hourBucketsList"
                  :key="bucket.hour"
                  class="dv-chart__bar"
                  :title="$t('votesPage.hourBucketTip', { label: bucket.label, count: bucket.count })"
                >
                  <div class="dv-chart__track">
                    <div class="dv-chart__fill" :style="{ height: barHeight(bucket.count, maxHourCount) }" />
                  </div>
                  <span v-if="index % 6 === 0" class="dv-chart__label">{{ bucket.hour }}</span>
                </div>
              </div>
            </div>
          </div>
          <div v-if="voterWeek.voters.length" class="dv-heat-wrap">
            <h3 class="dv-mini-title">{{ $t('votesPage.voterActivityByWeek') }}</h3>
            <table class="dv-heat">
              <caption class="sr-only">{{ $t('votesPage.voterWeekCaption', { votes: voteNounPlural }) }}</caption>
              <thead>
                <tr>
                  <th scope="col">{{ $t('votesPage.voter') }}</th>
                  <th v-for="week in voterWeek.weeks" :key="'hw-' + week.key" scope="col">{{ week.label }}</th>
                  <th scope="col">{{ $t('votesPage.total') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="entry in voterWeek.voters" :key="'hr-' + entry.voter">
                  <th scope="row"><button type="button" class="dv-link" @click="focusVoter(entry.voter)">@{{ entry.voter }}</button></th>
                  <td
                    v-for="(cell, index) in entry.cells"
                    :key="'hc-' + entry.voter + index"
                    class="dv-heat__cell"
                    :style="heatStyle(cell)"
                    :title="$t('votesPage.heatCellTip', { week: voterWeek.weeks[index].key, count: cell.count, amount: moneyLabel(cell.usd, { approximate: true }) })"
                  >
                    {{ cell.count || '' }}
                  </td>
                  <td class="dv-heat__total">{{ moneyLabel(entry.totalUsd, { approximate: true }) }}</td>
                </tr>
              </tbody>
            </table>
            <p class="dv-note">{{ $t('votesPage.voterWeekNote', { voters: voterWeek.voters.length, weeks: voterWeek.weekCount }) }}</p>
          </div>
        </section>

        <section v-if="coordination" class="dv-evidence" aria-labelledby="dv-evidence-title">
          <div class="dv-evidence__head">
            <div>
              <div class="dv-evidence__eyebrow">{{ $t('votesPage.possiblePattern') }}</div>
              <h3 id="dv-evidence-title" class="dv-evidence__title">{{ coordination.label }}</h3>
            </div>
            <q-badge color="orange-9">{{ $t('votesPage.notAVerdict') }}</q-badge>
          </div>
          <p class="dv-evidence__text">
            {{ $t('votesPage.coordinationEvidence', { voters: coordination.voterCount, targets: coordination.targetCount, hours: coordination.windowHours, overlap: Math.round(coordination.overlap * 100) }) }}
          </p>
          <div class="dv-evidence__lists">
            <div>
              <span class="dv-evidence__label">{{ $t('votesPage.voters') }}</span>
              <router-link v-for="voter in coordination.voters" :key="'ev-voter-' + voter" :to="'/@' + voter" class="dv-chip">@{{ voter }}</router-link>
            </div>
            <div>
              <span class="dv-evidence__label">{{ $t('votesPage.targets') }}</span>
              <router-link v-for="target in coordination.targets.slice(0, 6)" :key="'ev-target-' + target" :to="targetLink(target)" class="dv-chip">{{ target }}</router-link>
            </div>
          </div>
        </section>

        <section class="dv-panel" aria-labelledby="dv-patterns-title">
          <div class="dv-panel__head">
            <div>
              <div class="dv-eyebrow">{{ isUp ? $t('votesPage.supportPatterns') : $t('votesPage.patterns') }}</div>
              <h2 id="dv-patterns-title" class="dv-subtitle">{{ isUp ? $t('votesPage.supportWorthLook') : $t('votesPage.signalsWorthLook') }}</h2>
            </div>
            <q-badge :color="isUp ? 'green-9' : 'orange-9'">{{ isUp ? $t('votesPage.aggregateActivity') : $t('votesPage.evidenceNotVerdict') }}</q-badge>
          </div>
          <div class="dv-pattern-grid">
            <article v-if="repeatVoters.length" class="dv-pattern">
              <h3 class="dv-mini-title">{{ isUp ? $t('votesPage.repeatSupporters') : $t('votesPage.repeatTargeting') }}</h3>
              <button v-for="entry in repeatVoters.slice(0, 3)" :key="'repeat-' + entry.key" type="button" class="dv-pattern__row" @click="focusVoter(entry.key)">
                <span>@{{ entry.key }}</span>
                <span>{{ $t('votesPage.votesShareOfLoaded', { count: entry.count, percent: Math.round(entry.share * 100) }) }}</span>
                <strong>{{ moneyLabel(entry.totalUsd, { approximate: entry.exactCount < entry.effectiveCount }) }}</strong>
              </button>
            </article>
            <article v-if="bursts.targetBursts.length || bursts.voterBursts.length" class="dv-pattern">
              <h3 class="dv-mini-title">{{ isUp ? $t('votesPage.votingBursts') : $t('votesPage.bursts') }}</h3>
              <button v-for="entry in bursts.targetBursts.slice(0, 2)" :key="'tb-' + entry.target + entry.start" type="button" class="dv-pattern__row" @click="focusTarget(entry.target)">
                <span>{{ entry.target }}</span>
                <span>{{ $t('votesPage.votersInMinutes', { count: entry.count, minutes: Math.max(1, Math.round((entry.end - entry.start) / 60000)) }) }}</span>
                <strong>{{ moneyLabel(entry.usd, { approximate: true }) }}</strong>
              </button>
              <button v-for="entry in bursts.voterBursts.slice(0, 2)" :key="'vb-' + entry.voter + entry.start" type="button" class="dv-pattern__row" @click="focusVoter(entry.voter)">
                <span>@{{ entry.voter }}</span>
                <span>{{ $t('votesPage.votesInMinutes', { count: entry.count, minutes: Math.max(1, Math.round((entry.end - entry.start) / 60000)) }) }}</span>
                <strong>{{ moneyLabel(entry.usd, { approximate: true }) }}</strong>
              </button>
            </article>
            <article v-if="voteChangeRows.length" class="dv-pattern">
              <h3 class="dv-mini-title">{{ $t('votesPage.voteChanges') }}</h3>
              <button v-for="entry in voteChangeRows.slice(0, 3)" :key="'vc-' + entry.voter + entry.target" type="button" class="dv-pattern__row" @click="focusTarget(entry.target)">
                <span>@{{ entry.voter }} → {{ entry.target }}</span>
                <span>{{ $t('votesPage.voteChangesMeta', { count: entry.count, first: (entry.firstWeight / 100).toFixed(1), last: (entry.lastWeight / 100).toFixed(1) }) }}</span>
              </button>
            </article>
            <article v-if="escalationRows.length" class="dv-pattern">
              <h3 class="dv-mini-title">{{ $t('votesPage.weightEscalation') }}</h3>
              <button v-for="entry in escalationRows.slice(0, 3)" :key="'we-' + entry.voter" type="button" class="dv-pattern__row" @click="focusVoter(entry.voter)">
                <span>@{{ entry.voter }}</span>
                <span>{{ $t('votesPage.weightEscalationMeta', { first: (entry.firstWeight / 100).toFixed(1), last: (entry.lastWeight / 100).toFixed(1), count: entry.count }) }}</span>
              </button>
            </article>
            <article v-if="newVoterRows.length" class="dv-pattern">
              <h3 class="dv-mini-title">{{ $t('votesPage.newAccounts') }}</h3>
              <button v-for="entry in newVoterRows.slice(0, 3)" :key="'na-' + entry.voter" type="button" class="dv-pattern__row" @click="focusVoter(entry.voter)">
                <span>@{{ entry.voter }}</span>
                <span>{{ $t('votesPage.accountAgeAtVote', { days: entry.ageDays.toFixed(1), noun: voteNoun }) }}</span>
                <strong>{{ moneyLabel(entry.usd, { approximate: true }) }}</strong>
              </button>
            </article>
            <article v-if="payoutSignalRows.count" class="dv-pattern">
              <h3 class="dv-mini-title">{{ $t('votesPage.afterPayoutSignals') }}</h3>
              <button type="button" class="dv-pattern__row" @click="impactFilter = 'after-payout'">
                <span>{{ $t('votesPage.afterPayoutSignalsMeta', { votes: payoutSignalRows.count, voters: payoutSignalRows.voterCount }) }}</span>
                <span>{{ $t('votesPage.noPayoutImpactShowOnly') }}</span>
              </button>
            </article>
          </div>
          <p v-if="noPatterns" class="dv-note">{{ isUp ? $t('votesPage.noRepeatPatterns') : $t('votesPage.noRepeatSignals') }}</p>
        </section>

        <section class="dv-two-col">
          <div class="dv-panel">
            <h2 class="dv-subtitle">{{ $t('votesPage.topVoters') }}</h2>
            <ol v-if="topVoters.length" class="dv-rank">
              <li v-for="entry in topVoters" :key="'tv-' + entry.key">
                <div class="dv-rank__head">
                  <button type="button" class="dv-link" @click="focusVoter(entry.key)">@{{ entry.key }}</button>
                  <q-btn
                    flat
                    dense
                    round
                    size="sm"
                    :icon="isWatched(entry.key) ? 'star' : 'star_border'"
                    :aria-label="isWatched(entry.key) ? $t('votesPage.unwatchAria', { account: entry.key }) : $t('votesPage.watchAria', { account: entry.key })"
                    @click.stop="toggleWatch(entry.key)"
                  />
                  <span class="dv-rank__meta">{{ $t('votesPage.votesExactMeta', { count: entry.count, exact: entry.exactCount, effective: entry.effectiveCount }) }}</span>
                </div>
                <div class="dv-rank__bar"><div :style="{ width: barWidth(entry.totalUsd, topVoters[0]?.totalUsd) }" /></div>
                <strong>{{ moneyLabel(entry.totalUsd, { approximate: entry.exactCount < entry.effectiveCount }) }}</strong>
              </li>
            </ol>
            <p v-else class="dv-note">{{ $t('votesPage.noEffectiveVotes', { votes: voteNounPlural }) }}</p>
          </div>
          <div class="dv-panel">
            <h2 class="dv-subtitle">{{ $t('votesPage.topTargets') }}</h2>
            <ol v-if="topTargets.length" class="dv-rank">
              <li v-for="entry in topTargets" :key="'tt-' + entry.key">
                <div class="dv-rank__head">
                  <button type="button" class="dv-link" @click="focusTarget(entry.key)">{{ entry.key }}</button>
                  <span class="dv-rank__meta">{{ $t('votesPage.votesAndVoters', { count: entry.count, voters: entry.voters }) }}</span>
                </div>
                <div class="dv-rank__bar"><div :style="{ width: barWidth(entry.totalUsd, topTargets[0]?.totalUsd) }" /></div>
                <strong>{{ moneyLabel(entry.totalUsd, { approximate: entry.exactCount < entry.effectiveCount }) }}</strong>
              </li>
            </ol>
            <p v-else class="dv-note">{{ $t('votesPage.noEffectiveTargets') }}</p>
          </div>
        </section>

        <details v-if="!isUp" class="dv-help">
          <summary>{{ $t('votesPage.howPatternHintsWork') }}</summary>
          <p>{{ $t('votesPage.patternHintsHelp') }}</p>
        </details>

        <details class="dv-help">
          <summary>{{ $t('votesPage.howDollarValueCalculated') }}</summary>
          <p>{{ $t('votesPage.dollarValueHelp', { noun: voteNoun, mana: isUp ? $t('votesPage.votingMana') : $t('votesPage.downvoteMana') }) }}</p>
        </details>

        <details class="dv-help">
          <summary>{{ $t('votesPage.howContextAndNotesWork') }}</summary>
          <p>{{ $t('votesPage.contextAndNotesHelp') }}</p>
        </details>

        <div v-if="viewMode === 'table' && groupBy !== 'none' && grouped.length" class="dv-groups">
          <article v-for="group in grouped" :key="group.key" class="dv-group">
            <div>
              <router-link v-if="groupBy === 'voter'" :to="'/@' + group.key" class="dv-group__key">@{{ group.key }}</router-link>
              <router-link v-else-if="groupBy === 'target'" :to="targetLink(group.key)" class="dv-group__key">{{ group.key }}</router-link>
              <span v-else class="dv-group__key">{{ group.key }}</span>
              <div class="dv-group__meta">
                {{ $t('votesPage.votesAndVoters', { count: group.count, voters: group.voters }) }}<span v-if="groupValueLabel(group)"> · {{ groupValueLabel(group) }}</span>
              </div>
            </div>
            <div class="dv-group__actions">
              <q-btn v-if="groupBy === 'voter'" flat dense no-caps :label="isIgnored(group.key) ? $t('votesPage.unignoreVoter') : $t('votesPage.ignoreVoter')" @click="toggleIgnored(group.key)" />
            </div>
          </article>
        </div>

        <div v-else-if="!filtered.length" class="dv-state">
          <q-icon name="shield" size="1.6em" aria-hidden="true" />
          <span v-if="impactLoading && impactNeedsAllTargets">{{ isUp ? $t('votesPage.calculatingExactValue', { votes: voteNounPlural }) : $t('votesPage.calculatingExactImpact', { votes: voteNounPlural }) }}</span>
          <span v-else>{{ allVotes.length ? $t('votesPage.noVotesMatch', { votes: voteNounPlural }) : $t('votesPage.noDirectionVotesInHistory', { direction: directionLabel, votes: voteNounPlural }) }}</span>
        </div>

        <div v-else-if="viewMode === 'feed'" class="dv-feed">
          <p class="dv-note">
            {{ $t('votesPage.feedPostsLoaded', { count: feedEntries.length }) }}
            <span v-if="feedMissingCount">{{ $t('votesPage.feedTargetsLoading', { count: feedMissingCount }) }}</span>
            {{ $t('votesPage.feedOrderedByRecentVote') }}
          </p>
          <div class="dv-feed__grid">
            <article v-for="entry in feedEntries" :key="'feed-' + entry.key" class="dv-feed__item">
              <div class="dv-feed__meta">
                <span>
                  <router-link :to="'/@' + entry.row.voter">@{{ entry.row.voter }}</router-link>
                  {{ isUp ? $t('votesPage.upvoted') : $t('votesPage.downvoted') }}
                  {{ weightLabel(entry.row.weight) }}
                </span>
                <time :datetime="entry.row.timestamp">{{ timeLabel(entry.row.timestamp) }}</time>
                <span :class="impactClass(entry.row)" :title="impactTitle(entry.row)">{{ impactLabel(entry.row) }}</span>
              </div>
              <post-preview :post="entry.post" style-type="cards" />
            </article>
          </div>
          <div v-if="!feedEntries.length && impactLoading" class="dv-state">
            <q-spinner-dots size="24px" />
            <span>{{ $t('votesPage.readingTargetPosts') }}</span>
          </div>
        </div>

        <div v-else class="dv-table-wrap">
          <table class="dv-table">
            <caption class="sr-only">{{ isUp ? $t('votesPage.upvotesTableCaption') : $t('votesPage.downvotesTableCaption') }}</caption>
            <thead>
              <tr>
                <th scope="col">{{ $t('votesPage.time') }}</th>
                <th scope="col">{{ $t('votesPage.voter') }}</th>
                <th scope="col">{{ $t('votesPage.relationship') }}</th>
                <th scope="col" class="dv-num">{{ $t('votesPage.weight') }}</th>
                <th scope="col" class="dv-num">{{ isUp ? $t('votesPage.value') : $t('votesPage.impact') }}</th>
                <th scope="col">{{ $t('votesPage.target') }}</th>
                <th scope="col"><span class="sr-only">{{ $t('votesPage.actions') }}</span></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in pagedRows" :key="rowKey(row)">
                <td><time :datetime="row.timestamp">{{ timeLabel(row.timestamp) }}</time></td>
                <td>
                  <router-link :to="'/@' + row.voter">@{{ row.voter }}</router-link>
                  <q-icon v-if="isWatched(row.voter)" name="star" size="11px" class="dv-watched" aria-hidden="true" />
                  <span v-if="isWatched(row.voter)" class="sr-only">{{ $t('votesPage.watchedVoter') }}</span>
                  <span v-if="noteForRow(row)" class="dv-note-dot" :title="$t('votesPage.privateNoteTitle')" aria-hidden="true">●</span>
                </td>
                <td><q-badge :color="relationshipColor(row.voter)">{{ relationshipLabel(row.voter) }}</q-badge></td>
                <td class="dv-num">{{ weightLabel(row.weight) }}</td>
                <td class="dv-num">
                  <span :class="impactClass(row)" :title="impactTitle(row)">{{ impactLabel(row) }}</span>
                  <small v-if="row.effective" class="dv-source">{{ row.impactConfidence === 'exact' ? $t('votesPage.exact') : $t('votesPage.est') }}</small>
                </td>
                <td>
                  <router-link :to="targetLink(row.target)">{{ row.target }}</router-link>
                  <div class="dv-row-meta">
                    <span>{{ $t('votesPage.afterPosting', { age: postAgeLabel(row) }) }}</span>
                    <q-badge :color="payoutColor(row)">{{ payoutLabel(row) }}</q-badge>
                  </div>
                </td>
                <td class="dv-row-action">
                  <button type="button" class="dv-link" @click="openContext(row)">{{ $t('votesPage.context') }}</button>
                  <button type="button" class="dv-link" @click="toggleIgnored(row.voter)">
                    {{ isIgnored(row.voter) ? $t('votesPage.unignore') : $t('votesPage.ignoreVoter') }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-if="viewMode === 'table' && groupBy === 'none' && filtered.length > visibleCount" class="dv-more">
          <q-btn flat no-caps color="primary" icon="expand_more" :label="$t('votesPage.showMoreRows')" @click="showMoreRows" />
          <span>{{ $t('votesPage.showingRows', { shown: visibleRowCount, total: filtered.length }) }}</span>
        </div>
        <div v-if="hasMore || loadingOlder" class="dv-more">
          <template v-if="!loadAll">
            <q-btn outline no-caps color="primary" icon="expand_more" :label="$t('votesPage.loadOlder')" :loading="loadingOlder" :disable="loading" @click="loadMore()" />
            <q-btn flat no-caps color="primary" :label="$t('votesPage.loadAllOlder')" :disable="loading || loadingOlder" @click="loadMore({ all: true })" />
          </template>
          <q-btn v-else flat no-caps color="negative" icon="stop" :label="stopLoading ? $t('votesPage.stopping') : $t('votesPage.stop')" :disable="stopLoading" @click="stopLoading = true" />
          <span v-if="loadingOlder && loadAll">{{ $t('votesPage.scannedOperationsLoading', { scanned: scannedLabel, count: allVotes.length, votes: voteNounPlural }) }}</span>
          <span v-else-if="loadingOlder">{{ $t('votesPage.loadingOlderOperations') }}</span>
          <span v-else>{{ $t('votesPage.scannedOperations', { scanned: scannedLabel, count: allVotes.length, votes: voteNounPlural }) }}</span>
        </div>
        <p v-else-if="scanned" class="dv-more__end">{{ $t('votesPage.endOfHistory', { scanned: scannedLabel }) }}</p>
        <p v-if="olderError" class="dv-more__error" role="alert">
          <span>{{ olderError }}</span>
          <q-btn v-if="hasMore" flat dense no-caps color="primary" icon="refresh" :label="$t('votesPage.retry')" @click="loadMore()" />
        </p>

        <section v-if="ignoredVoters.length" class="dv-ignored" aria-labelledby="dv-ignored-title">
          <h3 id="dv-ignored-title" class="dv-subtitle">{{ $t('votesPage.ignoredVoters') }}</h3>
          <p>{{ $t('votesPage.ignoredVotersNote') }}</p>
          <button v-for="voter in ignoredVoters" :key="'ignored-' + voter" type="button" class="dv-chip" @click="toggleIgnored(voter)">
            @{{ voter }} ×
          </button>
        </section>
      </template>
    </div>

    <q-dialog v-model="contextOpen" position="right" full-height @hide="closeContext">
      <q-card class="dv-context">
        <q-card-section v-if="contextRow" class="dv-context__head">
          <div>
            <div class="dv-eyebrow">{{ $t('votesPage.voteContext') }}</div>
            <h2 class="dv-context__title">@{{ contextRow.voter }} → {{ contextRow.target }}</h2>
            <p class="dv-note">{{ weightLabel(contextRow.weight) }} · {{ timeLabel(contextRow.timestamp) }} · {{ impactLabel(contextRow) }}</p>
          </div>
          <q-btn flat round icon="close" :aria-label="$t('votesPage.closeVoteContext')" v-close-popup />
        </q-card-section>
        <q-card-section v-if="contextRow" class="dv-context__body">
          <div v-if="contextLoading" class="dv-state">
            <q-spinner-dots size="24px" />
            <span>{{ $t('votesPage.readingComments') }}</span>
          </div>
          <template v-else>
            <p v-if="contextError" class="dv-note dv-note--error">{{ contextError }}</p>
            <div class="dv-context__actions">
              <q-btn outline no-caps color="primary" icon="travel_explore" :label="$t('votesPage.checkVoterRecentVotes', { votes: voteNounPlural })" :loading="voterHistoryLoading" @click="loadVoterHistory" />
              <q-btn flat no-caps :icon="isWatched(contextRow.voter) ? 'star' : 'star_border'" :label="isWatched(contextRow.voter) ? $t('votesPage.watching') : $t('votesPage.watchVoter')" @click="toggleWatch(contextRow.voter)" />
              <q-btn flat no-caps :to="voterLink(contextRow.voter)" :label="$t('votesPage.voterProfile')" />
              <q-btn flat no-caps :to="postLink(contextRow)" :label="$t('votesPage.openPost')" />
            </div>
            <div v-if="voterHistory" class="dv-note">
              {{ $t('votesPage.voterHistorySummary', { total: voterHistory.total, votes: voteNounPlural, scanned: voterHistory.scanned, percent: Math.round(voterHistory.share * 100), username }) }}
              <span v-if="voterHistory.hasMore">{{ $t('votesPage.sampleOnly') }}</span>
              <ul v-if="voterHistory.targets.length" class="dv-context__targets">
                <li v-for="entry in voterHistory.targets" :key="'vt-' + entry.target">{{ entry.target }} × {{ entry.count }}</li>
              </ul>
            </div>
            <p v-if="voterHistoryError" class="dv-note dv-note--error">{{ voterHistoryError }}</p>
            <section v-if="contextData?.voterComments.length" aria-labelledby="dv-context-voter">
              <h3 id="dv-context-voter" class="dv-mini-title">{{ $t('votesPage.voterCommentsOnPost') }}</h3>
              <article v-for="comment in contextData.voterComments" :key="comment.link" class="dv-comment">
                <div class="dv-comment__meta">
                  <span class="dv-relative" :class="comment.relativeToVote === 'before' ? 'dv-relative--before' : 'dv-relative--after'">{{ relativeLabel(comment) }}</span>
                  <time>{{ timeLabel(comment.created) }}</time>
                  <router-link :to="comment.link">{{ $t('votesPage.openComment') }}</router-link>
                </div>
                <p>{{ comment.excerpt }}</p>
                <div v-if="comment.keywords.length" class="dv-keywords">
                  <span v-for="word in comment.keywords" :key="'kw-' + comment.link + word">{{ word }}</span>
                </div>
              </article>
            </section>
            <p v-else class="dv-note">{{ $t('votesPage.noVoterComment', { voter: contextRow.voter }) }}</p>
            <section v-if="contextData?.authorReplies.length" aria-labelledby="dv-context-replies">
              <h3 id="dv-context-replies" class="dv-mini-title">{{ $t('votesPage.authorReplies') }}</h3>
              <article v-for="comment in contextData.authorReplies" :key="comment.link" class="dv-comment">
                <div class="dv-comment__meta">
                  <span class="dv-relative" :class="comment.relativeToVote === 'before' ? 'dv-relative--before' : 'dv-relative--after'">{{ relativeLabel(comment) }}</span>
                  <time>{{ timeLabel(comment.created) }}</time>
                  <router-link :to="comment.link">{{ $t('votesPage.openComment') }}</router-link>
                </div>
                <p>{{ comment.excerpt }}</p>
              </article>
            </section>
            <section v-if="contextData?.otherComments.length" aria-labelledby="dv-context-other">
              <h3 id="dv-context-other" class="dv-mini-title">{{ $t('votesPage.otherComments') }}</h3>
              <article v-for="comment in contextData.otherComments" :key="comment.link" class="dv-comment">
                <div class="dv-comment__meta">
                  <span class="dv-relative" :class="comment.relativeToVote === 'before' ? 'dv-relative--before' : 'dv-relative--after'">{{ relativeLabel(comment) }}</span>
                  <time>{{ timeLabel(comment.created) }}</time>
                  <router-link :to="comment.parentLink">{{ $t('votesPage.openPost') }}</router-link>
                </div>
                <p>{{ comment.excerpt }}</p>
                <div v-if="comment.keywords.length" class="dv-keywords">
                  <span v-for="word in comment.keywords" :key="'okw-' + comment.link + word">{{ word }}</span>
                </div>
              </article>
            </section>
            <h3 class="dv-mini-title">{{ $t('votesPage.yourNote') }}</h3>
            <q-input v-model="noteDraft.note" type="textarea" outlined dense autogrow maxlength="4000" :label="$t('votesPage.privateNoteLabel')" />
            <div class="dv-tag-row">
              <q-btn
                v-for="tag in noteTags"
                :key="'tag-' + tag"
                size="sm"
                no-caps
                :outline="!isTagSelected(tag)"
                color="primary"
                :label="tag"
                :aria-pressed="isTagSelected(tag)"
                @click="toggleTag(tag)"
              />
            </div>
            <div class="dv-context__actions">
              <q-btn unelevated no-caps color="primary" :label="$t('votesPage.saveNote')" @click="saveContextNote" />
              <q-btn flat no-caps :label="$t('common.remove')" :disable="!noteForRow(contextRow)" @click="removeContextNote" />
            </div>
            <p class="dv-note">{{ $t('votesPage.noteFooter', { noun: voteNoun }) }}</p>
          </template>
        </q-card-section>
      </q-card>
    </q-dialog>
    </profile-skin>
  </q-page>
</template>

<style scoped>
.dv-page { min-width: 0; }
.dv-shell { width: 100%; max-width: 1120px; margin: 0 auto; padding: var(--space-4) var(--space-4) var(--space-6); }
.dv-head { display: flex; justify-content: space-between; align-items: flex-start; gap: var(--space-3); flex-wrap: wrap; }
.dv-eyebrow { color: var(--c-primary); font-size: var(--fs-2xs); font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
.dv-title { margin: 0.2rem 0 0.35rem; font-size: clamp(1.4rem, 3vw, 1.9rem); overflow-wrap: anywhere; }
.dv-intro { max-width: 760px; margin: 0; color: var(--c-text-muted); line-height: 1.55; }
.dv-actions { display: flex; gap: var(--space-2); flex-wrap: wrap; }
.dv-vote-nav { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; margin-top: var(--space-3); }
.dv-segment { display: inline-flex; align-items: center; gap: 2px; padding: 2px; border: 1px solid var(--c-border); border-radius: var(--radius-pill); background: var(--c-surface-2); }
.dv-segment__item { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.38rem 0.7rem; border: 0; border-radius: var(--radius-pill); background: transparent; color: var(--c-text-muted); font: inherit; font-size: var(--fs-xs); line-height: 1.2; text-decoration: none; white-space: nowrap; cursor: pointer; }
.dv-segment__item:hover, .dv-segment__item:focus-visible { color: var(--c-text); background: color-mix(in srgb, var(--c-text) 8%, transparent); }
.dv-segment__item--active, .dv-segment__item--active:hover, .dv-segment__item--active:focus-visible { background: var(--c-primary); color: var(--c-on-primary); font-weight: 600; }
.dv-segment--view { margin-left: auto; }
.dv-viewing { margin: var(--space-2) 0 0; color: var(--c-text-muted); font-size: var(--fs-xs); line-height: 1.5; }
.dv-viewing strong { color: var(--c-text); }
@media (max-width: 599px) {
  .dv-vote-nav { gap: var(--space-1); }
  .dv-segment { width: 100%; }
  .dv-segment__item { flex: 1; justify-content: center; }
  .dv-segment--view { margin-left: 0; }
}
.dv-views { min-width: 260px; padding: var(--space-1) 0; }
.dv-views__row { display: flex; align-items: stretch; gap: 0.15rem; }
.dv-views__item { flex: 1; display: flex; align-items: center; gap: 0.45rem; width: 100%; padding: 0.5rem 0.75rem; border: 0; background: none; color: var(--c-text); font: inherit; text-align: left; cursor: pointer; }
.dv-views__item:hover, .dv-views__item:focus-visible { background: color-mix(in srgb, var(--c-text) 7%, transparent); }
.dv-views__item span { display: block; }
.dv-views__item small { display: block; color: var(--c-text); font-size: var(--fs-2xs); }
.dv-views__delete { border: 0; background: none; color: var(--c-negative); font-size: var(--fs-base); padding: 0 0.6rem; cursor: pointer; }
.dv-views__empty { margin: 0; padding: 0.5rem 0.75rem; color: var(--c-text); font-size: var(--fs-xs); }
.dv-state { display: flex; align-items: center; gap: var(--space-2); padding: var(--space-4); color: var(--c-text-muted); }
.dv-state--error { color: var(--c-negative); }
.dv-skeletons { display: grid; gap: var(--space-2); margin-top: var(--space-4); }
.dv-summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: var(--space-2); margin-top: var(--space-4); }
.dv-stat { display: flex; flex-direction: column; gap: 0.1rem; padding: var(--space-3); border: 1px solid var(--c-border); border-radius: var(--radius-card); background: var(--c-surface-2); color: var(--c-text-muted); font-size: var(--fs-2xs); }
.dv-stat strong { color: var(--c-text); font-size: var(--fs-lg); }
.dv-note { margin: var(--space-2) 0 0; color: var(--c-text-muted); font-size: var(--fs-xs); line-height: 1.5; }
.dv-note--error { color: var(--c-negative); }
.dv-panel { margin-top: var(--space-4); padding: var(--space-3); border: 1px solid var(--c-border); border-radius: var(--radius-card); background: var(--c-surface-2); }
.dv-panel__head { display: flex; justify-content: space-between; align-items: flex-start; gap: var(--space-2); flex-wrap: wrap; }
.dv-panel__actions { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; margin-top: var(--space-2); }
.dv-metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: var(--space-2); margin-top: var(--space-2); }
.dv-metric { display: flex; flex-direction: column; gap: 0.1rem; padding: var(--space-2); border: 1px solid var(--c-border); border-radius: var(--radius-card); background: color-mix(in srgb, var(--c-text) 3%, transparent); color: var(--c-text-muted); font-size: var(--fs-2xs); }
.dv-metric strong { color: var(--c-text); font-size: var(--fs-base); }
.dv-curation .dv-metric small { color: var(--c-text-muted); font-size: var(--fs-2xs); }
.dv-curation__list .dv-rank__head { align-items: center; }
.dv-rewards { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: var(--space-2); margin-top: var(--space-2); padding-top: var(--space-2); border-top: 1px solid var(--c-border); }
.dv-rewards .dv-note { grid-column: 1 / -1; margin-top: 0; }
.dv-chart { display: flex; align-items: flex-end; gap: 2px; min-height: 124px; margin-top: var(--space-2); overflow-x: auto; }
.dv-chart__bar { flex: 1 1 0; min-width: 4px; display: flex; flex-direction: column; align-items: center; gap: 2px; }
.dv-chart__track { width: 100%; height: 100px; display: flex; align-items: flex-end; border-radius: 3px; background: color-mix(in srgb, var(--c-text) 6%, transparent); overflow: hidden; }
.dv-chart__fill { width: 100%; border-radius: 3px 3px 0 0; background: var(--c-primary); }
.dv-chart__label { color: var(--c-text-muted); font-size: var(--fs-2xs); white-space: nowrap; }
.dv-hour-chart { display: flex; align-items: flex-end; gap: 2px; min-height: 96px; margin-top: var(--space-2); }
.dv-hour-chart .dv-chart__track { height: 72px; }
.dv-spark { display: flex; align-items: center; gap: var(--space-2); margin-top: var(--space-2); min-width: 0; }
.dv-spark svg { flex: 1; min-width: 0; }
.dv-two-col { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: var(--space-2); margin-top: var(--space-2); }
.dv-two-col .dv-panel { margin-top: 0; }
.dv-mini-title { margin: 0 0 var(--space-2); color: var(--c-text); font-size: var(--fs-xs); font-weight: 700; }
.dv-rank { display: grid; gap: 0.5rem; margin: 0; padding: 0; list-style: none; }
.dv-rank li { display: grid; gap: 0.15rem; }
.dv-rank__head { display: flex; justify-content: space-between; align-items: baseline; gap: var(--space-2); flex-wrap: wrap; }
.dv-rank__key { color: var(--c-text); font-weight: 600; overflow-wrap: anywhere; }
.dv-rank__meta { color: var(--c-text-muted); font-size: var(--fs-2xs); }
.dv-rank__bar { height: 6px; border-radius: var(--radius-pill); background: color-mix(in srgb, var(--c-text) 8%, transparent); overflow: hidden; }
.dv-rank__bar > div { height: 100%; border-radius: inherit; background: var(--c-primary); }
.dv-watched { margin-left: 0.15rem; color: var(--c-warning); }
.dv-heat-wrap { margin-top: var(--space-3); overflow-x: auto; }
.dv-heat { width: 100%; border-collapse: collapse; font-size: var(--fs-2xs); }
.dv-heat th, .dv-heat td { padding: 0.3rem 0.35rem; border-bottom: 1px solid var(--c-border); text-align: center; white-space: nowrap; }
.dv-heat thead th { color: var(--c-text-muted); font-size: var(--fs-2xs); text-transform: uppercase; letter-spacing: 0.03em; }
.dv-heat th[scope="row"] { text-align: left; }
.dv-heat__cell { min-width: 34px; color: var(--c-text); font-variant-numeric: tabular-nums; }
.dv-heat__total { text-align: right !important; color: var(--c-text); }
.dv-pattern-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: var(--space-2); margin-top: var(--space-2); }
.dv-pattern { display: flex; flex-direction: column; gap: 0.15rem; padding: var(--space-2); border: 1px solid var(--c-border); border-radius: var(--radius-card); background: color-mix(in srgb, var(--c-text) 3%, transparent); }
.dv-pattern__row { display: grid; gap: 0.1rem; padding: 0.35rem 0; border: 0; border-bottom: 1px solid var(--c-border); background: none; color: var(--c-text-muted); font: inherit; font-size: var(--fs-2xs); text-align: left; cursor: pointer; }
.dv-pattern__row:last-child { border-bottom: 0; }
.dv-pattern__row span:first-child { color: var(--c-text); font-weight: 600; overflow-wrap: anywhere; }
.dv-pattern__row strong { color: var(--c-text); }
.dv-focus { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; margin-top: var(--space-2); color: var(--c-text-muted); font-size: var(--fs-xs); }
.dv-row-meta { display: flex; align-items: center; gap: 0.35rem; flex-wrap: wrap; margin-top: 0.15rem; color: var(--c-text-muted); font-size: var(--fs-2xs); }
.dv-source { display: block; color: var(--c-text-muted); font-size: var(--fs-2xs); letter-spacing: 0.03em; text-transform: uppercase; }
.dv-note-dot { margin-left: 0.2rem; color: var(--c-warning); font-size: var(--fs-2xs); }
.dv-impact--exact { color: var(--c-positive); font-weight: 600; }
.dv-impact--estimated { color: var(--c-warning); }
.dv-impact--muted { color: var(--c-text-muted); }
.dv-context { width: min(560px, 100vw); max-width: 560px; height: 100%; display: flex; flex-direction: column; }
.dv-context__head { display: flex; justify-content: space-between; align-items: flex-start; gap: var(--space-2); border-bottom: 1px solid var(--c-border); }
.dv-context__title { margin: 0.1rem 0 0; font-size: var(--fs-base); overflow-wrap: anywhere; }
.dv-context__body { flex: 1; overflow-y: auto; }
.dv-context__actions { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; margin: var(--space-2) 0; }
.dv-context__targets { margin: 0.25rem 0 0; padding-left: 1.1rem; }
.dv-comment { padding: var(--space-2) 0; border-bottom: 1px solid var(--c-border); }
.dv-comment:last-child { border-bottom: 0; }
.dv-comment__meta { display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap; color: var(--c-text-muted); font-size: var(--fs-2xs); }
.dv-relative { font-weight: 600; font-size: var(--fs-2xs); }
.dv-relative--before { color: var(--c-text-muted); }
.dv-relative--after { color: var(--c-link); }
.dv-comment p { margin: 0.3rem 0 0; line-height: 1.5; }
.dv-keywords { display: flex; gap: 0.25rem; flex-wrap: wrap; margin-top: 0.3rem; }
.dv-keywords span { padding: 0.02rem 0.35rem; border-radius: var(--radius-pill); background: color-mix(in srgb, var(--c-warning) 14%, transparent); color: var(--c-warning); font-size: var(--fs-2xs); }
.dv-tag-row { display: flex; gap: 0.35rem; flex-wrap: wrap; margin-top: var(--space-2); }
.dv-evidence { margin-top: var(--space-4); padding: var(--space-3); border: 1px solid color-mix(in srgb, var(--c-warning) 35%, var(--c-border)); border-radius: var(--radius-card); background: color-mix(in srgb, var(--c-warning) 7%, var(--c-surface-2)); }
.dv-evidence__head { display: flex; justify-content: space-between; gap: var(--space-2); align-items: flex-start; }
.dv-evidence__eyebrow { color: var(--c-warning); font-size: var(--fs-2xs); font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; }
.dv-evidence__title { margin: 0.1rem 0 0.35rem; font-size: var(--fs-base); }
.dv-evidence__text { margin: 0; color: var(--c-text-muted); font-size: var(--fs-xs); line-height: 1.5; }
.dv-evidence__lists { display: grid; gap: 0.35rem; margin-top: var(--space-2); font-size: var(--fs-xs); }
.dv-evidence__label { display: block; color: var(--c-text-muted); font-size: var(--fs-2xs); font-weight: 700; text-transform: uppercase; }
.dv-chip { display: inline-block; margin: 0.1rem 0.25rem 0 0; padding: 0.05rem 0.45rem; border: 0; border-radius: var(--radius-pill); background: color-mix(in srgb, var(--c-text) 7%, transparent); color: var(--c-link); font: inherit; text-decoration: none; cursor: pointer; }
.dv-controls { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; margin-top: var(--space-4); }
.dv-control { min-width: 150px; }
.dv-controls__count { color: var(--c-text-muted); font-size: var(--fs-xs); margin-left: auto; }
.dv-help { margin-top: var(--space-2); color: var(--c-text-muted); font-size: var(--fs-xs); }
.dv-help summary { color: var(--c-link); font-weight: 600; cursor: pointer; }
.dv-help p { max-width: 820px; margin: 0.35rem 0 0; line-height: 1.55; }
.dv-groups { display: grid; gap: var(--space-2); margin-top: var(--space-3); }
.dv-group { display: flex; justify-content: space-between; align-items: center; gap: var(--space-2); padding: var(--space-3); border: 1px solid var(--c-border); border-radius: var(--radius-card); background: var(--c-surface-2); }
.dv-group__key { color: var(--c-text); font-weight: 600; text-decoration: none; overflow-wrap: anywhere; }
.dv-group__meta { color: var(--c-text-muted); font-size: var(--fs-2xs); }
.dv-table-wrap { margin-top: var(--space-3); overflow-x: auto; }
.dv-table { width: 100%; border-collapse: collapse; min-width: 960px; }
.dv-table th, .dv-table td { padding: 0.45rem 0.5rem; border-bottom: 1px solid var(--c-border); text-align: left; font-size: var(--fs-xs); vertical-align: top; }
.dv-table thead th { color: var(--c-text-muted); font-size: var(--fs-2xs); text-transform: uppercase; letter-spacing: 0.04em; }
.dv-num { text-align: right !important; white-space: nowrap; }
.dv-row-action { text-align: right !important; }
.dv-link { border: 0; background: none; color: var(--c-link); font: inherit; cursor: pointer; text-decoration: underline; }
.dv-more { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; margin-top: var(--space-3); color: var(--c-text-muted); font-size: var(--fs-xs); }
.dv-more__end { margin-top: var(--space-3); color: var(--c-text-muted); font-size: var(--fs-xs); }
.dv-more__error { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; margin-top: var(--space-2); color: var(--c-negative); font-size: var(--fs-xs); }
.dv-ignored { margin-top: var(--space-4); padding: var(--space-3); border: 1px solid var(--c-border); border-radius: var(--radius-card); background: var(--c-surface-2); color: var(--c-text-muted); font-size: var(--fs-xs); }
.dv-subtitle { margin: 0 0 0.25rem; color: var(--c-text); font-size: var(--fs-sm); }
.dv-feed { margin-top: var(--space-3); }
.dv-feed__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: var(--space-3); }
.dv-feed__item { display: grid; align-content: start; gap: 0.4rem; min-width: 0; }
.dv-feed__meta { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; color: var(--c-text-muted); font-size: var(--fs-2xs); }
.dv-feed__meta a { color: var(--c-link); text-decoration: none; }
.dv-feed__meta time { margin-left: auto; }
@media (max-width: 599px) {
  .dv-feed__grid { grid-template-columns: 1fr; }
}
</style>

<script>
import dayjs from 'src/utils/dayjs'
import { markRaw } from 'vue'
import { formatNumber, t } from 'src/i18n'
import accountHeader from 'components/AccountHeader.vue'
import ProfileSkin from 'components/theme/ProfileSkin.vue'
import Sparkline from 'components/Sparkline.vue'
import postPreview from 'components/PostPreview.vue'
import { medianPrice } from 'src/services/network'
import { fetchAccountCurationRewards, fetchAccountRewardHistory } from 'src/services/chain/chainData'
import { buildCurationTracker } from 'src/services/curationRewards'
import {
  annotateVoteImpact,
  buildTimeline,
  compareVoteToRewards,
  detectBursts,
  hourBuckets,
  newVoterAccounts,
  postAgeBuckets,
  postPayoutSignals,
  repeatTargeting,
  sumAccountRewards,
  summarizeImpact,
  voteChanges,
  voterWeekMatrix,
  weightEscalation
} from 'src/services/downvote/downvoteImpact'
import { extractVoteContext, extractVoterComments, mergeVoteContext } from 'src/services/downvote/downvoteContext'
import {
  NOTE_TAGS,
  loadNotes,
  noteFor,
  removeNote as removeDownvoteNote,
  saveNote
} from 'src/services/downvote/downvoteNotes'
import { buildDownvoteCsv, buildDownvoteReport, voteReportFilename } from 'src/services/downvote/downvoteReport'
import { loadViews, removeView as removeSavedView, saveView } from 'src/services/downvote/downvoteViews'
import { loadWatchlist, toggleWatched } from 'src/services/downvote/downvoteWatchlist'
import { loadLastVisit, saveLastVisit } from 'src/services/downvote/downvoteVisit'
import {
  fetchDownvoteDiscussion,
  fetchDownvoteTargetMetas,
  fetchDownvoteTargetPosts,
  fetchVoterComments,
  fetchVoterRecentVotes
} from 'src/services/downvote/downvoteSources'
import {
  coordinationEvidence,
  votesFor,
  filterIgnoredVoters,
  groupDownvotes,
  relationshipFor,
  summarizeVotes,
  withVoteValues
} from 'src/services/downvote/downvotes'
import { VOTE_HISTORY_PAGES, fetchAccountVoteHistoryPage } from 'src/services/account/accountDownvotes'
import { fetchVoteValuation } from 'src/services/downvote/downvoteValuation'
import { setPageMeta } from 'src/utils/pageMeta'
import { useModerationStore } from 'src/stores/moderation'

const PAGE_ROWS = 40
const DAY_MS = 24 * 60 * 60 * 1000
const CURATION_FETCH_DAYS = 90
const RANGE_VALUES = ['7', '30', '90', 'all']
const RELATIONSHIP_VALUES = ['all', 'follows', 'muted', 'blacklist', 'followed list', 'followed blacklist', 'unknown']
const WEIGHT_VALUES = ['0', '1', '5', '10', '25', '50']
const IMPACT_VALUES = ['all', 'effective', 'exact', 'estimated', 'after-payout']
const GROUP_VALUES = ['none', 'voter', 'target', 'day']
const VIEW_VALUES = ['table', 'feed']
const DIRECTION_VALUES = ['received', 'given']

export default {
  name: 'VotesPage',
  props: {
    kind: {
      type: String,
      default: 'down',
      validator: value => value === 'up' || value === 'down'
    }
  },
  components: { accountHeader, ProfileSkin, Sparkline, postPreview },
  data () {
    return {
      rows: [],
      cursor: -1,
      hasMore: true,
      scanned: 0,
      loading: false,
      loadingOlder: false,
      loadAll: false,
      stopLoading: false,
      error: '',
      olderError: '',
      historyRequest: 0,
      rowKeys: markRaw(new Set()),
      direction: 'received',
      viewMode: 'table',
      range: '30',
      relationshipFilter: 'all',
      minWeight: '0',
      groupBy: 'none',
      showIgnored: false,
      visibleCount: PAGE_ROWS,
      voterAccounts: {},
      rewardFund: null,
      medianHistory: null,
      valuationLoading: false,
      valuationError: '',
      valuationRequest: 0,
      targetPosts: {},
      targetMeta: {},
      metaRequest: 0,
      pendingMetaTargets: markRaw(new Set()),
      failedMetaTargets: markRaw(new Set()),
      impactLoading: false,
      impactProgress: { done: 0, total: 0 },
      impactError: '',
      impactRequest: 0,
      hydratedTargets: markRaw(new Set()),
      failedTargets: markRaw(new Set()),
      pendingTargets: markRaw(new Set()),
      hydrationTimer: null,
      voterFilter: '',
      targetFilter: '',
      impactFilter: 'all',
      noteFilter: false,
      notes: {},
      noteTags: NOTE_TAGS,
      noteDraft: { note: '', tags: [] },
      contextOpen: false,
      contextLoading: false,
      contextError: '',
      contextRow: null,
      contextData: null,
      contextRequest: 0,
      voterHistory: null,
      voterHistoryLoading: false,
      voterHistoryError: '',
      rewards: null,
      rewardsLoading: false,
      rewardsError: '',
      rewardsComparison: null,
      curationRewards: [],
      curationMeta: { truncated: false, failed: '', pages: 0 },
      curationLoading: false,
      curationError: '',
      curationRequest: 0,
      queryReady: false,
      queryTimer: null,
      firstVisit: false,
      savedViews: [],
      watchedVoters: [],
      watchFilter: false,
      lastVisitAt: 0,
      newOnly: false
    }
  },
  computed: {
    username () {
      return String(this.$route.params.username || '').toLowerCase()
    },
    loggedInUser () {
      return this.$hiveStore.user.username || ''
    },
    account () {
      return this.$hiveStore.accounts[this.username]
    },
    globalProps () {
      return this.$hiveStore.globalProps
    },
    moderation () {
      return useModerationStore()
    },
    isUp () {
      return this.kind === 'up'
    },
    voteNoun () {
      return t(this.isUp ? 'votesPage.upvoteNoun' : 'votesPage.downvoteNoun')
    },
    voteNounPlural () {
      return t(this.isUp ? 'votesPage.upvotesNoun' : 'votesPage.downvotesNoun')
    },
    directionLabel () {
      return t(this.direction === 'given' ? 'votesPage.directionGiven' : 'votesPage.directionReceived')
    },
    voteTitle () {
      return t(this.isUp ? 'votesPage.upvoteActivityTitle' : 'votesPage.downvoteTransparencyTitle')
    },
    voteIntro () {
      return t(this.isUp ? 'votesPage.voteIntroUp' : 'votesPage.voteIntroDown')
    },
    voteScopeDescription () {
      return this.direction === 'given'
        ? t('votesPage.scopeGiven', { username: this.username })
        : t('votesPage.scopeReceived', { username: this.username })
    },
    allVotes () {
      return votesFor(this.rows, this.username, this.direction, this.kind)
    },
    valuedVotes () {
      return withVoteValues(this.allVotes, {
        accounts: this.voterAccounts,
        rewardFund: this.rewardFund,
        medianHistory: this.medianHistory,
        kind: this.kind
      })
    },
    impactedVotes () {
      return annotateVoteImpact(this.valuedVotes, this.targetPosts, {
        now: Date.now(),
        timingByTarget: this.targetMeta
      })
    },
    summary () {
      return summarizeVotes(this.valuedVotes)
    },
    impactSummary () {
      return summarizeImpact(this.impactedVotes)
    },
    filteredImpactSummary () {
      return summarizeImpact(this.filtered)
    },
    showCuration () {
      return this.isUp && this.direction === 'given'
    },
    curationWindowDays () {
      if (!this.rangeDays) return CURATION_FETCH_DAYS
      return Math.min(CURATION_FETCH_DAYS, this.rangeDays)
    },
    curationPendingLabel () {
      const pending = this.curationTracker.pending
      const count = Number(pending.count) || 0
      const candidates = Math.max(count, Number(pending.candidates) || 0)
      if (candidates > count) return t('votesPage.maturingVotesOf', { count, candidates })
      return t('votesPage.maturingVotes', { count })
    },
    curationTracker () {
      return buildCurationTracker({
        rewards: this.curationRewards,
        votes: this.allVotes,
        targetPosts: this.targetPosts,
        globalProps: this.globalProps,
        hiveUsd: medianPrice(this.medianHistory).hiveUsd || 0,
        account: this.account,
        now: Date.now(),
        windowDays: this.curationWindowDays
      })
    },
    curationTopMax () {
      return this.curationTracker.topPosts.reduce((max, post) => {
        const value = Number(post.rewardUsd) > 0 ? Number(post.rewardUsd) : Number(post.rewardHp) || 0
        return Math.max(max, value)
      }, 0)
    },
    filteredSummary () {
      return summarizeVotes(this.filtered)
    },
    scopeKey () {
      return this.loggedInUser || 'guest'
    },
    rangeDays () {
      const value = Number(this.range)
      return Number.isFinite(value) && value > 0 ? value : 0
    },
    rangeOptions () {
      return [
        { label: t('votesPage.range7'), value: '7' },
        { label: t('votesPage.range30'), value: '30' },
        { label: t('votesPage.range90'), value: '90' },
        { label: t('votesPage.rangeAll'), value: 'all' }
      ]
    },
    relationshipOptions () {
      return [
        { label: t('votesPage.relAny'), value: 'all' },
        { label: t('votesPage.relFollows'), value: 'follows' },
        { label: t('votesPage.relMuted'), value: 'muted' },
        { label: t('votesPage.relBlacklist'), value: 'blacklist' },
        { label: t('votesPage.relFollowedList'), value: 'followed list' },
        { label: t('votesPage.relFollowedBlacklist'), value: 'followed blacklist' },
        { label: t('votesPage.relUnknown'), value: 'unknown' }
      ]
    },
    weightOptions () {
      return [
        { label: t('votesPage.weightAny'), value: '0' },
        { label: t('votesPage.weightAtLeast1'), value: '1' },
        { label: t('votesPage.weightAtLeast5'), value: '5' },
        { label: t('votesPage.weightAtLeast10'), value: '10' },
        { label: t('votesPage.weightAtLeast25'), value: '25' },
        { label: t('votesPage.weightAtLeast50'), value: '50' }
      ]
    },
    groupOptions () {
      return [
        { label: t('votesPage.groupNone'), value: 'none' },
        { label: t('votesPage.groupVoter'), value: 'voter' },
        { label: t('votesPage.groupTarget'), value: 'target' },
        { label: t('votesPage.groupDay'), value: 'day' }
      ]
    },
    impactFilterOptions () {
      return [
        { label: t('votesPage.impactAll'), value: 'all' },
        { label: t('votesPage.impactEffective'), value: 'effective' },
        { label: t('votesPage.impactExact'), value: 'exact' },
        { label: t('votesPage.impactEstimated'), value: 'estimated' },
        { label: t('votesPage.impactAfterPayout'), value: 'after-payout' }
      ]
    },
    rangeLabel () {
      const match = this.rangeOptions.find(option => option.value === this.range)
      return match ? match.label : t('votesPage.loadedHistory')
    },
    effectiveRangeDays () {
      if (this.rangeDays) return this.rangeDays
      const times = this.filtered.map(row => Number(row.time) || 0).filter(Boolean)
      if (!times.length) return 30
      const span = Math.ceil((Math.max(...times) - Math.min(...times)) / DAY_MS) + 1
      return Math.min(365, Math.max(1, span))
    },
    timeline () {
      return buildTimeline(this.filtered, { days: this.rangeDays, now: Date.now() })
    },
    ageBuckets () {
      return postAgeBuckets(this.filtered)
    },
    hourBucketsList () {
      return hourBuckets(this.filtered)
    },
    maxHourCount () {
      return this.hourBucketsList.reduce((max, bucket) => Math.max(max, bucket.count), 0)
    },
    maxAgeCount () {
      return this.ageBuckets.reduce((max, bucket) => Math.max(max, bucket.count), 0)
    },
    noPatterns () {
      return !this.repeatVoters.length &&
        !this.bursts.targetBursts.length &&
        !this.bursts.voterBursts.length &&
        !this.voteChangeRows.length &&
        !this.escalationRows.length &&
        !this.newVoterRows.length &&
        !this.payoutSignalRows.count &&
        !this.coordination
    },
    bursts () {
      return detectBursts(this.filtered, { windowMinutes: 60, minVotes: 2 })
    },
    repeatVoters () {
      return repeatTargeting(this.filtered, { minVotes: 3 })
    },
    voteChangeRows () {
      return voteChanges(this.filtered)
    },
    escalationRows () {
      return weightEscalation(this.filtered)
    },
    payoutSignalRows () {
      return postPayoutSignals(this.filtered)
    },
    newVoterRows () {
      return newVoterAccounts(this.filtered, this.voterAccounts, { maxAgeDays: 30 })
    },
    topVoters () {
      return this.filteredImpactSummary.topVoters.slice(0, 5)
    },
    topTargets () {
      return this.filteredImpactSummary.topTargets.slice(0, 5)
    },
    hydratedTargetCount () {
      return Object.keys(this.targetPosts).length
    },
    missingTargetCount () {
      const source = this.impactNeedsAllTargets || !this.filtered.length ? this.impactedVotes : this.filtered
      const all = this.uniqueTargets(source)
      return all.filter(target => !this.targetPosts[target]).length
    },
    exactCoveragePercent () {
      const value = Number(this.filteredImpactSummary.exactCoverage) || 0
      return Math.round(value * 100)
    },
    impactNeedsAllTargets () {
      return this.impactFilter === 'exact' || this.impactFilter === 'estimated'
    },
    noteCount () {
      return this.allVotes.reduce((count, row) => count + (this.noteForRow(row) ? 1 : 0), 0)
    },
    voterWeek () {
      return voterWeekMatrix(this.filtered, { weeks: 8, voters: 6, now: Date.now() })
    },
    newVotes () {
      if (!this.lastVisitAt) return []
      return this.impactedVotes.filter(row => (Number(row.time) || 0) > this.lastVisitAt)
    },
    newCount () {
      return this.newVotes.length
    },
    newUsd () {
      return this.newVotes.reduce((sum, row) => sum + (row.effective ? Math.abs(Number(row.impactUsd) || 0) : 0), 0)
    },
    lastVisitLabel () {
      return this.lastVisitAt ? this.timeLabel(new Date(this.lastVisitAt).toISOString()) : ''
    },
    watchedCount () {
      return this.watchedVoters.length
    },
    normalizedFilters () {
      return {
        range: this.range,
        rel: this.relationshipFilter,
        weight: this.minWeight,
        impact: this.impactFilter,
        group: this.groupBy,
        view: this.viewMode,
        dir: this.direction,
        voter: String(this.voterFilter || '').trim().toLowerCase().replace(/^@/, '').slice(0, 16),
        target: String(this.targetFilter || '').trim().toLowerCase().slice(0, 200),
        notes: this.noteFilter ? '1' : '',
        ignored: this.showIgnored ? '1' : '',
        watch: this.watchFilter ? '1' : '',
        new: this.newOnly ? '1' : ''
      }
    },
    filterSignature () {
      return JSON.stringify(this.normalizedFilters)
    },
    scannedLabel () {
      return formatNumber(Math.max(0, Number(this.scanned) || 0))
    },
    coordination () {
      return this.isUp ? null : coordinationEvidence(this.allVotes)
    },
    ignoredVoters () {
      return this.moderation.ignoredVoters
    },
    filtered () {
      let list = this.impactedVotes
      if (this.watchFilter) {
        list = list.filter(row => this.isWatched(row.voter))
      }
      if (this.newOnly) {
        list = list.filter(row => this.lastVisitAt && (Number(row.time) || 0) > this.lastVisitAt)
      }
      if (this.voterFilter) {
        const needle = this.voterFilter.trim().toLowerCase().replace(/^@/, '')
        if (needle) list = list.filter(row => String(row.voter || '').includes(needle))
      }
      if (this.targetFilter) {
        const needle = this.targetFilter.trim().toLowerCase()
        if (needle) list = list.filter(row => String(row.target || '').toLowerCase().includes(needle))
      }
      if (this.impactFilter !== 'all') {
        list = list.filter(row => {
          if (this.impactFilter === 'effective') return row.effective
          if (this.impactFilter === 'exact') return row.impactConfidence === 'exact'
          if (this.impactFilter === 'estimated') return row.impactConfidence === 'estimated'
          if (this.impactFilter === 'after-payout') return row.afterPayout
          return true
        })
      }
      if (this.noteFilter) {
        list = list.filter(row => Boolean(this.noteForRow(row)))
      }
      if (this.range !== 'all') {
        const cutoff = Date.now() - Number(this.range) * 24 * 60 * 60 * 1000
        list = list.filter(row => (Number(row.time) || 0) >= cutoff)
      }
      if (this.relationshipFilter !== 'all') {
        list = list.filter(row => relationshipFor(row.voter, this.moderation.context) === this.relationshipFilter)
      }
      const minWeight = Number(this.minWeight) * 100
      if (Number.isFinite(minWeight) && minWeight > 0) {
        list = list.filter(row => Math.abs(Number(row.weight) || 0) >= minWeight)
      }
      if (!this.showIgnored && this.ignoredVoters.length) {
        list = filterIgnoredVoters(list, this.ignoredVoters)
      }
      return list
    },
    grouped () {
      if (this.groupBy === 'none') return []
      return groupDownvotes(this.filtered, this.groupBy)
    },
    pagedRows () {
      return this.filtered.slice(0, this.visibleCount)
    },
    feedEntries () {
      const seen = new Set()
      const entries = []
      for (const row of this.filtered) {
        const target = row.target || (row.author && row.permlink ? row.author + '/' + row.permlink : '')
        if (!target || seen.has(target)) continue
        const post = this.targetPosts[target]
        if (!post) continue
        seen.add(target)
        entries.push({ key: target, row, post })
      }
      return entries
    },
    feedMissingCount () {
      if (!this.filtered.length) return 0
      const hydrated = new Set(Object.keys(this.targetPosts))
      return this.uniqueTargets(this.filtered).filter(target => !hydrated.has(target)).length
    },
    visibleRowCount () {
      return Math.min(this.visibleCount, this.filtered.length)
    }
  },
  watch: {
    kind () {
      this.setMeta()
      this.lastVisitAt = loadLastVisit(this.scopeKey, this.username, this.kind)
      this.firstVisit = !this.lastVisitAt
      if (!this.lastVisitAt) this.lastVisitAt = saveLastVisit(this.scopeKey, this.username, Date.now(), this.kind)
      this.load({ force: true })
    },
    '$route.params.username' () {
      this.setMeta()
      this.lastVisitAt = loadLastVisit(this.scopeKey, this.username, this.kind)
      this.firstVisit = !this.lastVisitAt
      if (!this.lastVisitAt) this.lastVisitAt = saveLastVisit(this.scopeKey, this.username, Date.now(), this.kind)
      this.load({ force: true })
    },
    direction () {
      this.visibleCount = PAGE_ROWS
      this.loadValuation()
      this.scheduleHydration()
      if (this.showCuration) this.loadCurationRewards()
    },
    viewMode () {
      this.scheduleHydration({ all: this.viewMode === 'feed' })
    },
    range () {
      this.visibleCount = PAGE_ROWS
      this.rewards = null
      this.rewardsComparison = null
      this.scheduleHydration()
    },
    relationshipFilter () {
      this.visibleCount = PAGE_ROWS
      this.scheduleHydration()
    },
    minWeight () {
      this.visibleCount = PAGE_ROWS
      this.scheduleHydration()
    },
    voterFilter () {
      this.visibleCount = PAGE_ROWS
      this.scheduleHydration()
    },
    targetFilter () {
      this.visibleCount = PAGE_ROWS
      this.scheduleHydration()
    },
    impactFilter () {
      this.visibleCount = PAGE_ROWS
      this.scheduleHydration()
    },
    noteFilter () {
      this.visibleCount = PAGE_ROWS
      this.scheduleHydration()
    },
    watchFilter () {
      this.visibleCount = PAGE_ROWS
      this.scheduleHydration()
    },
    newOnly () {
      this.visibleCount = PAGE_ROWS
      this.scheduleHydration()
    },
    filterSignature () {
      if (this.queryReady) this.syncQueryFilters()
    },
    '$route.query' (query) {
      if (!this.queryReady) return
      if (this.filterSignature === this.filterSignatureFor(query)) return
      this.applyQueryFilters(query)
    },
    showIgnored () {
      this.visibleCount = PAGE_ROWS
      this.scheduleHydration()
    },
    groupBy () {
      this.visibleCount = PAGE_ROWS
    }
  },
  mounted () {
    this.setMeta()
    this.moderation.setScope(this.loggedInUser || 'guest')
    this.moderation.ensureContext()
    this.notes = loadNotes(this.scopeKey)
    this.savedViews = loadViews(this.scopeKey)
    this.watchedVoters = loadWatchlist(this.scopeKey)
    this.lastVisitAt = loadLastVisit(this.scopeKey, this.username, this.kind)
    this.applyQueryFilters(this.$route.query)
    this.queryReady = true
    this.syncQueryFilters()
    if (!this.lastVisitAt) {
      this.firstVisit = true
      this.lastVisitAt = saveLastVisit(this.scopeKey, this.username, Date.now(), this.kind)
    }
    if (!this.account) this.$hiveStore.getAccount(this.username)
    this.load()
  },
  beforeUnmount () {
    // Stop any in-flight initial/older-history, hydration, valuation or context loop.
    this.historyRequest += 1
    this.valuationRequest += 1
    this.impactRequest += 1
    this.metaRequest += 1
    this.contextRequest += 1
    this.curationRequest += 1
    if (this.hydrationTimer) clearTimeout(this.hydrationTimer)
    if (this.queryTimer) clearTimeout(this.queryTimer)
  },
  methods: {
    setMeta () {
      const noun = this.voteNounPlural
      const path = '/@' + this.username + '/' + (this.isUp ? 'upvotes' : 'downvotes')
      setPageMeta({
        title: t('votesPage.metaTitle', { username: this.username, votes: noun }),
        description: t('votesPage.metaDescription', { noun: this.voteNoun, username: this.username }),
        url: path
      })
    },
    resetHistory () {
      this.rows = []
      this.rowKeys = markRaw(new Set())
      this.cursor = -1
      this.hasMore = true
      this.scanned = 0
    },
    async appendHistoryPage ({ force = false, requestId = this.historyRequest } = {}) {
      const result = await fetchAccountVoteHistoryPage(this.username, { cursor: this.cursor, force })
      if (requestId !== this.historyRequest) return null
      this.applyHistoryPage(result)
      return result
    },
    applyHistoryPage (result) {
      if (!result) return
      for (const row of Array.isArray(result.rows) ? result.rows : []) {
        if (!row || !Number(row.weight)) continue
        const key = this.rowKey(row)
        if (this.rowKeys.has(key)) continue
        this.rowKeys.add(key)
        this.rows.push(row)
      }
      this.scanned += Math.max(0, Number(result.scanned) || 0)
      const next = result.nextCursor === null || result.nextCursor === undefined
        ? null
        : Number(result.nextCursor)
      if (this.cursor >= 0 && result.hasMore && (next === null || !Number.isFinite(next) || next >= this.cursor)) {
        this.hasMore = false
        this.olderError = t('votesPage.errorHistoryStopped')
        return
      }
      this.cursor = Number.isFinite(next) ? next : null
      this.hasMore = Boolean(result.hasMore && this.cursor !== null)
    },
    async load ({ force = false } = {}) {
      if (!this.username) return
      const requestId = ++this.historyRequest
      this.loading = true
      this.error = ''
      this.olderError = ''
      this.loadingOlder = false
      this.loadAll = false
      this.stopLoading = false
      this.resetHistory()
      this.resetTargetPosts()
      try {
        for (let page = 0; page < VOTE_HISTORY_PAGES && this.hasMore; page++) {
          if (requestId !== this.historyRequest) return
          await this.appendHistoryPage({ force, requestId })
        }
      } catch (error) {
        if (requestId === this.historyRequest) this.error = error?.message || t('votesPage.errorLoadHistory', { noun: this.voteNoun })
      } finally {
        if (requestId === this.historyRequest) this.loading = false
      }
      if (requestId === this.historyRequest) {
        this.loadValuation({ force })
        this.scheduleHydration()
        this.loadTargetMeta()
        if (this.showCuration) this.loadCurationRewards({ force })
      }
    },
    async loadMore ({ all = false } = {}) {
      if (!this.username || !this.hasMore || this.loading || this.loadingOlder) return
      const requestId = this.historyRequest
      this.loadingOlder = true
      this.loadAll = all
      this.stopLoading = false
      this.olderError = ''
      let loaded = 0
      try {
        while (this.hasMore && !this.stopLoading && requestId === this.historyRequest && (all || loaded < 1)) {
          const before = this.cursor
          const result = await this.appendHistoryPage({ requestId })
          if (!result || requestId !== this.historyRequest) break
          loaded++
          if (all && this.hasMore && this.cursor === before) break
          if (all) await this.$nextTick()
        }
      } catch (error) {
        if (requestId === this.historyRequest) this.olderError = error?.message || t('votesPage.errorLoadOlderHistory', { noun: this.voteNoun })
      } finally {
        if (requestId === this.historyRequest) {
          this.loadingOlder = false
          this.loadAll = false
          this.stopLoading = false
        }
      }
      if (loaded && requestId === this.historyRequest) {
        this.loadValuation()
        this.scheduleHydration()
        this.loadTargetMeta()
      }
    },
    showMoreRows () {
      this.visibleCount += PAGE_ROWS
      this.scheduleHydration()
    },
    resetTargetPosts () {
      this.impactRequest += 1
      this.metaRequest += 1
      this.targetPosts = {}
      this.targetMeta = {}
      this.hydratedTargets = markRaw(new Set())
      this.failedTargets = markRaw(new Set())
      this.pendingTargets = markRaw(new Set())
      this.pendingMetaTargets = markRaw(new Set())
      this.failedMetaTargets = markRaw(new Set())
      this.impactLoading = false
      this.impactProgress = { done: 0, total: 0 }
      this.impactError = ''
      if (this.hydrationTimer) {
        clearTimeout(this.hydrationTimer)
        this.hydrationTimer = null
      }
    },
    uniqueTargets (rows) {
      const targets = new Set()
      for (const row of Array.isArray(rows) ? rows : []) {
        const target = row.target || (row.author && row.permlink ? row.author + '/' + row.permlink : '')
        if (target) targets.add(target)
      }
      return [...targets]
    },
    scheduleHydration ({ all = false, force = false } = {}) {
      if (this.rewardsComparison || this.rewards) {
        this.rewards = null
        this.rewardsComparison = null
        this.rewardsError = ''
      }
      if (this.hydrationTimer) clearTimeout(this.hydrationTimer)
      this.hydrationTimer = setTimeout(() => {
        this.hydrationTimer = null
        const baseRows = this.impactNeedsAllTargets || !this.filtered.length
          ? this.impactedVotes
          : this.filtered
        const allTargets = this.uniqueTargets(baseRows)
        const rows = all || this.viewMode === 'feed' || allTargets.length <= PAGE_ROWS
          ? baseRows
          : (this.pagedRows.length ? this.pagedRows : baseRows.slice(0, PAGE_ROWS))
        this.hydrateTargetsFor(rows, { force })
      }, 120)
    },
    async loadTargetMeta () {
      const targets = this.uniqueTargets(this.rows).filter(target => {
        if (this.pendingMetaTargets.has(target)) return false
        if (this.targetMeta[target] || this.failedMetaTargets.has(target)) return false
        return true
      })
      if (!targets.length) return
      const requestId = this.metaRequest
      for (const target of targets) this.pendingMetaTargets.add(target)
      try {
        const result = await fetchDownvoteTargetMetas(targets)
        if (requestId !== this.metaRequest) return
        for (const [target, meta] of Object.entries(result.metas)) {
          this.targetMeta[target] = meta
          this.failedMetaTargets.delete(target)
        }
        for (const target of result.failed) this.failedMetaTargets.add(target)
      } catch {
        if (requestId === this.metaRequest) {
          for (const target of targets) this.failedMetaTargets.add(target)
        }
      } finally {
        if (requestId === this.metaRequest) {
          for (const target of targets) this.pendingMetaTargets.delete(target)
        }
      }
    },
    async hydrateTargetsFor (rows, { force = false } = {}) {
      const all = this.uniqueTargets(rows)
      const targets = all.filter(target => {
        if (this.pendingTargets.has(target)) return false
        if (this.hydratedTargets.has(target)) return false
        if (!force && this.failedTargets.has(target)) return false
        return true
      })
      if (!targets.length) return
      const requestId = this.impactRequest
      for (const target of targets) this.pendingTargets.add(target)
      this.impactLoading = true
      this.impactError = ''
      this.impactProgress = { done: 0, total: targets.length }
      try {
        const result = await fetchDownvoteTargetPosts(targets, {
          force,
          onProgress: progress => {
            if (requestId === this.impactRequest) this.impactProgress = { done: progress.done, total: progress.total }
          }
        })
        if (requestId !== this.impactRequest) return
        for (const [target, post] of Object.entries(result.posts)) {
          this.targetPosts[target] = post
          this.hydratedTargets.add(target)
          this.failedTargets.delete(target)
        }
        for (const target of targets) this.pendingTargets.delete(target)
        for (const target of result.failed) this.failedTargets.add(target)
        if (result.failed.length) {
          this.impactError = t('votesPage.targetPostsFailed', { count: result.failed.length })
        }
      } catch (error) {
        if (requestId === this.impactRequest) this.impactError = error?.message || t('votesPage.errorReadTargetPosts')
        for (const target of targets) this.pendingTargets.delete(target)
      } finally {
        if (requestId === this.impactRequest) this.impactLoading = false
      }
    },
    hydrateAllImpact () {
      this.failedTargets = markRaw(new Set())
      const rows = this.impactNeedsAllTargets || !this.filtered.length
        ? this.impactedVotes
        : this.filtered
      this.hydrateTargetsFor(rows)
    },
    moneyLabel (value, { approximate = false } = {}) {
      const number = Number(value)
      if (!Number.isFinite(number) || number <= 0) return '—'
      if (number < 0.01) return approximate ? '≈ <$0.01' : '<$0.01'
      const money = formatNumber(number, {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })
      return approximate ? '≈ ' + money : money
    },
    curationHpLabel (value) {
      const number = Number(value)
      if (!Number.isFinite(number) || number <= 0) return '—'
      if (number < 0.001) return '<0.001 HP'
      return formatNumber(number, { maximumFractionDigits: 3, minimumFractionDigits: 0 }) + ' HP'
    },
    curationPostValue (post) {
      return Number(post?.rewardUsd) > 0 ? Number(post.rewardUsd) : Number(post?.rewardHp) || 0
    },
    impactLabel (row) {
      if (row.effective) return this.moneyLabel(row.impactUsd, { approximate: row.impactConfidence !== 'exact' })
      if (row.afterPayout) return t('votesPage.impactSignal')
      if (row.superseded) return t('votesPage.impactSuperseded')
      if (row.offset) return t('votesPage.impactOffset')
      if (row.inactive) return t('votesPage.impactInactive')
      return '—'
    },
    impactClass (row) {
      if (row.impactConfidence === 'exact') return 'dv-impact dv-impact--exact'
      if (row.impactConfidence === 'estimated') return 'dv-impact dv-impact--estimated'
      return 'dv-impact dv-impact--muted'
    },
    impactTitle (row) {
      const parts = []
      if (row.impactReason) parts.push(row.impactReason)
      if (row.voteRshares) parts.push(this.compactNumber(row.voteRshares) + ' rshares')
      if (row.afterPayout) parts.push(t('votesPage.noPayoutImpact'))
      return parts.join(' · ') || t('votesPage.noImpactData')
    },
    postAgeLabel (row) {
      const hours = Number(row.postAgeHours)
      if (!Number.isFinite(hours) || hours < 0) return '—'
      if (hours < 1) return '<1h'
      if (hours < 48) return Math.round(hours) + 'h'
      return (hours / 24).toFixed(1) + 'd'
    },
    payoutLabel (row) {
      if (row.afterPayout) return t('votesPage.payoutAfterPayout')
      if (row.payoutState === 'paid') return t('votesPage.payoutPaid')
      if (row.payoutState === 'pending') return t('votesPage.payoutPending')
      return t('votesPage.payoutUnknown')
    },
    payoutColor (row) {
      if (row.afterPayout) return 'orange-9'
      if (row.payoutState === 'paid') return 'blue-grey-7'
      if (row.payoutState === 'pending') return 'green-9'
      return 'grey-7'
    },
    barHeight (value, max) {
      const number = Number(value) || 0
      const peak = Number(max) || 0
      if (number <= 0) return '0%'
      return peak > 0 ? Math.max(2, Math.round((number / peak) * 100)) + '%' : '2%'
    },
    barWidth (value, max) {
      const number = Number(value) || 0
      const peak = Number(max) || 0
      if (number <= 0) return '0%'
      return peak > 0 ? Math.max(1, Math.round((number / peak) * 100)) + '%' : '1%'
    },
    shortDay (date) {
      return String(date || '').slice(5)
    },
    showDayLabel (index, length) {
      if (length <= 14) return true
      const step = Math.ceil(length / 8)
      return index % step === 0
    },
    noteForRow (row) {
      return noteFor(this.notes, this.rowKey(row))
    },
    isTagSelected (tag) {
      return this.noteDraft.tags.includes(tag)
    },
    toggleTag (tag) {
      if (this.noteDraft.tags.includes(tag)) {
        this.noteDraft.tags = this.noteDraft.tags.filter(item => item !== tag)
      } else {
        this.noteDraft.tags = [...this.noteDraft.tags, tag].slice(0, 6)
      }
    },
    async openContext (row) {
      this.contextRow = row
      this.contextData = null
      this.contextError = ''
      this.voterHistory = null
      this.voterHistoryError = ''
      const note = this.noteForRow(row)
      this.noteDraft = { note: note?.note || '', tags: [...(note?.tags || [])] }
      this.contextOpen = true
      await this.loadContext()
    },
    async loadContext () {
      const row = this.contextRow
      if (!row) return
      const requestId = ++this.contextRequest
      this.contextLoading = true
      this.contextError = ''
      try {
        const [discussionResult, commentsResult] = await Promise.allSettled([
          fetchDownvoteDiscussion(row.author, row.permlink),
          fetchVoterComments(row.voter, { limit: 20 })
        ])
        if (requestId !== this.contextRequest) return
        const target = discussionResult.status === 'fulfilled'
          ? extractVoteContext(discussionResult.value, {
            author: row.author,
            permlink: row.permlink,
            voter: row.voter,
            voteTime: row.time
          })
          : { voterComments: [], authorReplies: [], count: 0, hasVoterComment: false, keywords: [] }
        const elsewhere = commentsResult.status === 'fulfilled'
          ? extractVoterComments(commentsResult.value, {
            voter: row.voter,
            author: row.author,
            voteTime: row.time,
            windowDays: 14
          })
          : { comments: [], count: 0, windowDays: 14 }
        this.contextData = mergeVoteContext(target, elsewhere)
        if (discussionResult.status === 'rejected' && commentsResult.status === 'rejected') {
          this.contextError = t('votesPage.errorReadDiscussionOrComments')
        } else if (discussionResult.status === 'rejected') {
          this.contextError = t('votesPage.errorTargetDiscussion')
        } else if (commentsResult.status === 'rejected') {
          this.contextError = t('votesPage.errorOtherComments')
        }
      } catch (error) {
        if (requestId === this.contextRequest) this.contextError = error?.message || t('votesPage.errorLoadContext')
      } finally {
        if (requestId === this.contextRequest) this.contextLoading = false
      }
    },
    async loadVoterHistory () {
      const row = this.contextRow
      if (!row || this.voterHistoryLoading) return
      const voter = row.voter
      this.voterHistoryLoading = true
      this.voterHistoryError = ''
      try {
        const result = await fetchVoterRecentVotes(voter, { pages: 2, kind: this.kind })
        if (!this.contextOpen || this.contextRow?.voter !== voter) return
        const total = result.rows.length
        const onProfile = result.rows.filter(item => item.author === this.username).length
        const targets = {}
        for (const item of result.rows) {
          const target = item.target || (item.author + '/' + item.permlink)
          targets[target] = (targets[target] || 0) + 1
        }
        this.voterHistory = {
          total,
          scanned: result.scanned,
          onProfile,
          share: total ? onProfile / total : 0,
          hasMore: result.hasMore,
          targets: Object.entries(targets)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([target, count]) => ({ target, count }))
        }
      } catch (error) {
        this.voterHistoryError = error?.message || t('votesPage.errorLoadVoterHistory')
      } finally {
        this.voterHistoryLoading = false
      }
    },
    saveContextNote () {
      if (!this.contextRow) return
      const hasContent = Boolean(this.noteDraft.note.trim() || this.noteDraft.tags.length)
      this.notes = saveNote(this.scopeKey, this.rowKey(this.contextRow), this.noteDraft)
      this.$q.notify({ type: 'positive', message: hasContent ? t('votesPage.noteSaved') : t('votesPage.noteCleared'), position: 'top' })
    },
    removeContextNote () {
      if (!this.contextRow) return
      this.notes = removeDownvoteNote(this.scopeKey, this.rowKey(this.contextRow))
      this.noteDraft = { note: '', tags: [] }
      this.$q.notify({ type: 'info', message: t('votesPage.noteRemoved'), position: 'top' })
    },
    closeContext () {
      this.contextOpen = false
      this.contextRequest += 1
    },
    async loadRewardsComparison () {
      if (this.rewardsLoading) return
      this.rewardsLoading = true
      this.rewardsError = ''
      try {
        const days = this.effectiveRangeDays
        const result = await fetchAccountRewardHistory(this.username, { windowDays: days, maxPages: 6 })
        const hiveUsd = medianPrice(this.medianHistory).hiveUsd || 0
        const rewards = sumAccountRewards(result.rows, { globalProps: this.globalProps, hiveUsd })
        this.rewards = { ...rewards, days, truncated: result.truncated, failed: result.failed || '' }
        this.rewardsComparison = compareVoteToRewards(this.filteredImpactSummary, rewards, { finalOnly: true, kind: this.kind })
        const notices = []
        if (!hiveUsd) notices.push(t('votesPage.rewardComparisonNoPrice'))
        if (result.truncated) notices.push(t('votesPage.rewardComparisonSample'))
        this.rewardsError = notices.join(' ')
      } catch (error) {
        this.rewardsError = error?.message || t('votesPage.errorRewardHistory')
      } finally {
        this.rewardsLoading = false
      }
    },
    async loadCurationRewards ({ force = false } = {}) {
      if (!this.username || !this.showCuration) return
      const requestId = ++this.curationRequest
      this.curationLoading = true
      this.curationError = ''
      try {
        const result = await fetchAccountCurationRewards(this.username, {
          windowDays: CURATION_FETCH_DAYS,
          force
        })
        if (requestId !== this.curationRequest) return
        this.curationRewards = result.rows
        this.curationMeta = {
          truncated: Boolean(result.truncated),
          failed: result.failed || '',
          pages: result.pages || 0
        }
      } catch (error) {
        if (requestId === this.curationRequest) {
          this.curationRewards = []
          this.curationError = error?.message || t('votesPage.errorCurationRewards')
        }
      } finally {
        if (requestId === this.curationRequest) this.curationLoading = false
      }
    },
    exportCsv () {
      const rows = this.filtered.map(row => ({ ...row, relationship: this.relationship(row.voter) }))
      const csv = buildDownvoteCsv(rows, {
        notes: this.notes,
        username: this.username,
        direction: this.direction,
        kind: this.kind,
        rangeLabel: this.rangeLabel
      })
      this.download(voteReportFilename(this.username, this.direction, this.kind, 'csv'), csv, 'text/csv')
      this.$q.notify({ type: 'positive', message: t('votesPage.csvExported'), position: 'top' })
    },
    async copyReport () {
      const markdown = buildDownvoteReport({
        username: this.username,
        direction: this.direction,
        kind: this.kind,
        rangeLabel: this.rangeLabel,
        summary: this.filteredSummary,
        impact: this.filteredImpactSummary,
        rows: this.filtered,
        notes: this.notes,
        patterns: {
          repeatTargeting: this.repeatVoters,
          targetBursts: this.bursts.targetBursts,
          voterBursts: this.bursts.voterBursts,
          voteChanges: this.voteChangeRows,
          weightEscalation: this.escalationRows,
          newVoterAccounts: this.newVoterRows,
          postPayoutSignals: this.payoutSignalRows
        },
        rewardsComparison: this.rewardsComparison
      })
      try {
        await navigator.clipboard.writeText(markdown)
        this.$q.notify({ type: 'positive', message: t('votesPage.reportCopied'), position: 'top' })
      } catch {
        this.$q.notify({ type: 'negative', message: t('votesPage.reportCopyFailed'), position: 'top' })
      }
    },
    download (filename, text, type) {
      const blob = new Blob([text], { type })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = filename
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
    },
    focusVoter (voter) {
      this.voterFilter = String(voter || '')
      this.targetFilter = ''
    },
    focusTarget (target) {
      this.targetFilter = String(target || '')
      this.voterFilter = ''
    },
    clearFocus () {
      this.voterFilter = ''
      this.targetFilter = ''
    },
    clearFilters () {
      this.visibleCount = PAGE_ROWS
      this.range = '30'
      this.relationshipFilter = 'all'
      this.minWeight = '0'
      this.showIgnored = false
      this.groupBy = 'none'
      this.viewMode = 'table'
      this.direction = 'received'
      this.voterFilter = ''
      this.targetFilter = ''
      this.impactFilter = 'all'
      this.noteFilter = false
      this.watchFilter = false
      this.newOnly = false
    },
    queryToFilters (query = {}) {
      const raw = query || {}
      return {
        range: RANGE_VALUES.includes(String(raw.range)) ? String(raw.range) : '30',
        rel: RELATIONSHIP_VALUES.includes(String(raw.rel)) ? String(raw.rel) : 'all',
        weight: WEIGHT_VALUES.includes(String(raw.weight)) ? String(raw.weight) : '0',
        impact: IMPACT_VALUES.includes(String(raw.impact)) ? String(raw.impact) : 'all',
        group: GROUP_VALUES.includes(String(raw.group)) ? String(raw.group) : 'none',
        view: VIEW_VALUES.includes(String(raw.view)) ? String(raw.view) : 'table',
        dir: DIRECTION_VALUES.includes(String(raw.dir)) ? String(raw.dir) : 'received',
        voter: String(raw.voter || '').trim().toLowerCase().replace(/^@/, '').slice(0, 16),
        target: String(raw.target || '').trim().toLowerCase().slice(0, 200),
        notes: raw.notes === '1' ? '1' : '',
        ignored: raw.ignored === '1' ? '1' : '',
        watch: raw.watch === '1' ? '1' : '',
        new: raw.new === '1' ? '1' : ''
      }
    },
    filterSignatureFor (query) {
      return JSON.stringify(this.queryToFilters(query))
    },
    applyQueryFilters (query) {
      if (this.queryTimer) {
        clearTimeout(this.queryTimer)
        this.queryTimer = null
      }
      const filters = this.queryToFilters(query)
      this.range = filters.range
      this.relationshipFilter = filters.rel
      this.minWeight = filters.weight
      this.impactFilter = filters.impact
      this.groupBy = filters.group
      this.viewMode = filters.view
      this.direction = filters.dir
      this.voterFilter = filters.voter
      this.targetFilter = filters.target
      this.noteFilter = filters.notes === '1'
      this.showIgnored = filters.ignored === '1'
      this.watchFilter = filters.watch === '1'
      this.newOnly = filters.new === '1'
    },
    filtersToQuery () {
      const filters = this.normalizedFilters
      const query = {}
      if (filters.range !== '30') query.range = filters.range
      if (filters.rel !== 'all') query.rel = filters.rel
      if (filters.weight !== '0') query.weight = filters.weight
      if (filters.impact !== 'all') query.impact = filters.impact
      if (filters.group !== 'none') query.group = filters.group
      if (filters.view !== 'table') query.view = filters.view
      if (filters.dir !== 'received') query.dir = filters.dir
      if (filters.voter) query.voter = filters.voter
      if (filters.target) query.target = filters.target
      if (filters.notes) query.notes = filters.notes
      if (filters.ignored) query.ignored = filters.ignored
      if (filters.watch) query.watch = filters.watch
      if (filters.new) query.new = filters.new
      return query
    },
    syncQueryFilters () {
      if (!this.queryReady) return
      if (this.filterSignature === this.filterSignatureFor(this.$route.query)) return
      if (this.queryTimer) clearTimeout(this.queryTimer)
      this.queryTimer = setTimeout(() => {
        this.queryTimer = null
        this.$router.replace({ query: this.filtersToQuery() }).catch(() => {})
      }, 250)
    },
    copyViewLink () {
      this.syncQueryFilters()
      const resolved = this.$router.resolve({ path: this.$route.path, query: this.filtersToQuery() })
      const url = window.location.origin + resolved.href
      navigator.clipboard.writeText(url)
        .then(() => this.$q.notify({ type: 'positive', message: t('votesPage.filterLinkCopied'), position: 'top' }))
        .catch(() => this.$q.notify({ type: 'negative', message: t('votesPage.filterLinkCopyFailed'), position: 'top' }))
    },
    viewSummary (filters = this.normalizedFilters) {
      const parts = []
      const range = this.rangeOptions.find(option => option.value === filters.range)
      if (range) parts.push(range.label)
      parts.push(t(filters.dir === 'given' ? 'votesPage.directionGiven' : 'votesPage.directionReceived'))
      if (filters.view === 'feed') parts.push(t('votesPage.postFeedSummary'))
      if (filters.voter) parts.push('@' + filters.voter)
      if (filters.target) parts.push(filters.target)
      const impact = this.impactFilterOptions.find(option => option.value === filters.impact)
      if (impact && filters.impact !== 'all') parts.push(impact.label)
      if (filters.notes) parts.push(t('votesPage.viewWithNotes'))
      if (filters.watch) parts.push(t('votesPage.viewWatchedVoters'))
      if (filters.new) parts.push(t('votesPage.viewNewOnly'))
      return parts.join(' · ').slice(0, 120)
    },
    promptSaveView () {
      this.$q.dialog({
        title: t('votesPage.saveViewTitle'),
        message: t('votesPage.saveViewMessage'),
        prompt: { model: '', type: 'text' },
        cancel: true,
        persistent: true
      }).onOk(name => {
        const label = String(name || '').trim()
        if (!label) return
        this.savedViews = saveView(this.scopeKey, label, this.filtersToQuery(), this.viewSummary())
        this.$q.notify({ type: 'positive', message: t('votesPage.viewSaved'), position: 'top' })
      })
    },
    loadView (view) {
      this.applyQueryFilters(view.filters)
      this.syncQueryFilters()
      this.$q.notify({ type: 'info', message: t('votesPage.viewLoaded'), position: 'top' })
    },
    deleteView (name) {
      this.savedViews = removeSavedView(this.scopeKey, name)
      this.$q.notify({ type: 'info', message: t('votesPage.viewRemoved'), position: 'top' })
    },
    isWatched (voter) {
      return this.watchedVoters.includes(String(voter || '').trim().replace(/^@/, '').toLowerCase())
    },
    toggleWatch (voter) {
      this.watchedVoters = toggleWatched(this.scopeKey, voter)
      const watched = this.isWatched(voter)
      this.$q.notify({ type: 'info', message: watched ? t('votesPage.voterWatched') : t('votesPage.voterUnwatched'), position: 'top' })
    },
    markSeen () {
      this.lastVisitAt = saveLastVisit(this.scopeKey, this.username, Date.now(), this.kind)
      this.newOnly = false
      this.firstVisit = false
      this.$q.notify({ type: 'positive', message: t('votesPage.markedSeen'), position: 'top' })
    },
    heatStyle (cell) {
      const max = this.voterWeek.maxCount || 0
      const percent = max > 0 ? Math.round((Number(cell.count) / max) * 35) : 0
      return { background: 'color-mix(in srgb, var(--c-primary) ' + percent + '%, transparent)' }
    },
    async loadValuation ({ force = false } = {}) {
      const voters = this.direction === 'given'
        ? [this.username]
        : [...new Set(this.allVotes.map(row => row.voter).filter(Boolean))]
      const requestId = ++this.valuationRequest
      if (!voters.length) {
        this.voterAccounts = {}
        this.valuationError = ''
        this.valuationLoading = false
        return
      }
      this.valuationLoading = true
      try {
        const valuation = await fetchVoteValuation(voters, { force })
        if (requestId !== this.valuationRequest) return
        this.voterAccounts = valuation.accounts
        this.rewardFund = valuation.rewardFund
        this.medianHistory = valuation.medianHistory
        this.valuationError = valuation.rewardFundUnavailable || valuation.priceUnavailable
          ? t('votesPage.valuationUnavailableShort')
          : ''
      } catch (error) {
        if (requestId !== this.valuationRequest) return
        this.valuationError = error?.message || t('votesPage.errorEstimateImpact')
      } finally {
        if (requestId === this.valuationRequest) this.valuationLoading = false
      }
    },
    setDirection (value) {
      this.direction = value === 'given' ? 'given' : 'received'
    },
    relationship (voter) {
      return relationshipFor(voter, this.moderation.context)
    },
    relationshipLabel (voter) {
      const value = this.relationship(voter)
      if (value === 'follows') return t('votesPage.relationshipFollows')
      if (value === 'muted') return t('votesPage.relationshipMuted')
      if (value === 'blacklist') return t('votesPage.relationshipBlacklist')
      if (value === 'followed list') return t('votesPage.relationshipFollowedList')
      if (value === 'followed blacklist') return t('votesPage.relationshipFollowedBlacklist')
      return t('votesPage.relationshipUnknown')
    },
    relativeLabel (comment) {
      return t(comment?.relativeToVote === 'before' ? 'votesPage.beforeTheVote' : 'votesPage.afterTheVote')
    },
    relationshipColor (voter) {
      const value = this.relationship(voter)
      if (value === 'muted') return 'red-9'
      if (value === 'follows') return 'green-9'
      if (value === 'blacklist') return 'orange-9'
      if (value === 'followed list' || value === 'followed blacklist') return 'blue-grey-9'
      return 'grey-8'
    },
    isIgnored (voter) {
      return this.ignoredVoters.includes(String(voter || '').toLowerCase())
    },
    toggleIgnored (voter) {
      if (this.isIgnored(voter)) this.moderation.unignoreVoter(voter)
      else this.moderation.ignoreVoter(voter)
    },
    targetLink (target) {
      return '/@' + String(target || '')
    },
    postLink (row) {
      return row ? '/@' + row.author + '/' + row.permlink : '/'
    },
    voterLink (voter) {
      return '/@' + String(voter || '')
    },
    rowKey (row) {
      return row.index !== null ? 'i:' + row.index : row.trxId + ':' + row.voter
    },
    weightLabel (weight) {
      const percent = Number(weight) / 100
      if (!Number.isFinite(percent)) return '—'
      return (percent > 0 ? '+' : '') + percent.toFixed(1) + '%'
    },
    groupValueLabel (group) {
      const value = Number(group.totalValueUsd)
      if (!(value > 0)) return ''
      return this.moneyLabel(value, { approximate: group.exactCount < group.effectiveCount })
    },
    compactNumber (value) {
      const number = Math.abs(Number(value) || 0)
      if (number >= 1e12) return (number / 1e12).toFixed(1) + 'T'
      if (number >= 1e9) return (number / 1e9).toFixed(1) + 'B'
      if (number >= 1e6) return (number / 1e6).toFixed(1) + 'M'
      if (number >= 1e3) return (number / 1e3).toFixed(1) + 'K'
      return number.toFixed(0)
    },
    timeLabel (value) {
      if (!value) return '—'
      const time = dayjs.utc(value)
      return time.isValid() ? time.fromNow() : value
    }
  }
}
</script>
