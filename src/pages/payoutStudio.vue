<template>
  <q-page class="payout-page">
    <div class="payout-shell">
      <header class="payout-head">
        <p class="payout-eyebrow">Creator payouts</p>
        <h1>Payout Studio</h1>
        <p class="payout-lede">
          Split post payouts between collaborators, preview every share before a
          post settles, and build a settlement ledger from post payout rows.
          Everything stays on this device until you explicitly review and queue
          transfers.
        </p>
      </header>

      <q-banner rounded class="payout-warning" role="note">
        <template #avatar>
          <q-icon name="info" />
        </template>
        <strong>No tax and no price conversion.</strong>
        Payout Studio does not calculate tax or convert between HIVE, HBD and USD.
        Each split stays in the asset recorded on the post, and USD-only payouts
        are reported as not convertible instead of being converted with an
        invented price. Settlement transfers are prepared for your review only;
        nothing is auto-signed, auto-queued or broadcast.
      </q-banner>

      <section class="payout-card" aria-labelledby="payout-splits-title">
        <div class="payout-card__head">
          <h2 id="payout-splits-title">Collaborator splits</h2>
          <p class="payout-hint">
            Accounts are Hive account names. Percentages must be above 0 and add
            up to 100% (within 0.001). Presets are stored in this browser for
            {{ owner ? '@' + owner : 'this device' }}.
          </p>
        </div>

        <div v-if="presets.length" class="payout-presets" role="group" aria-label="Saved split presets">
          <div v-for="preset in presets" :key="preset.id" class="payout-preset">
            <span class="payout-preset__name">{{ preset.name }}</span>
            <span class="payout-preset__meta">{{ preset.splits.length }} collaborator{{ preset.splits.length === 1 ? '' : 's' }}</span>
            <q-btn
              flat
              dense
              no-caps
              icon="edit"
              :label="editingPresetId === preset.id ? 'Editing' : 'Edit'"
              @click="editPreset(preset.id)"
            />
            <q-btn
              flat
              dense
              no-caps
              icon="delete"
              label="Delete"
              @click="removePreset(preset.id)"
            />
          </div>
        </div>
        <p v-else class="payout-empty">No saved presets yet. Configure a split and save it by name.</p>

        <div class="payout-preset-bar">
          <q-input
            v-model="presetName"
            dense
            outlined
            label="Preset name"
            maxlength="60"
            class="payout-preset-name"
          />
          <q-btn
            unelevated
            no-caps
            color="primary"
            icon="save"
            :label="editingPresetId ? 'Update preset' : 'Save preset'"
            @click="saveCurrentPreset"
          />
          <q-btn
            v-if="editingPresetId"
            flat
            no-caps
            icon="add"
            label="New preset"
            @click="startNewPreset"
          />
        </div>

        <div class="payout-splits">
          <div v-for="(split, index) in splits" :key="index" class="payout-split-row">
            <q-input
              v-model="split.account"
              dense
              outlined
              label="Hive account"
              maxlength="16"
              class="payout-split-account"
            />
            <q-input
              v-model="split.percent"
              dense
              outlined
              type="number"
              label="Percent"
              min="0"
              max="100"
              step="0.001"
              class="payout-split-percent"
            />
            <q-input
              v-model="split.role"
              dense
              outlined
              label="Role (optional)"
              maxlength="32"
              class="payout-split-role"
            />
            <q-btn
              flat
              dense
              no-caps
              icon="delete"
              label="Remove"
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
            label="Add collaborator"
            :disable="splits.length >= maxCollaborators"
            @click="addCollaborator"
          />
          <span class="payout-total" :class="{ 'payout-total--bad': !splitValidation.valid }">
            Total {{ splitValidation.total }}%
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
          <h2 id="payout-preview-title">Live allocation preview</h2>
          <p class="payout-hint">
            Enter a pending or settled payout amount to see each collaborator's
            share. Base units follow asset precision: HBD and HIVE use 3
            decimals, SATS use 0. Leftover units go by largest fractional
            remainder, with ties broken by account.
          </p>
        </div>

        <div class="payout-preview-controls">
          <q-input
            v-model="payoutAmount"
            dense
            outlined
            label="Payout amount"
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
            label="Asset"
            class="payout-asset"
          />
        </div>

        <p v-if="!previewResult.ok" class="payout-errors" role="alert">{{ previewResult.error }}</p>
        <template v-else>
          <p class="payout-preview-total">
            <strong>{{ previewResult.totalText }} {{ previewResult.asset }}</strong>
            allocated across {{ previewResult.shares.length }} collaborator{{ previewResult.shares.length === 1 ? '' : 's' }}.
            <span v-if="previewResult.remainderUnits !== '0'">
              {{ previewResult.remainderText }} {{ previewResult.asset }} was assigned by largest fractional remainder.
            </span>
          </p>
          <div class="payout-table-wrap">
            <table class="payout-table">
              <thead>
                <tr>
                  <th scope="col">Collaborator</th>
                  <th scope="col">Role</th>
                  <th scope="col">Split</th>
                  <th scope="col">Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="share in previewResult.shares" :key="share.account">
                  <td>
                    @{{ share.account }}
                    <span
                      v-if="previewResult.remainderAccounts.includes(share.account)"
                      class="payout-tag"
                    >remainder unit</span>
                  </td>
                  <td>{{ share.role || '—' }}</td>
                  <td>{{ share.percent }}%</td>
                  <td>{{ share.amountText }} {{ share.asset }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="payout-hint">
            No tax is deducted and no price conversion is applied. Values stay in
            {{ previewResult.asset }}.
          </p>
        </template>
      </section>

      <section class="payout-card" aria-labelledby="payout-settlement-title">
        <div class="payout-card__head">
          <h2 id="payout-settlement-title">Settlement ledger</h2>
          <p class="payout-hint">
            Add post payout rows manually, load rows saved on this device, or
            fetch your recent authored posts split into liquid HIVE, HP and HBD.
            Paid rewards use the post's author_reward operation; paid posts
            without that operation are marked unknown instead of being split
            with current parameters. Pending rewards are estimated from the
            pending payout, percent_hbd, hbd_print_rate and the current median
            price. Compute settlements to see each collaborator's share per
            transferable asset. Zero and unknown payouts are ignored, HP is
            staked and reported separately, and rows without payout values are
            reported as missing.
          </p>
        </div>

        <div class="payout-row-actions">
          <q-btn outline no-caps icon="add" label="Add post row" @click="addPayoutRow" />
          <q-btn outline no-caps icon="save" label="Save rows" @click="saveCurrentRows" />
          <q-btn outline no-caps icon="folder_open" label="Load saved rows" @click="loadSavedRows" />
          <q-btn
            v-if="owner"
            outline
            no-caps
            icon="cloud_download"
            label="Fetch my recent posts"
            :loading="fetchingPosts"
            @click="fetchRecentPosts"
          />
        </div>

        <p class="payout-source" role="status">
          {{ rowsSourceNote || 'Source: manual post payout rows entered on this device. Nothing has been fetched from Hive.' }}
        </p>

        <div v-if="payoutRows.length" class="payout-table-wrap">
          <table class="payout-table payout-table--rows">
            <thead>
              <tr>
                <th scope="col">Author</th>
                <th scope="col">Permlink</th>
                <th scope="col">Created at (ISO)</th>
                <th scope="col">HIVE</th>
                <th scope="col">HP (staked)</th>
                <th scope="col">HBD</th>
                <th scope="col">USD (not converted)</th>
                <th scope="col">Source</th>
                <th scope="col">Remove</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in payoutRows" :key="row.id">
                <td>
                  <q-input v-model="row.author" dense outlined label="Author" maxlength="16" class="payout-cell-input" />
                </td>
                <td>
                  <q-input v-model="row.permlink" dense outlined label="Permlink" maxlength="255" class="payout-cell-input" />
                </td>
                <td>
                  <q-input v-model="row.createdAt" dense outlined label="Created at" placeholder="2026-01-01T00:00:00" class="payout-cell-input" />
                </td>
                <td>
                  <q-input v-model="row.HIVE" dense outlined label="HIVE" inputmode="decimal" class="payout-cell-input payout-cell-input--amount" />
                </td>
                <td>
                  <q-input v-model="row.HP" dense outlined label="HP (staked)" inputmode="decimal" class="payout-cell-input payout-cell-input--amount" />
                </td>
                <td>
                  <q-input v-model="row.HBD" dense outlined label="HBD" inputmode="decimal" class="payout-cell-input payout-cell-input--amount" />
                </td>
                <td>
                  <q-input v-model="row.USD" dense outlined label="USD (not converted)" inputmode="decimal" class="payout-cell-input payout-cell-input--amount" />
                </td>
                <td class="payout-row-source">{{ rewardStatusLabel(row.rewardStatus) }}</td>
                <td>
                  <q-btn flat dense no-caps icon="delete" label="Remove" @click="removePayoutRow(row.id)" />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="payout-empty">No post rows yet. Add a row or load saved rows.</p>

        <div class="payout-compute-row">
          <q-btn
            unelevated
            no-caps
            color="primary"
            icon="calculate"
            label="Compute settlements"
            @click="computeSettlement"
          />
          <span v-if="settlementResult" class="payout-source">
            Checked {{ settlementResult.posts }} post row{{ settlementResult.posts === 1 ? '' : 's' }}:
            {{ settlementResult.rows.length }} settlement row{{ settlementResult.rows.length === 1 ? '' : 's' }}.
          </span>
        </div>

        <template v-if="settlementResult">
          <div v-if="settlementTotals.length" class="payout-totals" role="status">
            <span v-for="total in settlementTotals" :key="total.asset" class="payout-tag">
              {{ total.asset }} total {{ total.amountText }} from {{ total.posts }} post{{ total.posts === 1 ? '' : 's' }}
            </span>
          </div>

          <div v-if="settlementResult.rows.length" class="payout-table-wrap">
            <table class="payout-table">
              <thead>
                <tr>
                  <th scope="col">Asset</th>
                  <th scope="col">Collaborator</th>
                  <th scope="col">Role</th>
                  <th scope="col">Split</th>
                  <th scope="col">Amount</th>
                  <th scope="col">From posts</th>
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
          <p v-else class="payout-empty">No positive HIVE or HBD payouts to settle.</p>

          <div v-if="settlementResult.missing.length" class="payout-report payout-report--warning" role="status">
            <h3>Missing payout rows ({{ settlementResult.missing.length }})</h3>
            <ul>
              <li v-for="(item, index) in settlementResult.missing" :key="'missing-' + index">
                @{{ item.author || 'unknown' }} / {{ item.permlink || '—' }} — {{ item.reason }}
              </li>
            </ul>
          </div>

          <div v-if="settlementResult.notConverted.length" class="payout-report payout-report--warning" role="status">
            <h3>Not converted ({{ settlementResult.notConverted.length }})</h3>
            <ul>
              <li v-for="(item, index) in settlementResult.notConverted" :key="'usd-' + index">
                @{{ item.author || 'unknown' }} / {{ item.permlink || '—' }} — {{ item.amount }} USD: {{ item.reason }}
              </li>
            </ul>
          </div>

          <div v-if="settlementResult.ignored.length" class="payout-report" role="status">
            <h3>Ignored rows ({{ settlementResult.ignored.length }})</h3>
            <ul>
              <li v-for="(item, index) in settlementResult.ignored" :key="'ignored-' + index">
                @{{ item.author || 'unknown' }} / {{ item.permlink || '—' }}{{ item.asset ? ' (' + item.asset + ')' : '' }} — {{ item.reason }}
              </li>
            </ul>
          </div>

          <div class="payout-transfer">
            <h3>Transfer operations</h3>
            <p class="payout-hint">
              Review the transfers below before copying or queueing. Transfers use
              active authority and are never signed or broadcast by this page.
            </p>
            <div class="payout-transfer__fields">
              <q-input
                v-model="minTransferAmount"
                dense
                outlined
                label="Minimum transfer per asset"
                inputmode="decimal"
                class="payout-min-transfer"
              />
              <q-input
                v-model="transferMemo"
                dense
                outlined
                label="Transfer memo"
                maxlength="120"
                class="payout-transfer-memo"
              />
            </div>

            <p v-if="transferError" class="payout-errors" role="alert">{{ transferError }}</p>
            <p v-else-if="!owner" class="payout-source" role="status">
              Sign in to prepare settlement transfers from your own account.
            </p>
            <p v-else-if="!transferPreview.operations.length" class="payout-empty">
              No transfers meet the minimum. Settlements below the minimum or to
              yourself are skipped.
            </p>
            <ol v-else class="payout-ops">
              <li v-for="(operation, index) in transferPreview.operations" :key="index">
                <span class="payout-op__main">@{{ operation[1].from }} → @{{ operation[1].to }}</span>
                <span class="payout-op__amount">{{ operation[1].amount }}</span>
                <span class="payout-op__memo">memo: “{{ operation[1].memo }}”</span>
              </li>
            </ol>

            <div class="payout-transfer__actions">
              <q-btn
                outline
                no-caps
                icon="content_copy"
                label="Copy transfer ops"
                :disable="!transferPreview.operations.length"
                @click="copyTransferOps"
              />
              <q-btn
                unelevated
                no-caps
                color="primary"
                icon="queue"
                label="Add settlements to queue"
                :disable="!transferPreview.operations.length || !owner"
                @click="queueSettlementTransfers"
              />
              <q-btn
                outline
                no-caps
                icon="download"
                label="Export CSV"
                :disable="!settlementResult.rows.length"
                @click="exportSettlementCsv"
              />
            </div>
            <p class="payout-hint">
              Queueing opens a confirmation first. Even after you confirm, each
              transfer only lands in the signing queue for explicit review and
              approval; nothing is ever auto-signed or auto-broadcast.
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
      transferMemo: 'Payout Studio settlement',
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
        return { ok: false, error: validation.errors[0] || 'Check collaborator splits.' }
      }
      try {
        const result = previewPayout({
          payout: this.payoutAmount,
          asset: this.payoutAsset,
          splits: validation.splits
        })
        return { ok: true, ...result }
      } catch (error) {
        return { ok: false, error: error?.message || 'Enter a valid payout amount.' }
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
        return { operations: [], error: error?.message || 'Unable to build settlement transfers.' }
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
      title: 'Payout Studio — banksia.io',
      description: 'Split post payouts between collaborators, preview allocations and build a local settlement ledger.',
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
      this.notify('warning', 'Local storage is unavailable in this browser, so presets and rows cannot be saved.')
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
        this.notify('warning', 'Name this preset before saving it.')
        return
      }
      const validation = this.splitValidation
      if (!validation.valid) {
        this.notify('negative', validation.errors[0] || 'Fix the collaborator splits before saving.')
        return
      }
      const wasEditing = Boolean(this.editingPresetId)
      const saved = savePreset(this.storage, this.owner, {
        id: this.editingPresetId || undefined,
        name,
        splits: validation.splits
      })
      if (!saved) {
        this.notify('negative', 'Preset could not be saved. Check the name and splits.')
        return
      }
      this.loadPresets()
      this.editingPresetId = saved.id
      this.presetName = saved.name
      this.splits = cloneSplits(saved.splits)
      this.notify('positive', wasEditing ? 'Preset updated on this device.' : 'Preset saved on this device.')
    },
    removePreset (id) {
      if (!this.requireStorage()) return
      this.presets = deletePreset(this.storage, this.owner, id)
      if (this.editingPresetId === id) {
        this.editingPresetId = null
        this.presetName = ''
      }
      this.notify('positive', 'Preset deleted from this device.')
    },
    createPayoutRow () {
      const id = this.nextRowId
      this.nextRowId += 1
      return { id, author: '', permlink: '', createdAt: '', HIVE: '', HP: '', HBD: '', USD: '', rewardStatus: '' }
    },
    rewardStatusLabel (status) {
      if (status === 'exact') return 'author_reward (exact)'
      if (status === 'estimate') return 'pending estimate'
      if (status === 'unknown') return 'unknown (no author_reward)'
      if (status === 'none') return 'zero/unknown payout'
      return 'manual'
    },
    rowHasData (row) {
      if (!row) return false
      return ['author', 'permlink', 'createdAt', 'HIVE', 'HP', 'HBD', 'USD']
        .some(field => String(row[field] ?? '').trim() !== '')
    },
    addPayoutRow () {
      this.payoutRows.push(this.createPayoutRow())
      this.rowsSourceNote = 'Source: manual post payout rows edited on this device.'
    },
    removePayoutRow (id) {
      this.payoutRows = this.payoutRows.filter(row => row.id !== id)
      this.rowsSourceNote = 'Source: manual post payout rows edited on this device.'
    },
    saveCurrentRows () {
      if (!this.requireStorage()) return
      const rows = this.settlementPosts
      if (!rows.length) {
        this.notify('warning', 'Add at least one post payout row before saving.')
        return
      }
      savePostPayoutRows(this.storage, this.owner, rows)
      this.rowsSourceNote = 'Saved ' + rows.length + ' post payout row' + (rows.length === 1 ? '' : 's') + ' on this device.'
      this.notify('positive', 'Post payout rows saved on this device.')
    },
    loadSavedRows () {
      if (!this.requireStorage()) return
      const saved = readSavedPostRows(this.storage, this.owner)
      if (!saved.length) {
        this.notify('info', 'No saved post payout rows were found for this account.')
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
      this.rowsSourceNote = 'Source: ' + saved.length + ' saved row' + (saved.length === 1 ? '' : 's') + ' loaded from this device.'
      this.notify('positive', 'Loaded saved post payout rows from this device.')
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
          throw new Error('Could not determine the HIVE price to split post rewards.')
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
      this.rowsSourceNote = 'Source: Bridge get_account_posts authored posts only; paid rewards are exact only with author_reward ops (missing ones marked unknown), pending rewards use HBD/print-rate estimates; beneficiary shares excluded (no tax). '
        + added + ' post' + (added === 1 ? '' : 's') + ' added ('
        + exact + ' exact, ' + estimates + ' pending estimate' + (estimates === 1 ? '' : 's') + ', ' + unknowns + ' unknown)'
        + (skipped ? ', ' + skipped + ' reblog/other-author row' + (skipped === 1 ? '' : 's') + ' skipped' : '')
        + (duplicates ? ', ' + duplicates + ' duplicate' + (duplicates === 1 ? '' : 's') + ' skipped' : '') + '.'
      return added
    },
    async fetchRecentPosts () {
      if (!this.owner) {
        this.notify('warning', 'Sign in to fetch your recent posts.')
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
          throw new Error('Could not determine the HIVE price to split post rewards.')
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
            ? 'Added ' + added + ' recent authored post payout row' + (added === 1 ? '' : 's') + '.'
            : 'No new authored posts were available from Bridge.'
        )
      } catch (error) {
        this.notify('negative', error?.message || 'Could not fetch your recent posts from Bridge.')
      } finally {
        this.fetchingPosts = false
      }
    },
    computeSettlement () {
      const validation = this.splitValidation
      if (!validation.valid) {
        this.notify('negative', validation.errors[0] || 'Fix collaborator splits before computing settlements.')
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
          this.notify('info', 'Add at least one post payout row to compute settlements.')
        }
      } catch (error) {
        this.settlementResult = null
        this.notify('negative', error?.message || 'Could not compute settlements.')
      }
    },
    async copyTransferOps () {
      const preview = this.transferPreview
      if (preview.error) {
        this.notify('negative', preview.error)
        return
      }
      if (!preview.operations.length) {
        this.notify('warning', 'There are no transfer operations to copy.')
        return
      }
      const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : null
      if (!clipboard || typeof clipboard.writeText !== 'function') {
        this.notify('warning', 'Clipboard access is unavailable in this browser. Review the transfers above and copy them manually if needed.')
        return
      }
      try {
        await clipboard.writeText(JSON.stringify(preview.operations, null, 2))
        this.notify('positive', 'Transfer operations copied.', 'Nothing was queued, signed or broadcast.')
      } catch (error) {
        this.notify('warning', error?.message || 'Could not copy transfer operations.')
      }
    },
    queueSettlementTransfers () {
      if (!this.settlementResult) {
        this.notify('warning', 'Compute settlements before queueing transfers.')
        return
      }
      if (!this.owner) {
        this.notify('warning', 'Sign in to queue settlement transfers from your account.')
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
        this.notify('negative', error?.message || 'Could not build settlement transfers.')
        return
      }
      if (!actions.length) {
        this.notify('warning', 'There are no settlement transfers to queue.')
        return
      }
      const hasInjected = typeof this.enqueueActions === 'function'
      const hasStoreQueue = typeof this.$hiveStore?.addToQueue === 'function'
      if (!hasInjected && !hasStoreQueue) {
        this.notify('negative', 'The signing queue is unavailable. Sign in or provide a queue handler.')
        return
      }
      if (typeof this.$q?.dialog !== 'function') {
        this.notify('warning', 'Confirm settlement transfers in a review dialog before adding them to the queue.')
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
        title: 'Add settlement transfers to the signing queue?',
        message: 'Queue ' + actions.length + ' active-key transfer'
          + (actions.length === 1 ? '' : 's') + ' from @' + this.owner + '?\n\n'
          + 'Each transfer is only added to the review queue. Nothing is signed or broadcast until you approve it in the signing queue.',
        ok: { label: 'Add to queue', color: 'primary', unelevated: true },
        cancel: { label: 'Cancel', flat: true },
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
            'Queued ' + actions.length + ' settlement transfer' + (actions.length === 1 ? '' : 's') + '.',
            'Review and approve each item in the signing queue. Nothing was auto-signed or broadcast.'
          )
        } catch (error) {
          this.notify('negative', error?.message || 'Could not add the settlement transfers to the queue.')
        }
      })
    },
    exportSettlementCsv () {
      if (!this.settlementResult || !this.settlementResult.rows.length) {
        this.notify('warning', 'Compute settlements with positive payouts before exporting a CSV.')
        return
      }
      if (typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
        this.notify('warning', 'CSV download is unavailable in this browser.')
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
      this.notify('positive', 'Settlement CSV downloaded.')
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
