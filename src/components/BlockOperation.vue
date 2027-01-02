<template>
  <div class="block-op" :class="{ 'block-op--virtual': virtual }">
    <div class="block-op__row">
      <q-badge :color="opColor" :text-color="opColor === 'amber-9' ? 'black' : undefined" class="block-op__type">{{ type }}</q-badge>

      <div class="block-op__summary">
        <template v-if="type === 'vote'">
          <q-avatar size="20px"><q-img :src="avatarUrl(opData.voter)" :alt="$t('blockOperation.avatarAlt', { user: opData.voter })" /></q-avatar>
          <router-link :to="'/@' + opData.voter" class="text-bold">@{{ opData.voter }}</router-link>
          {{ $t('blockOperation.voted') }} <q-badge :color="opData.weight < 0 ? 'red' : 'green'" class="block-op__weight">{{ (opData.weight || 0) / 100 }}%</q-badge>
          {{ $t('blockOperation.on') }} <router-link :to="postLink(opData.author, opData.permlink)">@{{ opData.author }}/{{ opData.permlink }}</router-link>
        </template>

        <template v-else-if="type === 'comment'">
          <q-avatar size="20px"><q-img :src="avatarUrl(opData.author)" :alt="$t('blockOperation.avatarAlt', { user: opData.author })" /></q-avatar>
          <router-link :to="'/@' + opData.author" class="text-bold">@{{ opData.author }}</router-link>
          <template v-if="!opData.parent_author">
            {{ $t('blockOperation.published') }} <router-link :to="postLink(opData.author, opData.permlink)">{{ opData.title || opData.permlink }}</router-link>
          </template>
          <template v-else>
            {{ $t('blockOperation.repliedTo') }} <router-link :to="postLink(opData.parent_author, opData.parent_permlink)">@{{ opData.parent_author }}/{{ opData.parent_permlink }}</router-link>
          </template>
        </template>

        <template v-else-if="type === 'transfer'">
          <router-link :to="'/@' + opData.from" class="text-bold">@{{ opData.from }}</router-link>
          {{ $t('blockOperation.sent') }} <q-badge color="teal" class="block-op__amount">{{ opData.amount }}</q-badge>
          {{ $t('blockOperation.to') }} <router-link :to="'/@' + opData.to" class="text-bold">@{{ opData.to }}</router-link>
          <span v-if="opData.memo" class="block-op__muted">
            <template v-if="transferLightning">
              · <q-badge color="amber-9" text-color="black">⚡ Lightning</q-badge>
              {{ transferLightningLabel }}
            </template>
            <template v-else>· {{ $t('blockOperation.memo', { memo: truncate(opData.memo, 90) }) }}</template>
          </span>
        </template>

        <template v-else-if="type === 'transfer_to_vesting'">
          <router-link :to="'/@' + opData.from" class="text-bold">@{{ opData.from }}</router-link>
          {{ $t('blockOperation.poweredUp') }} <q-badge color="teal" class="block-op__amount">{{ opData.amount }}</q-badge>
          <span v-if="opData.to && opData.to !== opData.from">{{ $t('blockOperation.to') }} <router-link :to="'/@' + opData.to">@{{ opData.to }}</router-link></span>
        </template>

        <template v-else-if="type === 'withdraw_vesting'">
          <router-link :to="'/@' + opData.account" class="text-bold">@{{ opData.account }}</router-link>
          {{ $t('blockOperation.startedPoweringDown') }} <q-badge color="orange" class="block-op__amount">{{ opData.vesting_shares }}</q-badge>
        </template>

        <template v-else-if="type === 'custom_json'">
          <template v-if="rcDelegation">
            <router-link :to="'/@' + rcDelegation.from" class="text-bold">@{{ rcDelegation.from }}</router-link>
            {{ $t('blockOperation.delegated') }} <q-badge color="teal">{{ formatRc(rcDelegation.maxRc) }}</q-badge>
            {{ $t('blockOperation.to') }}
            <template v-for="(delegatee, index) in rcDelegation.delegatees" :key="delegatee">
              <span v-if="index > 0">, </span><router-link :to="'/@' + delegatee">@{{ delegatee }}</router-link>
            </template>
          </template>
          <template v-else-if="keepsats">
            <q-badge color="amber-9" text-color="black">⚡ {{ keepsats.notification ? $t('blockOperation.v4vappNotice') : 'Keepsats' }}</q-badge>
            <span class="block-op__muted">{{ keepsatsLabel }}</span>
            <q-badge v-if="keepsats.sats" color="amber-9" text-color="black" class="block-op__amount">{{ formatSats(keepsats.sats) }}</q-badge>
            <span v-if="keepsats.from" class="block-op__muted">· {{ $t('blockOperation.from') }}</span>
            <router-link v-if="keepsats.from" :to="'/@' + keepsats.from">@{{ keepsats.from }}</router-link>
            <template v-if="keepsats.to && !keepsats.notification">
              <span class="block-op__muted">{{ $t('blockOperation.to') }}</span>
              <router-link :to="'/@' + keepsats.to">@{{ keepsats.to }}</router-link>
            </template>
            <span v-if="keepsats.parentId" class="block-op__muted">· {{ $t('blockOperation.ref', { id: keepsats.parentId }) }}</span>
            <span v-if="keepsats.notification && keepsats.memo" class="block-op__muted">· {{ truncate(keepsats.memo, 100) }}</span>
          </template>
          <template v-else-if="nftDecoded">
            <div class="block-op__nft">
              <div class="block-op__nft-head">
                <q-badge color="blue-grey-9" class="block-op__amount">NFT</q-badge>
                <span v-if="nftSigner" class="block-op__muted">
                  {{ $t('blockOperation.by') }} <router-link :to="'/@' + nftSigner">@{{ nftSigner }}</router-link>
                </span>
                <q-badge
                  v-if="nftAuth"
                  :color="nftAuth.color"
                  :title="nftAuth.kind === 'active' ? $t('blockOperation.nftAuthActiveTitle') : $t('blockOperation.nftAuthPostingTitle')"
                >
                  {{ nftAuth.kind === 'active' ? $t('blockOperation.nftAuthActive') : $t('blockOperation.nftAuthPosting') }}
                </q-badge>
              </div>

              <div v-if="!nftDecoded.ok" class="block-op__nft-error">
                <q-icon name="warning_amber" size="16px" aria-hidden="true" />
                <span>{{ nftDecoded.error || $t('blockOperation.invalidNftJson') }}</span>
              </div>
              <div v-else-if="!nftDecoded.actions.length" class="block-op__nft-error block-op__muted">
                {{ $t('blockOperation.noNftActions') }}
              </div>
              <ul v-else class="block-op__nft-actions">
                <li
                  v-for="(action, index) in nftDecoded.actions"
                  :key="index"
                  class="block-op__nft-action"
                >
                  <q-badge color="deep-purple" class="block-op__nft-action-name">{{ action.action }}</q-badge>
                  <span class="block-op__nft-desc">{{ describeNftAction(action) }}</span>
                  <router-link
                    v-if="nftCollectionLink(action)"
                    :to="nftCollectionLink(action)"
                    class="block-op__nft-collection"
                  >
                    {{ nftCollectionLabel(action) }}
                  </router-link>
                  <span v-if="action.ids.length" class="block-op__nft-ids">
                    <code
                      v-for="id in visibleNftIds(action)"
                      :key="id"
                      :title="id"
                    >{{ truncate(id, 20) }}</code>
                    <span v-if="extraNftIdCount(action)" class="block-op__muted">
                      +{{ $t('blockOperation.moreCount', { count: extraNftIdCount(action) }) }}
                    </span>
                  </span>
                  <q-badge
                    v-if="action.soulbound"
                    color="deep-purple"
                    outline
                    :title="$t('blockOperation.soulboundTitle')"
                  >{{ $t('blockOperation.soulbound') }}</q-badge>
                  <q-badge
                    v-if="action.action === 'transfer' && action.to === 'null'"
                    color="red-9"
                    :title="$t('blockOperation.burnTitle')"
                  >{{ $t('blockOperation.burn') }}</q-badge>
                  <span v-if="action.tags.length" class="block-op__nft-tags">
                    <q-badge
                      v-for="tag in action.tags"
                      :key="tag"
                      color="blue-grey-8"
                      outline
                    >{{ truncate(tag, 16) }}</q-badge>
                  </span>
                </li>
              </ul>
            </div>
          </template>
          <template v-else>
            <span class="block-op__muted">{{ $t('blockOperation.customJson') }}</span>
            <q-badge color="blue-grey-9" class="block-op__amount">{{ opData.id || $t('blockOperation.unknownId') }}</q-badge>
            <span v-if="firstAuth">{{ $t('blockOperation.by') }} <router-link :to="'/@' + firstAuth">@{{ firstAuth }}</router-link></span>
            <span class="block-op__muted">· {{ $t('blockOperation.openJsonForPayload') }}</span>
          </template>
        </template>

        <template v-else-if="type === 'claim_reward_balance'">
          <router-link :to="'/@' + opData.account" class="text-bold">@{{ opData.account }}</router-link>
          {{ $t('blockOperation.claimedRewards') }}
          <q-badge v-if="opData.reward_hive && opData.reward_hive !== '0.000 HIVE'" color="green">{{ opData.reward_hive }}</q-badge>
          <q-badge v-if="opData.reward_hbd && opData.reward_hbd !== '0.000 HBD'" color="green">{{ opData.reward_hbd }}</q-badge>
          <q-badge v-if="opData.reward_vests && opData.reward_vests !== '0.000 VESTS'" color="teal">{{ opData.reward_vests }}</q-badge>
        </template>

        <template v-else-if="type === 'account_update' || type === 'account_update2'">
          <router-link :to="'/@' + (opData.account || opData.owner)" class="text-bold">@{{ opData.account || opData.owner }}</router-link>
          {{ $t('blockOperation.updatedAccountMetadata') }}
        </template>

        <template v-else-if="type === 'account_create' || type === 'create_claimed_account'">
          <router-link :to="'/@' + opData.creator" class="text-bold">@{{ opData.creator }}</router-link>
          {{ $t('blockOperation.created') }} <router-link :to="'/@' + opData.new_account_name">@{{ opData.new_account_name }}</router-link>
        </template>

        <template v-else-if="type === 'limit_order_create'">
          <router-link :to="'/@' + opData.owner" class="text-bold">@{{ opData.owner }}</router-link>
          {{ $t('blockOperation.createdOrderSelling') }} <q-badge color="orange">{{ opData.amount_to_sell }}</q-badge>
          {{ $t('blockOperation.for') }} <q-badge color="orange">{{ opData.min_to_receive }}</q-badge>
        </template>

        <template v-else-if="type === 'limit_order_cancel'">
          <router-link :to="'/@' + opData.owner" class="text-bold">@{{ opData.owner }}</router-link>
          {{ $t('blockOperation.cancelledOrder') }} <q-badge color="orange">#{{ opData.orderid }}</q-badge>
        </template>

        <template v-else-if="type === 'fill_order'">
          <router-link :to="'/@' + opData.current_owner" class="text-bold">@{{ opData.current_owner }}</router-link>
          {{ $t('blockOperation.filledOrderFrom') }} <router-link :to="'/@' + opData.open_owner">@{{ opData.open_owner }}</router-link>
          · {{ $t('blockOperation.paid') }} <q-badge color="orange">{{ opData.current_pays }}</q-badge> {{ $t('blockOperation.for') }} <q-badge color="orange">{{ opData.open_pays }}</q-badge>
        </template>

        <template v-else-if="type === 'convert'">
          <router-link :to="'/@' + opData.owner" class="text-bold">@{{ opData.owner }}</router-link>
          {{ $t('blockOperation.startedConversion') }} <q-badge color="orange">{{ opData.amount }}</q-badge>
        </template>

        <template v-else-if="type === 'collateralized_convert'">
          <router-link :to="'/@' + opData.owner" class="text-bold">@{{ opData.owner }}</router-link>
          {{ $t('blockOperation.startedCollateralizedConversion') }} <q-badge color="orange">{{ opData.amount }}</q-badge>
        </template>

        <template v-else-if="type === 'feed_publish'">
          <router-link :to="'/@' + opData.publisher" class="text-bold">@{{ opData.publisher }}</router-link>
          {{ $t('blockOperation.publishedPriceFeed') }} <q-badge color="purple">{{ opData.exchange_rate?.base }} / {{ opData.exchange_rate?.quote }}</q-badge>
        </template>

        <template v-else-if="type === 'comment_options'">
          <router-link :to="'/@' + opData.author" class="text-bold">@{{ opData.author }}</router-link>
          {{ $t('blockOperation.setOptionsFor') }} <router-link :to="postLink(opData.author, opData.permlink)">{{ opData.permlink }}</router-link>
        </template>

        <template v-else-if="type === 'delegate_vesting_shares'">
          <router-link :to="'/@' + opData.delegator" class="text-bold">@{{ opData.delegator }}</router-link>
          {{ $t('blockOperation.delegated') }} <q-badge color="teal">{{ opData.vesting_shares }}</q-badge>
          {{ $t('blockOperation.to') }} <router-link :to="'/@' + opData.delegatee">@{{ opData.delegatee }}</router-link>
        </template>

        <template v-else-if="type === 'delegate_rc'">
          <router-link :to="'/@' + rcDelegation.from" class="text-bold">@{{ rcDelegation.from }}</router-link>
          {{ $t('blockOperation.delegated') }} <q-badge color="teal">{{ formatRc(rcDelegation.maxRc) }}</q-badge>
          {{ $t('blockOperation.to') }}
          <template v-for="(delegatee, index) in rcDelegation.delegatees" :key="delegatee">
            <span v-if="index > 0">, </span><router-link :to="'/@' + delegatee">@{{ delegatee }}</router-link>
          </template>
        </template>

        <template v-else-if="type === 'account_witness_vote'">
          <router-link :to="'/@' + opData.account" class="text-bold">@{{ opData.account }}</router-link>
          {{ opData.approve ? $t('blockOperation.votedFor') : $t('blockOperation.removedVoteFor') }}
          {{ $t('blockOperation.witness') }} <router-link :to="'/@' + opData.witness">@{{ opData.witness }}</router-link>
        </template>

        <template v-else-if="type === 'account_witness_proxy'">
          <router-link :to="'/@' + opData.account" class="text-bold">@{{ opData.account }}</router-link>
          {{ $t('blockOperation.setWitnessProxyTo') }} <router-link :to="'/@' + opData.proxy">@{{ opData.proxy }}</router-link>
        </template>

        <template v-else-if="type === 'transfer_to_savings' || type === 'transfer_from_savings'">
          <router-link :to="'/@' + opData.from" class="text-bold">@{{ opData.from }}</router-link>
          {{ $t('blockOperation.moved') }} <q-badge color="teal">{{ opData.amount }}</q-badge>
          {{ type === 'transfer_to_savings' ? $t('blockOperation.intoSavings') : $t('blockOperation.outOfSavings') }}
        </template>

        <template v-else-if="type === 'interest'">
          <router-link :to="'/@' + opData.owner" class="text-bold">@{{ opData.owner }}</router-link>
          {{ $t('blockOperation.earned') }} <q-badge color="green">{{ opData.interest }}</q-badge> {{ $t('blockOperation.savingsInterest') }}
        </template>

        <template v-else-if="type === 'author_reward' || type === 'curation_reward' || type === 'comment_reward'">
          <router-link :to="'/@' + (opData.author || opData.curator || opData.account || opData.owner)" class="text-bold">@{{ opData.author || opData.curator || opData.account || opData.owner }}</router-link>
          {{ $t('blockOperation.receivedA', { operation: type.replace('_', ' ') }) }}
        </template>

        <template v-else-if="type === 'create_proposal'">
          <router-link :to="'/@' + opData.creator" class="text-bold">@{{ opData.creator }}</router-link>
          {{ $t('blockOperation.createdProposal') }} <router-link :to="'/proposals/' + opData.proposal_id">#{{ opData.proposal_id }}</router-link>
          {{ $t('blockOperation.for') }} <q-badge color="purple">{{ opData.daily_pay }}</q-badge>
        </template>

        <template v-else-if="type === 'update_proposal_votes'">
          <router-link :to="'/@' + opData.voter" class="text-bold">@{{ opData.voter }}</router-link>
          {{ opData.approve ? $t('blockOperation.supported') : $t('blockOperation.removedSupportFor') }}
          {{ (opData.proposal_ids || []).length !== 1 ? $t('blockOperation.proposals') : $t('blockOperation.proposal') }}
          <q-badge v-for="id in opData.proposal_ids" :key="id" color="purple">#{{ id }}</q-badge>
        </template>

        <template v-else-if="type === 'proposal_pay'">
          {{ $t('blockOperation.proposal') }} <router-link :to="'/proposals/' + opData.proposal_id">#{{ opData.proposal_id }}</router-link>
          {{ $t('blockOperation.paid') }} <q-badge color="green">{{ opData.payment }}</q-badge>
          {{ $t('blockOperation.to') }} <router-link :to="'/@' + opData.receiver">@{{ opData.receiver }}</router-link>
        </template>

        <template v-else-if="type === 'witness_set_properties'">
          <router-link :to="'/@' + opData.owner" class="text-bold">@{{ opData.owner }}</router-link>
          {{ $t('blockOperation.updatedWitnessProperties') }}
        </template>

        <template v-else-if="type === 'effective_comment_vote'">
          <q-avatar size="20px"><q-img :src="avatarUrl(opData.voter)" :alt="$t('blockOperation.avatarAlt', { user: opData.voter })" /></q-avatar>
          <router-link :to="'/@' + opData.voter" class="text-bold">@{{ opData.voter }}</router-link>
          {{ $t('blockOperation.voteCountedOn') }} <router-link :to="postLink(opData.author, opData.permlink)">@{{ opData.author }}/{{ opData.permlink }}</router-link>
          <q-badge v-if="opData.pending_payout" color="green" class="block-op__amount">{{ opData.pending_payout }}</q-badge>
        </template>

        <template v-else-if="type === 'limit_order_cancelled'">
          <router-link :to="'/@' + opData.seller" class="text-bold">@{{ opData.seller }}</router-link>
          {{ $t('blockOperation.order') }} <q-badge color="orange">#{{ opData.orderid }}</q-badge> {{ $t('blockOperation.wasCancelled') }}
          <span class="block-op__muted">· {{ $t('blockOperation.returned', { amount: opData.amount_back }) }}</span>
        </template>

        <template v-else-if="type === 'comment_payout_update'">
          <router-link :to="'/@' + opData.author" class="text-bold">@{{ opData.author }}</router-link>
          {{ $t('blockOperation.postPaidOut') }}
          <router-link :to="postLink(opData.author, opData.permlink)">{{ opData.permlink }}</router-link>
        </template>

        <template v-else-if="type === 'comment_benefactor_reward'">
          <router-link :to="'/@' + opData.benefactor" class="text-bold">@{{ opData.benefactor }}</router-link>
          {{ $t('blockOperation.earnedBenefactorReward') }}
          <router-link :to="postLink(opData.author, opData.permlink)">@{{ opData.author }}/{{ opData.permlink }}</router-link>
          <q-badge v-if="opData.hive_payout && opData.hive_payout !== '0.000 HIVE'" color="green">{{ opData.hive_payout }}</q-badge>
          <q-badge v-if="opData.hbd_payout && opData.hbd_payout !== '0.000 HBD'" color="green">{{ opData.hbd_payout }}</q-badge>
          <q-badge v-if="opData.vests_payout && opData.vests_payout !== '0.000000 VESTS'" color="teal">{{ opData.vests_payout }}</q-badge>
        </template>

        <template v-else-if="type === 'return_vesting_delegation'">
          <router-link :to="'/@' + opData.account" class="text-bold">@{{ opData.account }}</router-link>
          {{ $t('blockOperation.receivedDelegation') }} <q-badge color="teal">{{ opData.vesting_shares }}</q-badge>
        </template>

        <template v-else-if="type === 'producer_reward'">
          {{ $t('blockOperation.witness') }} <router-link :to="'/@' + opData.producer" class="text-bold">@{{ opData.producer }}</router-link>
          {{ $t('blockOperation.earned') }} <q-badge color="indigo">{{ opData.vesting_shares }}</q-badge>
        </template>

        <template v-else-if="type === 'fill_convert_request'">
          <router-link :to="'/@' + opData.owner" class="text-bold">@{{ opData.owner }}</router-link>
          {{ $t('blockOperation.converted') }} <q-badge color="orange">{{ opData.amount_in }}</q-badge>
          {{ $t('blockOperation.into') }} <q-badge color="orange">{{ opData.amount_out }}</q-badge>
        </template>

        <template v-else-if="type === 'fill_vesting_withdraw'">
          <router-link :to="'/@' + opData.from_account" class="text-bold">@{{ opData.from_account }}</router-link>
          {{ $t('blockOperation.poweredDown') }} <q-badge color="orange">{{ opData.withdrawn }}</q-badge>
          <span v-if="opData.to_account && opData.to_account !== opData.from_account">{{ $t('blockOperation.to') }} <router-link :to="'/@' + opData.to_account">@{{ opData.to_account }}</router-link></span>
          <span class="block-op__muted">· {{ $t('blockOperation.received', { amount: opData.deposited }) }}</span>
        </template>

        <template v-else-if="type === 'fill_transfer_from_savings'">
          <router-link :to="'/@' + opData.from" class="text-bold">@{{ opData.from }}</router-link>
          {{ $t('blockOperation.sent') }} <q-badge color="teal">{{ opData.amount }}</q-badge>
          {{ $t('blockOperation.fromSavingsTo') }} <router-link :to="'/@' + opData.to">@{{ opData.to }}</router-link>
        </template>

        <template v-else-if="type === 'fill_collateralized_convert_request'">
          <router-link :to="'/@' + opData.owner" class="text-bold">@{{ opData.owner }}</router-link>
          {{ $t('blockOperation.converted') }} <q-badge color="orange">{{ opData.amount_in }}</q-badge>
          {{ $t('blockOperation.into') }} <q-badge color="orange">{{ opData.amount_out }}</q-badge>
        </template>

        <template v-else-if="type === 'liquidity_reward'">
          <router-link :to="'/@' + opData.owner" class="text-bold">@{{ opData.owner }}</router-link>
          {{ $t('blockOperation.earnedLiquidityReward') }} <q-badge color="green">{{ opData.payout }}</q-badge>
        </template>

        <template v-else-if="type === 'dhf_funding'">
          {{ $t('blockOperation.dhfReceived') }} <q-badge color="purple">{{ opData.additional_funds }}</q-badge>
          {{ $t('blockOperation.into') }} <router-link :to="'/@' + opData.treasury">@{{ opData.treasury }}</router-link>
        </template>

        <template v-else>
          <span class="block-op__muted">{{ $t('blockOperation.unknownOperation', { type: humanType }) }}</span>
          <span class="block-op__muted">· {{ $t('blockOperation.openJsonForDetails') }}</span>
        </template>
      </div>

      <q-btn
        flat
        dense
        round
        size="sm"
        :icon="showJson ? 'code_off' : 'data_object'"
        :aria-label="$t('blockOperation.toggleJsonFor', { type })"
        :title="$t('blockOperation.toggleJson')"
        class="block-op__json-toggle"
        @click="showJson = !showJson"
      />
    </div>

    <div v-if="showJson" class="block-op__json">
      <json-viewer :data="opData" :deep="1" :showLength="true" />
    </div>
  </div>
