<template>
  <q-page class="payout-page">
    <div class="payout-shell">
      <header class="payout-head">
        <p class="payout-eyebrow">{{ $t('payoutStudio.eyebrow') }}</p>
        <h1>{{ $t('nav.links.payoutStudio.title') }}</h1>
        <p class="payout-lede">
          {{ $t('payoutStudio.lede') }}
        </p>
      </header>

      <q-banner rounded class="payout-warning" role="note">
        <template #avatar>
          <q-icon name="info" />
        </template>
        <strong>{{ $t('payoutStudio.noTaxTitle') }}</strong>
        {{ $t('payoutStudio.noTaxBody') }}
      </q-banner>

      <section class="payout-card" aria-labelledby="payout-splits-title">
        <div class="payout-card__head">
          <h2 id="payout-splits-title">{{ $t('payoutStudio.splitsTitle') }}</h2>
          <p class="payout-hint">
            {{ $t(owner ? 'payoutStudio.splitsHintOwner' : 'payoutStudio.splitsHintDevice', { owner }) }}
          </p>
        </div>

        <div v-if="presets.length" class="payout-presets" role="group" :aria-label="$t('payoutStudio.presetsAria')">
          <div v-for="preset in presets" :key="preset.id" class="payout-preset">
            <span class="payout-preset__name">{{ preset.name }}</span>
            <span class="payout-preset__meta">{{ $t('payoutStudio.collaboratorCount', { count: preset.splits.length }) }}</span>
            <q-btn
              flat
              dense
              no-caps
              icon="edit"
              :label="editingPresetId === preset.id ? $t('recipesPage.editing') : $t('frontPage.edit')"
              @click="editPreset(preset.id)"
            />
            <q-btn
              flat
              dense
              no-caps
              icon="delete"
              :label="$t('recipesPage.delete')"
              @click="removePreset(preset.id)"
            />
          </div>
        </div>
        <p v-else class="payout-empty">{{ $t('payoutStudio.presetsEmpty') }}</p>

        <div class="payout-preset-bar">
          <q-input
            v-model="presetName"
            dense
            outlined
            :label="$t('payoutStudio.presetNameLabel')"
            maxlength="60"
            class="payout-preset-name"
          />
          <q-btn
            unelevated
            no-caps
            color="primary"
            icon="save"
            :label="editingPresetId ? $t('payoutStudio.updatePreset') : $t('payoutStudio.savePreset')"
            @click="saveCurrentPreset"
          />
          <q-btn
            v-if="editingPresetId"
            flat
            no-caps
            icon="add"
            :label="$t('payoutStudio.newPreset')"
            @click="startNewPreset"
          />
        </div>

        <div class="payout-splits">
          <div v-for="(split, index) in splits" :key="index" class="payout-split-row">
            <q-input
              v-model="split.account"
              dense
              outlined
              :label="$t('searchPage.hiveAccount')"
              maxlength="16"
              class="payout-split-account"
            />
            <q-input
              v-model="split.percent"
              dense
              outlined
              type="number"
              :label="$t('payoutStudio.percentLabel')"
              min="0"
              max="100"
              step="0.001"
              class="payout-split-percent"
            />
            <q-input
              v-model="split.role"
              dense
              outlined
              :label="$t('payoutStudio.roleOptional')"
              maxlength="32"
              class="payout-split-role"
            />
            <q-btn
              flat
              dense
              no-caps
              icon="delete"
              :label="$t('common.remove')"
              :disable="splits.length <= 1"
              @click="removeCollaborator(index)"
            />
          </div>
        </div>

        <div class="payout-splits__foot">
          <q-btn
            outline
            no-caps
            icon="person_add"
            :label="$t('payoutStudio.addCollaborator')"
            :disable="splits.length >= maxCollaborators"
            @click="addCollaborator"
          />
          <span class="payout-total" :class="{ 'payout-total--bad': !splitValidation.valid }">
            {{ $t('payoutStudio.totalPercent', { total: splitValidation.total }) }}
          </span>
        </div>

        <div v-if="splitValidation.errors.length" class="payout-errors" role="alert">
          <ul class="payout-error-list">
            <li v-for="error in splitValidation.errors" :key="error">{{ error }}</li>
          </ul>
        </div>
      </section>

      <section class="payout-card" aria-labelledby="payout-preview-title">
        <div class="payout-card__head">
          <h2 id="payout-preview-title">{{ $t('payoutStudio.previewTitle') }}</h2>
          <p class="payout-hint">
            {{ $t('payoutStudio.previewHint') }}
          </p>
        </div>

        <div class="payout-preview-controls">
          <q-input
            v-model="payoutAmount"
            dense
            outlined
            :label="$t('payoutStudio.payoutAmountLabel')"
            inputmode="decimal"
            class="payout-amount"
          />
          <q-select
            v-model="payoutAsset"
            :options="previewAssets"
            dense
            outlined
            emit-value
            map-options
            :label="$t('basisPage.asset')"
            class="payout-asset"
          />
        </div>

        <p v-if="!previewResult.ok" class="payout-errors" role="alert">{{ previewResult.error }}</p>
        <template v-else>
          <p class="payout-preview-total">
            <strong>{{ previewResult.totalText }} {{ previewResult.asset }}</strong>
            {{ $t('payoutStudio.previewAllocated', { count: previewResult.shares.length }) }}
            <span v-if="previewResult.remainderUnits !== '0'">
              {{ $t('payoutStudio.previewRemainder', { amount: previewResult.remainderText, asset: previewResult.asset }) }}
            </span>
          </p>
          <div class="payout-table-wrap">
            <table class="payout-table">
              <thead>
                <tr>
                  <th scope="col">{{ $t('payoutStudio.collaborator') }}</th>
                  <th scope="col">{{ $t('passkeyApprovals.roleLabel') }}</th>
                  <th scope="col">{{ $t('payoutStudio.split') }}</th>
                  <th scope="col">{{ $t('subscriptionsPage.colAmount') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="share in previewResult.shares" :key="share.account">
                  <td>
                    @{{ share.account }}
                    <span
                      v-if="previewResult.remainderAccounts.includes(share.account)"
                      class="payout-tag"
                    >{{ $t('payoutStudio.remainderUnit') }}</span>
                  </td>
                  <td>{{ share.role || '—' }}</td>
                  <td>{{ share.percent }}%</td>
                  <td>{{ share.amountText }} {{ share.asset }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="payout-hint">
            {{ $t('payoutStudio.noTaxPreviewHint', { asset: previewResult.asset }) }}
          </p>
        </template>
      </section>

      <section class="payout-card" aria-labelledby="payout-settlement-title">
        <div class="payout-card__head">
          <h2 id="payout-settlement-title">{{ $t('payoutStudio.settlementTitle') }}</h2>
          <p class="payout-hint">
            {{ $t('payoutStudio.settlementHint') }}
          </p>
        </div>

        <div class="payout-row-actions">
          <q-btn outline no-caps icon="add" :label="$t('payoutStudio.addPostRow')" @click="addPayoutRow" />
          <q-btn outline no-caps icon="save" :label="$t('payoutStudio.saveRows')" @click="saveCurrentRows" />
          <q-btn outline no-caps icon="folder_open" :label="$t('payoutStudio.loadSavedRows')" @click="loadSavedRows" />
          <q-btn
            v-if="owner"
            outline
            no-caps
            icon="cloud_download"
            :label="$t('payoutStudio.fetchRecentPosts')"
            :loading="fetchingPosts"
            @click="fetchRecentPosts"
          />
        </div>

        <p class="payout-source" role="status">
          {{ rowsSourceNote || $t('payoutStudio.rowsSourceDefault') }}
        </p>

        <div v-if="payoutRows.length" class="payout-table-wrap">
          <table class="payout-table payout-table--rows">
              <thead>
                <tr>
                  <th scope="col">{{ $t('queryStudio.authorLabel') }}</th>
                  <th scope="col">{{ $t('queryStudio.permlinkLabel') }}</th>
                  <th scope="col">{{ $t('payoutStudio.createdAtIso') }}</th>
                  <th scope="col">HIVE</th>
                  <th scope="col">{{ $t('payoutStudio.hpStaked') }}</th>
                  <th scope="col">HBD</th>
                  <th scope="col">{{ $t('payoutStudio.usdNotConverted') }}</th>
                  <th scope="col">{{ $t('basisPage.source') }}</th>
                  <th scope="col">{{ $t('common.remove') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in payoutRows" :key="row.id">
                  <td>
                    <q-input v-model="row.author" dense outlined :label="$t('queryStudio.authorLabel')" maxlength="16" class="payout-cell-input" />
                  </td>
                  <td>
                    <q-input v-model="row.permlink" dense outlined :label="$t('queryStudio.permlinkLabel')" maxlength="255" class="payout-cell-input" />
                  </td>
                  <td>
                    <q-input v-model="row.createdAt" dense outlined :label="$t('payoutStudio.createdAt')" placeholder="2026-01-01T00:00:00" class="payout-cell-input" />
                  </td>
                  <td>
                    <q-input v-model="row.HIVE" dense outlined label="HIVE" inputmode="decimal" class="payout-cell-input payout-cell-input--amount" />
                  </td>
                  <td>
                    <q-input v-model="row.HP" dense outlined :label="$t('payoutStudio.hpStaked')" inputmode="decimal" class="payout-cell-input payout-cell-input--amount" />
                  </td>
                  <td>
                    <q-input v-model="row.HBD" dense outlined label="HBD" inputmode="decimal" class="payout-cell-input payout-cell-input--amount" />
                  </td>
                  <td>
                    <q-input v-model="row.USD" dense outlined :label="$t('payoutStudio.usdNotConverted')" inputmode="decimal" class="payout-cell-input payout-cell-input--amount" />
                  </td>
                  <td class="payout-row-source">{{ rewardStatusLabel(row.rewardStatus) }}</td>
                  <td>
                    <q-btn flat dense no-caps icon="delete" :label="$t('common.remove')" @click="removePayoutRow(row.id)" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        <p v-else class="payout-empty">{{ $t('payoutStudio.rowsEmpty') }}</p>

        <div class="payout-compute-row">
          <q-btn
            unelevated
            no-caps
            color="primary"
            icon="calculate"
            :label="$t('payoutStudio.computeSettlements')"
            @click="computeSettlement"
          />
          <span v-if="settlementResult" class="payout-source">
            {{ $t('payoutStudio.checkedPosts', { count: settlementResult.posts }) }}
            {{ $t('payoutStudio.settlementRows', { count: settlementResult.rows.length }) }}
          </span>
        </div>

        <template v-if="settlementResult">
          <div v-if="settlementTotals.length" class="payout-totals" role="status">
            <span v-for="total in settlementTotals" :key="total.asset" class="payout-tag">
              {{ $t('payoutStudio.assetTotal', { asset: total.asset, amount: total.amountText, count: total.posts }) }}
            </span>
          </div>

          <div v-if="settlementResult.rows.length" class="payout-table-wrap">
            <table class="payout-table">
              <thead>
                <tr>
                  <th scope="col">{{ $t('basisPage.asset') }}</th>
                  <th scope="col">{{ $t('payoutStudio.collaborator') }}</th>
                  <th scope="col">{{ $t('passkeyApprovals.roleLabel') }}</th>
                  <th scope="col">{{ $t('payoutStudio.split') }}</th>
                  <th scope="col">{{ $t('subscriptionsPage.colAmount') }}</th>
                  <th scope="col">{{ $t('payoutStudio.fromPosts') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in settlementResult.rows" :key="row.asset + ':' + row.account">
                  <td>{{ row.asset }}</td>
                  <td>@{{ row.account }}</td>
                  <td>{{ row.role || '—' }}</td>
                  <td>{{ row.percent }}%</td>
                  <td>{{ row.amountText }} {{ row.asset }}</td>
                  <td>{{ row.fromPosts }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="payout-empty">{{ $t('payoutStudio.settlementEmpty') }}</p>

          <div v-if="settlementResult.missing.length" class="payout-report payout-report--warning" role="status">
            <h3>{{ $t('payoutStudio.missingRowsTitle', { count: settlementResult.missing.length }) }}</h3>
            <ul>
              <li v-for="(item, index) in settlementResult.missing" :key="'missing-' + index">
                @{{ item.author || $t('queue.summary.unknownAccount') }} / {{ item.permlink || '—' }} — {{ item.reason }}
              </li>
            </ul>
          </div>

          <div v-if="settlementResult.notConverted.length" class="payout-report payout-report--warning" role="status">
            <h3>{{ $t('payoutStudio.notConvertedTitle', { count: settlementResult.notConverted.length }) }}</h3>
            <ul>
              <li v-for="(item, index) in settlementResult.notConverted" :key="'usd-' + index">
                @{{ item.author || $t('queue.summary.unknownAccount') }} / {{ item.permlink || '—' }} — {{ item.amount }} USD: {{ item.reason }}
              </li>
            </ul>
          </div>

          <div v-if="settlementResult.ignored.length" class="payout-report" role="status">
            <h3>{{ $t('payoutStudio.ignoredRowsTitle', { count: settlementResult.ignored.length }) }}</h3>
            <ul>
              <li v-for="(item, index) in settlementResult.ignored" :key="'ignored-' + index">
                @{{ item.author || $t('queue.summary.unknownAccount') }} / {{ item.permlink || '—' }}{{ item.asset ? ' (' + item.asset + ')' : '' }} — {{ item.reason }}
              </li>
            </ul>
          </div>

          <div class="payout-transfer">
            <h3>{{ $t('payoutStudio.transferOperationsTitle') }}</h3>
            <p class="payout-hint">
              {{ $t('payoutStudio.transferHint') }}
            </p>
            <div class="payout-transfer__fields">
              <q-input
                v-model="minTransferAmount"
                dense
                outlined
                :label="$t('payoutStudio.minTransferLabel')"
                inputmode="decimal"
                class="payout-min-transfer"
              />
              <q-input
                v-model="transferMemo"
                dense
                outlined
                :label="$t('payoutStudio.transferMemoLabel')"
                maxlength="120"
                class="payout-transfer-memo"
              />
            </div>

            <p v-if="transferError" class="payout-errors" role="alert">{{ transferError }}</p>
            <p v-else-if="!owner" class="payout-source" role="status">
              {{ $t('payoutStudio.transferSignIn') }}
            </p>
            <p v-else-if="!transferPreview.operations.length" class="payout-empty">
              {{ $t('payoutStudio.transferEmpty') }}
            </p>
            <ol v-else class="payout-ops">
              <li v-for="(operation, index) in transferPreview.operations" :key="index">
                <span class="payout-op__main">@{{ operation[1].from }} → @{{ operation[1].to }}</span>
                <span class="payout-op__amount">{{ operation[1].amount }}</span>
                <span class="payout-op__memo">{{ $t('payoutStudio.memo', { memo: operation[1].memo }) }}</span>
              </li>
            </ol>

            <div class="payout-transfer__actions">
              <q-btn
                outline
                no-caps
                icon="content_copy"
                :label="$t('payoutStudio.copyTransferOps')"
                :disable="!transferPreview.operations.length"
                @click="copyTransferOps"
              />
              <q-btn
                unelevated
                no-caps
                color="primary"
                icon="queue"
                :label="$t('payoutStudio.addSettlementsToQueue')"
                :disable="!transferPreview.operations.length || !owner"
                @click="queueSettlementTransfers"
              />
              <q-btn
                outline
                no-caps
                icon="download"
                :label="$t('votesPage.exportCsv')"
                :disable="!settlementResult.rows.length"
                @click="exportSettlementCsv"
              />
            </div>
            <p class="payout-hint">
              {{ $t('payoutStudio.queueHint') }}
            </p>
          </div>
        </template>
      </section>
    </div>
  </q-page>
</template>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { browserStorage } from 'src/utils/storage'
import {
  fetchAccountHistoryFiltered,
  fetchAccountPosts,
  fetchGlobalProps,
  fetchMedianHistoryPrice
} from 'src/services/chain/chainData'
import { makeBitMaskFilter, operations } from 'src/services/hive/hiveOperations'
import {
  MAX_COLLABORATORS,
  buildSettlementQueueActions,
  computeSettlements,
  defaultSplit,
  deletePreset,
  hivePriceFromMedian,
  indexAuthorRewards,
  isAuthoredPost,
  normalizeAccount,
  previewPayout,
  readPresets,
  readSavedPostRows,
  resolvePostRewardBreakdown,
  savePostPayoutRows,
  savePreset,
  settlementTransferOperations,
  settlementsToCsv,
  validateSplits
} from 'src/services/publishing/payoutStudio'
import { t } from 'src/i18n'

function cloneSplits (splits) {
  return (Array.isArray(splits) ? splits : []).map(split => ({
    account: split.account || '',
    percent: split.percent,
    role: split.role || ''
  }))
}

export default {
  name: 'PayoutStudioPage',
  props: {
    // Optional owner override when embedding the page without a signed-in store.
    account: {
      type: String,
      default: ''
    },
    // Optional injected queue handler: receives (actions, context) after the
    // user confirms the review dialog. Falls back to $hiveStore.addToQueue.
    enqueueActions: {
      type: Function,
      default: null
    }
  },
  data () {
    return {
      storage: null,
      presets: [],
      presetName: '',
      editingPresetId: null,
      splits: [],
      payoutAmount: '10.000',
      payoutAsset: 'HBD',
      payoutRows: [],
      nextRowId: 1,
      rowsSourceNote: '',
      settlementResult: null,
      fetchingPosts: false,
      minTransferAmount: '0.001',
      transferMemo: t('payoutStudio.defaultTransferMemo'),
      previewAssets: [
        { label: 'HBD', value: 'HBD' },
        { label: 'HIVE', value: 'HIVE' },
        { label: 'SATS', value: 'SATS' }
      ]
    }
  },
  computed: {
    owner () {
      const fromStore = this.$hiveStore?.user?.username || ''
      return normalizeAccount(this.account || fromStore)
    },
    maxCollaborators () {
      return MAX_COLLABORATORS
    },
    splitValidation () {
      return validateSplits(this.splits)
    },
    previewResult () {
      const validation = this.splitValidation
      if (!validation.valid) {
        return { ok: false, error: validation.errors[0] || t('payoutStudio.checkSplits') }
      }
      try {
        const result = previewPayout({
          payout: this.payoutAmount,
          asset: this.payoutAsset,
          splits: validation.splits
        })
        return { ok: true, ...result }
      } catch (error) {
        return { ok: false, error: error?.message || t('payoutStudio.enterValidAmount') }
      }
    },
    settlementPosts () {
      return this.payoutRows
        .filter(row => this.rowHasData(row))
        .map(row => {
          const payout = {}
          for (const asset of ['HIVE', 'HBD', 'HP', 'USD']) {
            const value = String(row[asset] ?? '').trim()
            if (value !== '') payout[asset] = value
          }
          return {
            author: normalizeAccount(row.author),
            permlink: String(row.permlink || '').trim(),
            createdAt: String(row.createdAt || '').trim(),
            payout
          }
        })
    },
    settlementTotals () {
      const totals = this.settlementResult?.totals || {}
      return Object.keys(totals).map(asset => totals[asset])
    },
    transferPreview () {
      if (!this.settlementResult || !this.owner) return { operations: [], error: '' }
      try {
        return {
          operations: settlementTransferOperations({
            account: this.owner,
            rows: this.settlementResult.rows,
            minAmount: this.minTransferAmount,
            memo: this.transferMemo
          }),
          error: ''
        }
      } catch (error) {
        return { operations: [], error: error?.message || t('payoutStudio.unableTransfers') }
      }
    },
    transferError () {
      if (!this.owner) return ''
      return this.transferPreview.error
    }
  },
  watch: {
    owner (next, previous) {
      if (next === previous) return
      this.resetForOwner(next)
    },
    splits: {
      handler () {
        this.settlementResult = null
      },
      deep: true
    },
    payoutRows: {
      handler () {
        this.settlementResult = null
      },
      deep: true
    }
  },
  created () {
    this.storage = browserStorage()
    this.loadPresets()
    this.splits = cloneSplits(defaultSplit(this.owner))
    this.payoutRows = [this.createPayoutRow()]
    setPageMeta({
      title: t('payoutStudio.metaTitle'),
      description: t('payoutStudio.metaDescription'),
      url: '/payout-studio',
      type: 'website',
      noindex: true
    })
  },
  methods: {
    notify (type, message, caption) {
      this.$q.notify(caption ? { type, message, caption, timeout: 5000 } : { type, message, timeout: 5000 })
    },
    requireStorage () {
      if (this.storage) return true
      this.notify('warning', t('payoutStudio.storageUnavailable'))
      return false
    },
    loadPresets () {
      this.presets = readPresets(this.storage, this.owner)
    },
    resetForOwner (nextOwner) {
      this.loadPresets()
      this.presetName = ''
      this.editingPresetId = null
      this.splits = cloneSplits(defaultSplit(nextOwner || ''))
      this.payoutRows = [this.createPayoutRow()]
      this.rowsSourceNote = ''
      this.settlementResult = null
    },
    addCollaborator () {
      if (this.splits.length >= MAX_COLLABORATORS) return
      this.splits.push({ account: '', percent: 0, role: '' })
    },
    removeCollaborator (index) {
      if (this.splits.length <= 1) return
      this.splits.splice(index, 1)
    },
    editPreset (id) {
      const preset = this.presets.find(item => item.id === id)
      if (!preset) return
      this.editingPresetId = preset.id
      this.presetName = preset.name
      this.splits = cloneSplits(preset.splits)
    },
    startNewPreset () {
      this.editingPresetId = null
      this.presetName = ''
      this.splits = cloneSplits(defaultSplit(this.owner))
    },
    saveCurrentPreset () {
      if (!this.requireStorage()) return
      const name = String(this.presetName || '').trim()
      if (!name) {
        this.notify('warning', t('payoutStudio.namePresetRequired'))
        return
      }
      const validation = this.splitValidation
      if (!validation.valid) {
        this.notify('negative', validation.errors[0] || t('payoutStudio.fixSplitsBeforeSave'))
        return
      }
      const wasEditing = Boolean(this.editingPresetId)
      const saved = savePreset(this.storage, this.owner, {
        id: this.editingPresetId || undefined,
        name,
        splits: validation.splits
      })
      if (!saved) {
        this.notify('negative', t('payoutStudio.presetSaveError'))
        return
      }
      this.loadPresets()
      this.editingPresetId = saved.id
      this.presetName = saved.name
      this.splits = cloneSplits(saved.splits)
      this.notify('positive', wasEditing ? t('payoutStudio.presetUpdated') : t('payoutStudio.presetSaved'))
    },
    removePreset (id) {
      if (!this.requireStorage()) return
      this.presets = deletePreset(this.storage, this.owner, id)
      if (this.editingPresetId === id) {
        this.editingPresetId = null
        this.presetName = ''
      }
      this.notify('positive', t('payoutStudio.presetDeleted'))
    },
    createPayoutRow () {
      const id = this.nextRowId
      this.nextRowId += 1
      return { id, author: '', permlink: '', createdAt: '', HIVE: '', HP: '', HBD: '', USD: '', rewardStatus: '' }
    },
    rewardStatusLabel (status) {
      if (status === 'exact') return t('payoutStudio.rewardExact')
      if (status === 'estimate') return t('payoutStudio.rewardEstimate')
      if (status === 'unknown') return t('payoutStudio.rewardUnknown')
      if (status === 'none') return t('payoutStudio.rewardNone')
      return t('payoutStudio.rewardManual')
    },
    rowHasData (row) {
      if (!row) return false
      return ['author', 'permlink', 'createdAt', 'HIVE', 'HP', 'HBD', 'USD']
        .some(field => String(row[field] ?? '').trim() !== '')
    },
    addPayoutRow () {
      this.payoutRows.push(this.createPayoutRow())
      this.rowsSourceNote = t('payoutStudio.rowsSourceEdited')
    },
    removePayoutRow (id) {
      this.payoutRows = this.payoutRows.filter(row => row.id !== id)
      this.rowsSourceNote = t('payoutStudio.rowsSourceEdited')
    },
    saveCurrentRows () {
      if (!this.requireStorage()) return
      const rows = this.settlementPosts
      if (!rows.length) {
        this.notify('warning', t('payoutStudio.saveRowsEmpty'))
        return
      }
      savePostPayoutRows(this.storage, this.owner, rows)
      this.rowsSourceNote = t('payoutStudio.rowsSaved', { count: rows.length })
      this.notify('positive', t('payoutStudio.rowsSavedNotice'))
    },
    loadSavedRows () {
      if (!this.requireStorage()) return
      const saved = readSavedPostRows(this.storage, this.owner)
      if (!saved.length) {
        this.notify('info', t('payoutStudio.noSavedRows'))
        return
      }
      this.payoutRows = saved.map(item => {
        const row = this.createPayoutRow()
        row.author = item.author || ''
        row.permlink = item.permlink || ''
        row.createdAt = item.createdAt || ''
        row.HIVE = item.payout.HIVE || ''
        row.HP = item.payout.HP || ''
        row.HBD = item.payout.HBD || ''
        row.USD = item.payout.USD || ''
        return row
      })
      this.rowsSourceNote = t('payoutStudio.rowsLoadedSource', { count: saved.length })
      this.notify('positive', t('payoutStudio.rowsLoadedNotice'))
    },
    applyFetchedPosts (posts, {
      owner = this.owner,
      authorRewards = new Map(),
      globalProps = null,
      price = 0
    } = {}) {
      const list = Array.isArray(posts) ? posts : []
      const existing = new Map()
      const kept = []
      for (const row of this.payoutRows) {
        if (!this.rowHasData(row)) continue
        kept.push(row)
        const key = normalizeAccount(row.author).replace(/^@/, '') + '/' + String(row.permlink || '').trim()
        existing.set(key, row)
      }
      let added = 0
      let duplicates = 0
      let skipped = 0
      let exact = 0
      let estimates = 0
      let unknowns = 0
      const formatReward = value => {
        const number = Number(value)
        return Number.isFinite(number) && number > 0 ? number.toFixed(3) : '0.000'
      }
      for (const post of list) {
        if (!post || typeof post !== 'object') continue
        if (owner && !isAuthoredPost(post, owner)) {
          skipped += 1
          continue
        }
        const author = normalizeAccount(post.author).replace(/^@/, '')
        const permlink = String(post.permlink || '').trim()
        if (!author || !permlink) continue
        const key = author + '/' + permlink
        if (existing.has(key)) {
          duplicates += 1
          continue
        }
        const breakdown = resolvePostRewardBreakdown(post, {
          authorReward: authorRewards.get(key) || null,
          globalProps,
          price
        })
        if (!breakdown) {
          throw new Error(t('payoutStudio.priceError'))
        }
        const row = this.createPayoutRow()
        row.author = author
        row.permlink = permlink
        row.createdAt = String(post.created || post.createdAt || '')
        row.rewardStatus = breakdown.status
        if (breakdown.status === 'unknown') {
          unknowns += 1
          row.HIVE = ''
          row.HP = ''
          row.HBD = ''
        } else {
          row.HIVE = formatReward(breakdown.HIVE)
          row.HP = formatReward(breakdown.HP)
          row.HBD = formatReward(breakdown.HBD)
          if (breakdown.status === 'exact') exact += 1
          else if (breakdown.status === 'estimate') estimates += 1
        }
        existing.set(key, row)
        kept.push(row)
        added += 1
      }
      this.payoutRows = kept.length ? kept : [this.createPayoutRow()]
      const details = [
        t('payoutStudio.fetchedExact', { count: exact }),
        t('payoutStudio.fetchedPendingEstimate', { count: estimates }),
        t('payoutStudio.fetchedUnknown', { count: unknowns })
      ].join(', ')
      const skippedParts = []
      if (skipped) skippedParts.push(t('payoutStudio.fetchedSkippedReblog', { count: skipped }))
      if (duplicates) skippedParts.push(t('payoutStudio.fetchedSkippedDuplicate', { count: duplicates }))
      this.rowsSourceNote = t('payoutStudio.fetchedSourcePrefix') + ' '
        + t('payoutStudio.fetchedPostAdded', { count: added }) + details + ')'
        + (skippedParts.length ? ', ' + skippedParts.join(', ') : '') + '.'
      return added
    },
    async fetchRecentPosts () {
      if (!this.owner) {
        this.notify('warning', t('payoutStudio.fetchSignIn'))
        return
      }
      this.fetchingPosts = true
      try {
        const mask = makeBitMaskFilter([operations.author_reward])
        const [posts, historyRows, globalProps, median] = await Promise.all([
          fetchAccountPosts({
            sort: 'blog',
            account: this.owner,
            observer: this.owner,
            limit: 20
          }),
          fetchAccountHistoryFiltered(this.owner, {
            from: -1,
            limit: 1000,
            low: mask[0] || 0,
            high: mask[1] || 0
          }),
          fetchGlobalProps(),
          fetchMedianHistoryPrice()
        ])
        const price = hivePriceFromMedian(median)
        if (!(price > 0)) {
          throw new Error(t('payoutStudio.priceError'))
        }
        const added = this.applyFetchedPosts(posts, {
          owner: this.owner,
          authorRewards: indexAuthorRewards(historyRows),
          globalProps,
          price
        })
        this.notify(
          added ? 'positive' : 'info',
          added
            ? t('payoutStudio.recentAdded', { count: added })
            : t('payoutStudio.noNewPosts')
        )
      } catch (error) {
        this.notify('negative', error?.message || t('payoutStudio.fetchError'))
      } finally {
        this.fetchingPosts = false
      }
    },
    computeSettlement () {
      const validation = this.splitValidation
      if (!validation.valid) {
        this.notify('negative', validation.errors[0] || t('payoutStudio.fixSplitsBeforeCompute'))
        return
      }
      try {
        const result = computeSettlements({
          posts: this.settlementPosts,
          splits: validation.splits,
          presetId: this.editingPresetId,
          account: this.owner || null,
          now: Date.now()
        })
        this.settlementResult = result
        if (!result.posts) {
          this.notify('info', t('payoutStudio.computeNoRows'))
        }
      } catch (error) {
        this.settlementResult = null
        this.notify('negative', error?.message || t('payoutStudio.computeError'))
      }
    },
    async copyTransferOps () {
      const preview = this.transferPreview
      if (preview.error) {
        this.notify('negative', preview.error)
        return
      }
      if (!preview.operations.length) {
        this.notify('warning', t('payoutStudio.copyNoOps'))
        return
      }
      const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : null
      if (!clipboard || typeof clipboard.writeText !== 'function') {
        this.notify('warning', t('payoutStudio.clipboardUnavailable'))
        return
      }
      try {
        await clipboard.writeText(JSON.stringify(preview.operations, null, 2))
        this.notify('positive', t('payoutStudio.copySuccess'), t('payoutStudio.copySuccessCaption'))
      } catch (error) {
        this.notify('warning', error?.message || t('payoutStudio.copyError'))
      }
    },
    queueSettlementTransfers () {
      if (!this.settlementResult) {
        this.notify('warning', t('payoutStudio.computeBeforeQueue'))
        return
      }
      if (!this.owner) {
        this.notify('warning', t('payoutStudio.queueSignIn'))
        return
      }
      let actions
      try {
        actions = buildSettlementQueueActions({
          account: this.owner,
          rows: this.settlementResult.rows,
          minAmount: this.minTransferAmount,
          memo: this.transferMemo
        })
      } catch (error) {
        this.notify('negative', error?.message || t('payoutStudio.buildTransferError'))
        return
      }
      if (!actions.length) {
        this.notify('warning', t('payoutStudio.noTransfersToQueue'))
        return
      }
      const hasInjected = typeof this.enqueueActions === 'function'
      const hasStoreQueue = typeof this.$hiveStore?.addToQueue === 'function'
      if (!hasInjected && !hasStoreQueue) {
        this.notify('negative', t('payoutStudio.queueUnavailable'))
        return
      }
      if (typeof this.$q?.dialog !== 'function') {
        this.notify('warning', t('payoutStudio.dialogRequired'))
        return
      }
      const context = {
        account: this.owner,
        presetId: this.settlementResult.presetId || null,
        rows: this.settlementResult.rows.map(row => ({ ...row })),
        minAmount: String(this.minTransferAmount ?? ''),
        memo: this.transferMemo
      }
      this.$q.dialog({
        title: t('payoutStudio.queueDialogTitle'),
        message: t('payoutStudio.queueDialogMessage', { count: actions.length, owner: this.owner }),
        ok: { label: t('payoutStudio.addToQueue'), color: 'primary', unelevated: true },
        cancel: { label: t('common.cancel'), flat: true },
        persistent: true
      }).onOk(() => {
        try {
          if (hasInjected) {
            this.enqueueActions(actions, context)
          } else {
            actions.forEach(action => this.$hiveStore.addToQueue(action))
          }
          this.notify(
            'positive',
            t('payoutStudio.queuedTransfers', { count: actions.length }),
            t('payoutStudio.queuedTransfersCaption')
          )
        } catch (error) {
          this.notify('negative', error?.message || t('payoutStudio.queueAddError'))
        }
      })
    },
    exportSettlementCsv () {
      if (!this.settlementResult || !this.settlementResult.rows.length) {
        this.notify('warning', t('payoutStudio.exportNoRows'))
        return
      }
      if (typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
        this.notify('warning', t('payoutStudio.downloadUnavailable'))
        return
      }
      const csv = settlementsToCsv(this.settlementResult)
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'payout-settlements-' + (this.owner || 'local') + '.csv'
      link.rel = 'noopener'
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      this.notify('positive', t('payoutStudio.csvDownloaded'))
    }
  }
}
</script>

<style scoped>
.payout-page {
  background: var(--c-bg);
  color: var(--c-text);
}

.payout-shell {
  max-width: 980px;
  margin: 0 auto;
  padding: 1.5rem 1rem 4rem;
  display: grid;
  gap: 1.25rem;
}

.payout-head {
  display: grid;
  gap: 0.4rem;
}

.payout-eyebrow {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.payout-head h1 {
  margin: 0;
  font-size: var(--font-page-title);
  line-height: var(--line-tight);
}

.payout-lede {
  margin: 0;
  max-width: 72ch;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: var(--line-body);
}

.payout-warning {
  border: 1px solid var(--c-border);
  background: var(--c-surface-1);
  color: var(--c-text);
  font-size: var(--fs-sm);
  line-height: var(--line-body);
}

.payout-card {
  display: grid;
  gap: 1rem;
  padding: 1.25rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-lg);
  background: var(--c-card);
}

.payout-card__head {
  display: grid;
  gap: 0.35rem;
}

.payout-card__head h2 {
  margin: 0;
  font-size: var(--font-h2);
}

.payout-card__head h3,
.payout-transfer h3 {
  margin: 0;
  font-size: var(--font-h3);
}

.payout-hint {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: var(--line-body);
}

.payout-empty,
.payout-source {
  margin: 0;
  color: var(--c-text-soft, var(--c-text-muted));
  font-size: var(--fs-sm);
  line-height: var(--line-body);
}

.payout-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.payout-preset {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.35rem 0.5rem 0.35rem 0.75rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-pill);
  background: var(--c-surface-1);
  font-size: var(--fs-sm);
}

.payout-preset__name {
  font-weight: 600;
  color: var(--c-text-strong, var(--c-text));
}

.payout-preset__meta {
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.payout-preset-bar,
.payout-preview-controls,
.payout-row-actions,
.payout-splits__foot,
.payout-compute-row,
.payout-transfer__actions,
.payout-transfer__fields {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 0.6rem;
}

.payout-preset-name {
  flex: 1 1 220px;
}

.payout-splits {
  display: grid;
  gap: 0.5rem;
}

.payout-split-row {
  display: grid;
  grid-template-columns: minmax(150px, 1.2fr) minmax(100px, 0.7fr) minmax(140px, 1fr) auto;
  align-items: center;
  gap: 0.5rem;
}

.payout-total {
  align-self: center;
  font-size: var(--fs-sm);
  font-weight: 600;
  color: var(--c-positive);
}

.payout-total--bad {
  color: var(--c-negative);
}

.payout-errors {
  margin: 0;
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-negative) 14%, transparent);
  color: var(--c-negative-soft);
  font-size: var(--fs-sm);
  line-height: var(--line-body);
}

.payout-error-list {
  margin: 0;
  padding-left: 1.5rem;
}

.payout-amount {
  flex: 1 1 200px;
}

.payout-asset {
  flex: 0 0 140px;
}

.payout-preview-total {
  margin: 0;
  font-size: var(--fs-sm);
  line-height: var(--line-body);
  color: var(--c-text);
}

.payout-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
}

.payout-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--fs-sm);
}

.payout-table th,
.payout-table td {
  padding: 0.55rem 0.65rem;
  border-bottom: 1px solid var(--c-border);
  text-align: left;
  vertical-align: top;
}

.payout-table th {
  background: var(--c-surface-1);
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  font-weight: 600;
  white-space: nowrap;
}

.payout-table tbody tr:last-child td {
  border-bottom: 0;
}

.payout-table--rows td {
  padding: 0.4rem;
  min-width: 110px;
}

.payout-cell-input {
  min-width: 100px;
}

.payout-cell-input--amount {
  min-width: 90px;
}

.payout-tag {
  display: inline-block;
  margin-left: 0.35rem;
  padding: 0.1rem 0.45rem;
  border-radius: var(--radius-pill);
  background: var(--c-surface-1);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.payout-totals {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.payout-totals .payout-tag {
  margin-left: 0;
  padding: 0.25rem 0.6rem;
  font-size: var(--fs-xs);
  color: var(--c-text);
}

.payout-report {
  padding: 0.75rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
  background: var(--c-surface-1);
  font-size: var(--fs-sm);
}

.payout-report--warning {
  border-color: var(--c-warning);
}

.payout-report ul {
  margin: 0.4rem 0 0;
  padding-left: 1.25rem;
  line-height: var(--line-body);
}

.payout-transfer {
  display: grid;
  gap: 0.6rem;
  padding-top: 0.75rem;
  border-top: 1px solid var(--c-border);
}

.payout-min-transfer {
  flex: 0 1 220px;
}

.payout-transfer-memo {
  flex: 1 1 260px;
}

.payout-ops {
  margin: 0;
  padding-left: 1.25rem;
  display: grid;
  gap: 0.35rem;
  font-size: var(--fs-sm);
  line-height: var(--line-body);
}

.payout-ops li {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.payout-op__main {
  font-weight: 600;
  color: var(--c-text-strong, var(--c-text));
}

.payout-op__amount {
  font-variant-numeric: tabular-nums;
  color: var(--c-positive);
}

.payout-op__memo {
  color: var(--c-text-muted);
}

@media (max-width: 720px) {
  .payout-shell {
    padding: 1rem 0.75rem 3rem;
  }

  .payout-card {
    padding: 1rem;
  }

  .payout-split-row {
    grid-template-columns: 1fr;
    padding-bottom: 0.5rem;
    border-bottom: 1px solid var(--c-border);
  }
}
</style>