</template>

<script>
import { defineAsyncComponent } from 'vue'
import { formatNumber, t } from 'src/i18n'
import { cleanV4vappMemo, formatSats, parseV4vappMemo } from 'src/services/lightning'
import { describeKeepsatsCustomJson, parseKeepsatsCustomJson } from 'src/services/keepsats'
import { hiveAvatarUrl } from 'src/utils/avatar'
import { parseRcDelegationOperation } from 'src/services/rcDelegation'
import {
  decodeNftCustomJson,
  describeNftAction,
  nftTypePath,
  splitNftSymbol
} from 'src/services/hive/nftProtocol'
const jsonViewer = defineAsyncComponent(() => import('components/JsonViewer.vue'))

const MAX_NFT_IDS = 3

const COLORS = {
  vote: 'green',
  effective_comment_vote: 'green',
  comment: 'cyan',
  comment_payout_update: 'green',
  comment_benefactor_reward: 'green',
  return_vesting_delegation: 'teal',
  producer_reward: 'indigo',
  fill_convert_request: 'orange',
  fill_vesting_withdraw: 'orange',
  fill_transfer_from_savings: 'teal',
  fill_collateralized_convert_request: 'orange',
  liquidity_reward: 'green',
  dhf_funding: 'purple',
  transfer: 'teal',
  transfer_to_vesting: 'teal',
  withdraw_vesting: 'orange',
  custom_json: 'blue-grey-9',
  claim_reward_balance: 'green',
  account_update: 'red',
  account_update2: 'red',
  account_create: 'light-blue',
  create_claimed_account: 'light-blue',
  limit_order_create: 'orange',
  limit_order_cancel: 'orange',
  limit_order_cancelled: 'orange',
  fill_order: 'orange',
  convert: 'orange',
  collateralized_convert: 'orange',
  feed_publish: 'purple',
  comment_options: 'blue-grey-9',
  delegate_vesting_shares: 'teal',
  delegate_rc: 'teal',
  account_witness_vote: 'green',
  account_witness_proxy: 'indigo',
  transfer_to_savings: 'teal',
  transfer_from_savings: 'teal',
  interest: 'green',
  author_reward: 'green',
  curation_reward: 'green',
  comment_reward: 'green',
  create_proposal: 'purple',
  update_proposal_votes: 'purple',
  proposal_pay: 'green',
  witness_set_properties: 'deep-purple'
}

export default {
  name: 'block-operation',
  components: { jsonViewer },
  props: {
    operation: { type: Object, required: true },
    virtual: { type: Boolean, default: false }
  },
  data () {
    return { showJson: false }
  },
  computed: {
    type () {
      return this.operation?.op?.[0] || 'operation'
    },
    opData () {
      return this.operation?.op?.[1] || {}
    },
    opColor () {
      if (this.keepsats || this.transferLightning) return 'amber-9'
      if (this.type === 'custom_json' && this.opData.id === 'v4vapp_transfer') return 'amber-9'
      if (this.type === 'custom_json' && this.opData.id === 'v4vapp_notification') return 'orange-9'
      return COLORS[this.type] || 'grey'
    },
    keepsats () {
      return this.type === 'custom_json' ? parseKeepsatsCustomJson(this.opData) : null
    },
    keepsatsLabel () {
      return this.keepsats ? describeKeepsatsCustomJson(this.opData) : ''
    },
    transferLightning () {
      if (this.type !== 'transfer') return null
      const memo = String(this.opData.memo || '')
      if (!memo) return null
      const parsed = parseV4vappMemo(memo)
      if (parsed) return parsed
      if (/lnbc[0-9a-z]+/i.test(memo)) return { kind: 'payment', invoice: true, raw: memo }
      return null
    },
    transferLightningLabel () {
      const parsed = this.transferLightning
      if (!parsed) return ''
      if (parsed.invoice) return t('blockOperation.lightningInvoicePayment')
      return cleanV4vappMemo(parsed.raw || this.opData.memo)
    },
    humanType () {
      return this.type.replace(/_/g, ' ')
    },
    firstAuth () {
      return this.opData?.required_posting_auths?.[0] || this.opData?.required_auths?.[0] || null
    },
    rcDelegation () {
      if (this.type !== 'delegate_rc' && this.type !== 'custom_json') return null
      return parseRcDelegationOperation([this.type, this.opData], this.firstAuth)
    },
    nftDecoded () {
      if (this.type !== 'custom_json' || this.opData?.id !== 'NFT') return null
      return decodeNftCustomJson(this.opData)
    },
    nftSigner () {
      if (!this.nftDecoded) return null
      const active = Array.isArray(this.opData?.required_auths) ? this.opData.required_auths[0] : null
      if (active) return active
      const posting = Array.isArray(this.opData?.required_posting_auths) ? this.opData.required_posting_auths[0] : null
      return posting || null
    },
    nftAuth () {
      if (!this.nftDecoded) return null
      const active = Array.isArray(this.opData?.required_auths)
        ? this.opData.required_auths.filter(Boolean)
        : []
      if (active.length) return { kind: 'active', color: 'deep-orange' }
      const posting = Array.isArray(this.opData?.required_posting_auths)
        ? this.opData.required_posting_auths.filter(Boolean)
        : []
      if (posting.length) return { kind: 'posting', color: 'blue-grey-9' }
      return null
    }
  },
  methods: {
    formatSats,
    describeNftAction,
    nftCollectionLink (action) {
      if (!action) return null
      const parts = splitNftSymbol(action.symbol)
      const creator = action.creator || parts.creator
      const symbol = action.tokenSymbol || parts.symbol
      if (!creator || !symbol) return null
      return nftTypePath(creator, symbol)
    },
    nftCollectionLabel (action) {
      if (!action) return ''
      if (action.creator && action.tokenSymbol) return action.creator + '/' + action.tokenSymbol
      return action.symbol || ''
    },
    visibleNftIds (action) {
      return Array.isArray(action?.ids) ? action.ids.slice(0, MAX_NFT_IDS) : []
    },
    extraNftIdCount (action) {
      return Array.isArray(action?.ids) ? Math.max(0, action.ids.length - MAX_NFT_IDS) : 0
    },
    formatRc (value) {
      const amount = Number(value)
      if (!Number.isFinite(amount) || amount <= 0) return 'RC'
      return formatNumber(amount) + ' RC'
    },
    truncate (value, max = 100) {
      const text = String(value || '')
      return text.length > max ? text.slice(0, max - 1) + '…' : text
    },
    avatarUrl (user) {
      return hiveAvatarUrl(user)
    },
    postLink (author, permlink) {
      return '/@' + author + '/' + permlink
    }
  }
}
</script>

<style scoped>
.block-op {
  padding: 0.55rem 0;
  border-top: 1px solid var(--border-subtle);
}

.block-op:first-child {
  border-top: 0;
}

.block-op--virtual {
  padding-left: 0.5rem;
  border-left: 2px solid color-mix(in srgb, var(--c-positive) 35%, transparent);
}

.block-op__row {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  min-width: 0;
}

.block-op__type {
  flex: none;
  max-width: 11rem;
  overflow: hidden;
  text-overflow: ellipsis;
  font-family: monospace;
  font-size: var(--fs-2xs);
}

.block-op__weight,
.block-op__amount {
  font-family: monospace;
  font-size: var(--fs-2xs);
}

.block-op__summary {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.25rem 0.35rem;
  line-height: 1.45;
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
}

.block-op__summary a {
  font-weight: 500;
}

.block-op__muted {
  color: var(--c-text-subtle);
}

.block-op__json-toggle {
  flex: none;
  color: var(--c-text-subtle);
}

.block-op__json {
  margin: 0.5rem 0 0.25rem 0.5rem;
  padding: 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-shadow) 18%, transparent);
  overflow-x: auto;
}

.block-op__nft {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  width: 100%;
  min-width: 0;
}

.block-op__nft-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.25rem 0.4rem;
}

.block-op__nft-actions {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.block-op__nft-action {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.3rem 0.4rem;
  min-width: 0;
  padding: 0.3rem 0.45rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.block-op__nft-action-name {
  font-family: monospace;
  font-size: var(--fs-2xs);
}

.block-op__nft-desc {
  min-width: 0;
  color: var(--c-text-soft);
  overflow-wrap: anywhere;
}

.block-op__nft-collection {
  font-family: monospace;
  font-size: var(--fs-2xs);
}

.block-op__nft-ids,
.block-op__nft-tags {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem;
}

.block-op__nft-ids code {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}

.block-op__nft-error {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

@media (max-width: 599px) {
  .block-op__row {
    gap: 0.35rem;
  }

  .block-op__type {
    max-width: 6.5rem;
    font-size: var(--fs-2xs);
  }

  .block-op__summary {
    font-size: var(--fs-xs);
  }
}
</style>
