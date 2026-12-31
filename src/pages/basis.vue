<template>
  <q-page class="basis-page">
    <div class="basis-shell">
      <header class="basis-header">
        <div class="basis-heading">
          <h1>Basis</h1>
          <p class="basis-subtitle">
            Local-first cost-basis and realized profit &amp; loss ledger for HIVE, HBD, HP and Hive Engine tokens.
            Everything stays in this browser unless you export it.
          </p>
          <p class="basis-scope">
            Ledger scope: <strong>{{ scopeLabel }}</strong>
            <span v-if="events.length" class="basis-scope-count"> · {{ events.length }} / {{ maxEvents }} events</span>
          </p>
        </div>
        <div class="basis-disclaimer" role="note">
          <q-icon name="info" size="18px" />
          <span>Not tax advice. Verify every lot and price.</span>
        </div>
      </header>

      <q-card flat bordered class="basis-card">
        <div class="basis-card-pad basis-toolbar">
          <q-select
            v-model="method"
            :options="methodOptions"
            label="Cost-basis method"
            emit-value
            map-options
            outlined
            dense
            class="basis-method-select"
          />
          <p class="basis-method-note">{{ methodDescription }}</p>
          <q-btn
            color="primary"
            unelevated
            no-caps
            icon="download"
            label="Export tax CSV"
            :disable="!events.length"
            @click="exportTaxCsv"
          />
        </div>
      </q-card>

      <section class="basis-stat-grid" aria-label="Ledger totals">
        <q-card flat bordered class="basis-stat">
          <div class="basis-stat-label">Realized gain / loss</div>
          <div class="basis-stat-value" :class="gainClass(result.totals.realizedGainUsd)">
            {{ fmtUsd(result.totals.realizedGainUsd) }}
          </div>
          <div class="basis-stat-hint">{{ result.totals.disposalCount }} disposal(s)</div>
        </q-card>
        <q-card flat bordered class="basis-stat">
          <div class="basis-stat-label">Net proceeds</div>
          <div class="basis-stat-value">{{ fmtUsd(result.totals.proceedsUsd) }}</div>
          <div class="basis-stat-hint">After disposal fees</div>
        </q-card>
        <q-card flat bordered class="basis-stat">
          <div class="basis-stat-label">Cost basis disposed</div>
          <div class="basis-stat-value">{{ fmtUsd(result.totals.costBasisUsd) }}</div>
          <div class="basis-stat-hint">Matched lots only</div>
        </q-card>
        <q-card flat bordered class="basis-stat">
          <div class="basis-stat-label">Income</div>
          <div class="basis-stat-value">{{ fmtUsd(result.totals.incomeUsd) }}</div>
          <div class="basis-stat-hint">{{ result.totals.incomeCount }} income event(s)</div>
        </q-card>
        <q-card flat bordered class="basis-stat">
          <div class="basis-stat-label">Fees</div>
          <div class="basis-stat-value">{{ fmtUsd(result.totals.feesUsd) }}</div>
          <div class="basis-stat-hint">Added to buys, deducted from sells</div>
        </q-card>
        <q-card flat bordered class="basis-stat">
          <div class="basis-stat-label">Remaining cost basis</div>
          <div class="basis-stat-value" :class="{ 'is-gap': result.totals.remainingCostBasisUsd === null }">
            {{ fmtUsd(result.totals.remainingCostBasisUsd) }}
          </div>
          <div class="basis-stat-hint">{{ result.lots.length }} open lot(s)</div>
        </q-card>
      </section>

      <q-card flat bordered class="basis-card">
        <div class="basis-card-pad">
          <div class="basis-section-head">
            <div>
              <h2>{{ formTitle }}</h2>
              <p class="basis-section-note">
                Prices are per unit in USD. Leave a price blank when it is unknown; missing prices show up as coverage gaps.
                Fees add to acquisition cost and reduce sale/convert proceeds.
              </p>
            </div>
            <q-btn
              v-if="editingId"
              flat
              dense
              no-caps
              label="Cancel edit"
              @click="cancelEdit"
            />
          </div>

          <form class="basis-form" @submit.prevent="submitEvent">
            <div class="basis-form-grid">
              <q-input
                v-model="form.timestamp"
                type="datetime-local"
                step="1"
                label="Timestamp (UTC)"
                hint="YYYY-MM-DD HH:MM:SS UTC"
                outlined
                dense
              />
              <q-select
                v-model="form.type"
                :options="typeOptions"
                label="Event type"
                emit-value
                map-options
                outlined
                dense
              />
              <q-select
                v-model="form.asset"
                :options="assetOptions"
                label="Asset"
                hint="HIVE, HBD, HP or HE:SYMBOL"
                outlined
                dense
                use-input
                fill-input
                hide-selected
                new-value-mode="add-unique"
              />
              <q-input
                v-model="form.quantity"
                type="number"
                label="Quantity"
                min="0"
                step="any"
                outlined
                dense
              />
              <q-input
                v-model="form.priceUsd"
                type="number"
                label="Price (USD / unit)"
                min="0"
                step="any"
                placeholder="Leave blank if unknown"
                outlined
                dense
              />
              <q-input
                v-model="form.proceedsUsd"
                type="number"
                label="Total proceeds USD (optional)"
                min="0"
                step="any"
                hint="Overrides quantity × price for sells/converts"
                outlined
                dense
              />
              <q-input
                v-model="form.feeUsd"
                type="number"
                label="Fee USD (optional)"
                min="0"
                step="any"
                outlined
                dense
              />
              <q-input
                v-model="form.counterparty"
                type="text"
                label="Counterparty (optional)"
                maxlength="64"
                outlined
                dense
              />
              <q-input
                v-model="form.txId"
                type="text"
                label="Transaction ID (optional)"
                maxlength="80"
                outlined
                dense
              />
              <q-input
                v-model="form.memo"
                type="text"
                label="Memo (optional)"
                maxlength="500"
                outlined
                dense
                class="basis-field-wide"
              />
            </div>

            <ul v-if="formErrors.length" class="basis-errors" role="alert">
              <li v-for="(error, index) in formErrors" :key="index">
                <strong>{{ error.field }}</strong>: {{ error.message }}
              </li>
            </ul>

            <div class="basis-form-actions">
              <q-btn
                type="submit"
                color="primary"
                unelevated
                no-caps
                :label="editingId ? 'Save changes' : 'Add event'"
              />
              <q-btn
                v-if="editingId"
                flat
                no-caps
                label="Cancel"
                @click="cancelEdit"
              />
            </div>
          </form>
        </div>
      </q-card>

      <q-card flat bordered class="basis-card">
        <div class="basis-card-pad">
          <div class="basis-section-head">
            <div>
              <h2>Events</h2>
              <p class="basis-section-note">
                Manual, imported and Hive-history events for this account scope.
                Edit or remove any row; totals recalculate immediately.
              </p>
            </div>
          </div>

          <div v-if="!eventRows.length" class="basis-empty">
            No events yet. Add one above, import a CSV, or load Hive history.
          </div>

          <div v-else class="basis-table-wrap">
            <table class="basis-table">
              <thead>
                <tr>
                  <th>Time (UTC)</th>
                  <th>Type</th>
                  <th>Asset</th>
                  <th class="num">Quantity</th>
                  <th class="num">Price</th>
                  <th class="num">Fee</th>
                  <th>Source</th>
                  <th>Note / counterparty</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="event in eventRows" :key="event.id" :class="{ 'is-editing': editingId === event.id }">
                  <td>{{ event.timestampLabel }}</td>
                  <td>{{ event.type }}</td>
                  <td><strong>{{ event.asset }}</strong></td>
                  <td class="num">{{ event.quantityLabel }}</td>
                  <td class="num" :class="{ 'is-gap-text': event.priceUsd === null }">{{ event.priceLabel }}</td>
                  <td class="num">{{ event.feeLabel }}</td>
                  <td>{{ event.source }}</td>
                  <td class="basis-note-cell">{{ event.noteLabel }}</td>
                  <td class="basis-actions-cell">
                    <q-btn flat dense no-caps size="sm" label="Edit" @click="startEdit(event)" />
                    <q-btn flat dense no-caps size="sm" color="negative" label="Remove" @click="removeEvent(event)" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </q-card>

      <q-card flat bordered class="basis-card">
        <div class="basis-card-pad">
          <div class="basis-section-head">
            <div>
              <h2>CSV import &amp; export</h2>
              <p class="basis-section-note">
                Import rows with the header below. Unknown prices are allowed (leave price_usd blank);
                the export leaves unknown values blank and never invents a price.
              </p>
            </div>
          </div>

          <div class="basis-csv-header">
            <span class="basis-csv-label">Required header</span>
            <code class="basis-code">{{ sampleHeader }}</code>
          </div>

          <div class="basis-csv-controls">
            <q-file
              v-model="csvFile"
              label="Choose CSV file"
              accept=".csv,text/csv"
              outlined
              dense
              class="basis-csv-file"
              @update:model-value="onCsvFile"
            />
            <q-input
              v-model="csvText"
              type="textarea"
              label="CSV text"
              :hint="'Paste CSV rows using: ' + sampleHeader"
              outlined
              autogrow
              input-style="min-height: 120px; font-family: monospace;"
            />
            <div class="basis-form-actions">
              <q-btn
                color="primary"
                unelevated
                no-caps
                label="Import CSV"
                @click="importCsv()"
              />
            </div>
          </div>

          <p v-if="importSummary" class="basis-import-summary">{{ importSummary }}</p>

          <div v-if="importErrors.length" class="basis-table-wrap">
            <table class="basis-table basis-error-table">
              <thead>
                <tr>
                  <th>Row</th>
                  <th>Line</th>
                  <th>Field</th>
                  <th>Message</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(error, index) in importErrors" :key="index">
                  <td>{{ error.row }}</td>
                  <td>{{ error.line }}</td>
                  <td>{{ error.field }}</td>
                  <td>{{ error.message }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </q-card>

      <q-card flat bordered class="basis-card">
        <div class="basis-card-pad">
          <div class="basis-section-head">
            <div>
              <h2>Hive history</h2>
              <p class="basis-section-note">
                Scan the last {{ hiveHistoryDays }} days of Hive account history for the signed-in account.
                Transfers, author/curation/witness/savings rewards (VESTS converted to HP and aggregated
                per UTC day), conversion requests/fills and order fills are mapped conservatively.
                Unpriced HIVE/HBD/HP events receive CoinGecko daily historical USD prices (HP uses HIVE;
                HBD falls back to its $1 peg where market history is sparse); other assets stay blank and
                anything unrecognized is listed for review.
              </p>
            </div>
            <q-btn
              color="primary"
              outline
              no-caps
              icon="history"
              label="Load Hive history"
              :loading="hiveLoading"
              :disable="!signedInAccount || hiveLoading"
              @click="loadHiveHistory"
            />
          </div>

          <p v-if="!signedInAccount" class="basis-hint">
            Sign in with Hive to load account history. Manual and CSV events continue to work in local scope.
          </p>
          <p v-if="hiveNotice" class="basis-import-summary">{{ hiveNotice }}</p>

          <div v-if="hiveUnmapped.length" class="basis-subsection">
            <h3>Unmapped Hive operations ({{ hiveUnmapped.length }})</h3>
            <div class="basis-table-wrap">
              <table class="basis-table">
                <thead>
                  <tr>
                    <th>Index</th>
                    <th>Type</th>
                    <th>Timestamp</th>
                    <th>Tx ID</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(item, index) in hiveUnmapped" :key="index">
                    <td>{{ item.index }}</td>
                    <td>{{ item.type }}</td>
                    <td>{{ item.timestamp || '—' }}</td>
                    <td>{{ item.txId || '—' }}</td>
                    <td>{{ item.reason }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </q-card>

      <q-card flat bordered class="basis-card">
        <div class="basis-card-pad">
          <div class="basis-section-head">
            <h2>Summary by asset</h2>
          </div>
          <div v-if="!summaryRows.length" class="basis-empty">No assets to summarize yet.</div>
          <div v-else class="basis-table-wrap">
            <table class="basis-table">
              <thead>
                <tr>
                  <th>Asset</th>
                  <th class="num">Acquired</th>
                  <th class="num">Disposed</th>
                  <th class="num">Remaining qty</th>
                  <th class="num">Proceeds</th>
                  <th class="num">Cost basis</th>
                  <th class="num">Realized gain</th>
                  <th class="num">Income</th>
                  <th class="num">Fees</th>
                  <th class="num">Remaining basis</th>
                  <th class="num">Unmatched qty</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in summaryRows" :key="row.asset">
                  <td><strong>{{ row.asset }}</strong></td>
                  <td class="num">{{ fmtQty(row.acquiredQuantity) }}</td>
                  <td class="num">{{ fmtQty(row.disposedQuantity) }}</td>
                  <td class="num">{{ fmtQty(row.remainingQuantity) }}</td>
                  <td class="num">{{ fmtUsd(row.proceedsUsd) }}</td>
                  <td class="num">{{ fmtUsd(row.costBasisUsd) }}</td>
                  <td class="num" :class="gainClass(row.realizedGainUsd)">{{ fmtUsd(row.realizedGainUsd) }}</td>
                  <td class="num">{{ fmtUsd(row.incomeUsd) }}</td>
                  <td class="num">{{ fmtUsd(row.feesUsd) }}</td>
                  <td class="num" :class="{ 'is-gap-text': row.remainingCostBasisUsd === null }">{{ fmtUsd(row.remainingCostBasisUsd) }}</td>
                  <td class="num" :class="{ 'is-gap-text': row.unmatchedQuantity > 0 }">{{ fmtQty(row.unmatchedQuantity) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </q-card>

      <q-card flat bordered class="basis-card">
        <div class="basis-card-pad">
          <div class="basis-section-head">
            <h2>Disposals &amp; realized gains</h2>
            <span class="basis-badge">{{ result.method.toUpperCase() }}</span>
          </div>
          <div v-if="!result.disposals.length" class="basis-empty">
            No sell, convert or transfer-out events yet.
          </div>
          <div v-else class="basis-table-wrap">
            <table class="basis-table">
              <thead>
                <tr>
                  <th>Time (UTC)</th>
                  <th>Type</th>
                  <th>Asset</th>
                  <th class="num">Quantity</th>
                  <th class="num">Matched</th>
                  <th class="num">Unmatched</th>
                  <th class="num">Proceeds</th>
                  <th class="num">Cost basis</th>
                  <th class="num">Realized gain / loss</th>
                  <th class="num">Holding days</th>
                  <th class="num">Lots</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="disposal in result.disposals" :key="disposal.eventId">
                  <td>{{ fmtTime(disposal.timestamp) }}</td>
                  <td>{{ disposal.type }}</td>
                  <td><strong>{{ disposal.asset }}</strong></td>
                  <td class="num">{{ fmtQty(disposal.quantity) }}</td>
                  <td class="num">{{ fmtQty(disposal.matchedQuantity) }}</td>
                  <td class="num" :class="{ 'is-gap-text': disposal.unmatchedQuantity > 0 }">{{ fmtQty(disposal.unmatchedQuantity) }}</td>
                  <td class="num">{{ fmtUsd(disposal.proceedsUsd) }}</td>
                  <td class="num">{{ fmtUsd(disposal.costBasisUsd) }}</td>
                  <td class="num" :class="gainClass(disposal.realizedGainUsd)">{{ fmtUsd(disposal.realizedGainUsd) }}</td>
                  <td class="num">{{ disposal.holdingDays === null ? '—' : disposal.holdingDays }}</td>
                  <td class="num">{{ disposal.matchedLots.length }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-if="result.disposals.length" class="basis-footnote">
            Transfer-out rows move lots at zero proceeds without realizing a taxable gain or loss.
            Blank values mean a required price is missing.
          </p>
        </div>
      </q-card>

      <q-card flat bordered class="basis-card">
        <div class="basis-card-pad">
          <div class="basis-section-head">
            <h2>Coverage &amp; warnings</h2>
            <span class="basis-badge" :class="result.totals.complete ? 'is-good' : 'is-warn'">
              {{ result.totals.complete ? 'Complete' : 'Needs review' }}
            </span>
          </div>

          <div class="basis-coverage-grid">
            <div class="basis-coverage-item">
              <span class="basis-coverage-label">Matched disposals</span>
              <strong>{{ result.coverage.matchedEvents }}</strong>
            </div>
            <div class="basis-coverage-item">
              <span class="basis-coverage-label">Unmatched disposals</span>
              <strong :class="{ 'is-gap-text': result.coverage.unmatchedEvents > 0 }">{{ result.coverage.unmatchedEvents }}</strong>
            </div>
            <div class="basis-coverage-item">
              <span class="basis-coverage-label">Missing prices</span>
              <strong :class="{ 'is-gap-text': result.coverage.unpricedEvents.length > 0 }">{{ result.coverage.unpricedEvents.length }}</strong>
            </div>
            <div class="basis-coverage-item">
              <span class="basis-coverage-label">Unmapped Hive ops</span>
              <strong :class="{ 'is-gap-text': result.coverage.unknownOps.length > 0 }">{{ result.coverage.unknownOps.length }}</strong>
            </div>
            <div class="basis-coverage-item">
              <span class="basis-coverage-label">Invalid skipped</span>
              <strong :class="{ 'is-gap-text': result.coverage.invalidEvents > 0 }">{{ result.coverage.invalidEvents }}</strong>
            </div>
          </div>

          <div v-if="result.totals.complete && !hiveUnmapped.length && !allWarnings.length" class="basis-ok">
            No coverage gaps.
          </div>

          <div v-if="result.coverage.unmatchedSells.length" class="basis-subsection">
            <h3>Unmatched disposals</h3>
            <div class="basis-table-wrap">
              <table class="basis-table">
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Time (UTC)</th>
                    <th>Type</th>
                    <th>Asset</th>
                    <th class="num">Unmatched quantity</th>
                    <th class="num">Requested quantity</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in result.coverage.unmatchedSells" :key="item.eventId + ':' + item.asset">
                    <td>{{ item.eventId }}</td>
                    <td>{{ fmtTime(item.timestamp) }}</td>
                    <td>{{ item.type }}</td>
                    <td><strong>{{ item.asset }}</strong></td>
                    <td class="num is-gap-text">{{ fmtQty(item.quantity) }}</td>
                    <td class="num">{{ fmtQty(item.requestedQuantity) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div v-if="result.coverage.unpricedEvents.length" class="basis-subsection">
            <h3>Missing prices</h3>
            <div class="basis-table-wrap">
              <table class="basis-table">
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Time (UTC)</th>
                    <th>Type</th>
                    <th>Asset</th>
                    <th>Gap</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in result.coverage.unpricedEvents" :key="item.eventId + ':' + item.reason">
                    <td>{{ item.eventId }}</td>
                    <td>{{ fmtTime(item.timestamp) }}</td>
                    <td>{{ item.type }}</td>
                    <td><strong>{{ item.asset }}</strong></td>
                    <td>{{ item.reason }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div v-if="allWarnings.length" class="basis-subsection">
            <h3>Warnings</h3>
            <ul class="basis-warnings">
              <li v-for="(warning, index) in allWarnings" :key="index">{{ warning }}</li>
            </ul>
          </div>
        </div>
      </q-card>
    </div>
  </q-page>
</template>

<script>
import {
  COST_BASIS_CSV_HEADER,
  COST_BASIS_EVENT_TYPES,
  COST_BASIS_METHOD_OPTIONS,
  HIVE_HISTORY_OPERATIONS,
  MAX_COST_BASIS_CSV_CHARS,
  MAX_COST_BASIS_EVENTS,
  attachMissingPrices,
  computeCostBasis,
  loadCostBasisEvents,
  mergeHiveHistoryEvents,
  normalizeHiveHistoryOps,
  parseCostBasisCsv,
  parseCostBasisTimestamp,
  resultToTaxCsv,
  saveCostBasisEvents,
  taxCsvName,
  validateCostBasisEvent
} from 'src/services/wallet/costBasis'
import { apiGetAccountHistory, apiGetAccountHistoryFiltered, apiGetGlobalProps } from 'src/services/api'
import {
  collectAccountHistory,
  collectAccountHistoryWindows,
  findAccountHistoryBoundary
} from 'src/services/account/accountHistory'
import { findHistoricalPrice, getHiveHistoricalPrices } from 'src/services/prices'
import { makeBitMaskFilter } from 'src/services/hive/hiveOperations'
import { normalizeAccountName } from 'src/utils/primitives'
import { setPageMeta } from 'src/utils/pageMeta'

const HIVE_HISTORY_DAYS = 365
const HIVE_HISTORY_PAGES = 500
const HIVE_HISTORY_LIMIT = 1000
const HIVE_PRODUCER_CONCURRENCY = 8
const HIVE_HISTORY_RPC_RETRIES = 3
const HIVE_PRODUCER_FILTER = Object.freeze({ low: '0', high: '1' })
const HIVE_NON_PRODUCER_FILTER = makeBitMaskFilter(
  HIVE_HISTORY_OPERATIONS.filter(operation => operation !== 64)
)

function producerRewardVests (value) {
  const match = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s+VESTS$/i.exec(String(value || '').trim())
  if (!match) return null
  const vests = Number(match[1])
  return Number.isFinite(vests) && vests > 0 ? vests : null
}

function aggregateProducerRewards (rows, account, sinceMs, totalsByDay) {
  let added = 0
  for (const row of Array.isArray(rows) ? rows : []) {
    const tx = Array.isArray(row) && row[1] ? row[1] : null
    if (!tx || !Array.isArray(tx.op) || tx.op[0] !== 'producer_reward') continue
    const timestamp = parseCostBasisTimestamp(tx.timestamp)
    if (timestamp === null || timestamp < sinceMs) continue
    const data = tx.op[1] && typeof tx.op[1] === 'object' ? tx.op[1] : {}
    const producer = normalizeAccountName(data.producer)
    if (producer && producer !== account) continue
    const vests = producerRewardVests(data.vesting_shares)
    if (vests === null) continue
    const day = new Date(timestamp).toISOString().slice(0, 10)
    let bucket = totalsByDay.get(day)
    if (!bucket) {
      bucket = { day, timestamp, vests: 0, count: 0 }
      totalsByDay.set(day, bucket)
    }
    bucket.vests += vests
    bucket.count += 1
    if (timestamp > bucket.timestamp) bucket.timestamp = timestamp
    added += 1
  }
  return added
}

const EVENT_TYPE_LABELS = {
  buy: 'Buy',
  sell: 'Sell',
  income: 'Income',
  transfer_in: 'Transfer in',
  transfer_out: 'Transfer out',
  convert: 'Convert',
  fee: 'Fee',
  opening: 'Opening balance'
}

const EVENT_TYPE_OPTIONS = COST_BASIS_EVENT_TYPES.map(value => ({
  value,
  label: EVENT_TYPE_LABELS[value] || value
}))

const METHOD_DESCRIPTIONS = {
  fifo: 'FIFO consumes the oldest lots first.',
  lifo: 'LIFO consumes the newest lots first.',
  hifo: 'HIFO consumes the highest unit-cost lots first.',
  average: 'Average cost pools each asset at its running average unit cost.'
}

function pad (value) {
  return String(value).padStart(2, '0')
}

function timestampInput (ms) {
  if (!Number.isFinite(Number(ms))) return ''
  const date = new Date(Number(ms))
  if (!Number.isFinite(date.getTime())) return ''
  return date.getUTCFullYear() + '-' + pad(date.getUTCMonth() + 1) + '-' + pad(date.getUTCDate()) +
    'T' + pad(date.getUTCHours()) + ':' + pad(date.getUTCMinutes()) + ':' + pad(date.getUTCSeconds())
}

function blankForm () {
  return {
    timestamp: timestampInput(Date.now()),
    type: 'buy',
    asset: 'HIVE',
    quantity: '',
    priceUsd: '',
    proceedsUsd: '',
    feeUsd: '',
    counterparty: '',
    txId: '',
    memo: ''
  }
}

function formatUsdAmount (value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return 'Unknown'
  const number = Number(value)
  const abs = Math.abs(number)
  if (abs > 0 && abs < 0.01) {
    const sign = number < 0 ? '-' : ''
    return sign + '$' + abs.toPrecision(6).replace(/0+$/, '').replace(/\.$/, '')
  }
  return number.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
}

function formatQuantity (value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—'
  const number = Number(value)
  if (number === 0) return '0'
  return number.toLocaleString('en-US', { maximumFractionDigits: 8 })
}

function formatTime (ms) {
  if (ms === null || ms === undefined || !Number.isFinite(Number(ms))) return '—'
  const date = new Date(Number(ms))
  if (!Number.isFinite(date.getTime())) return '—'
  return date.toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
}

function readFileText (file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('Could not read the selected file.'))
    reader.readAsText(file)
  })
}

export default {
  name: 'BasisPage',
  data () {
    return {
      events: [],
      method: 'fifo',
      methodOptions: COST_BASIS_METHOD_OPTIONS,
      typeOptions: EVENT_TYPE_OPTIONS,
      form: blankForm(),
      editingId: null,
      formErrors: [],
      csvText: '',
      csvFile: null,
      importErrors: [],
      importSummary: '',
      hiveLoading: false,
      hiveNotice: '',
      hiveHistoryDays: HIVE_HISTORY_DAYS,
      hiveUnmapped: [],
      hiveWarnings: []
    }
  },
  computed: {
    signedInAccount () {
      const username = this.$hiveStore && this.$hiveStore.user ? this.$hiveStore.user.username : ''
      return normalizeAccountName(username)
    },
    account () {
      return this.signedInAccount || 'local'
    },
    scopeLabel () {
      return this.signedInAccount ? '@' + this.signedInAccount : 'Local only (not signed in)'
    },
    sampleHeader () {
      return COST_BASIS_CSV_HEADER
    },
    maxEvents () {
      return MAX_COST_BASIS_EVENTS
    },
    methodDescription () {
      return METHOD_DESCRIPTIONS[this.method] || METHOD_DESCRIPTIONS.fifo
    },
    formTitle () {
      return this.editingId ? 'Edit event' : 'Add manual event'
    },
    assetOptions () {
      const assets = new Set(['HIVE', 'HBD', 'HP'])
      for (const event of this.events) assets.add(event.asset)
      if (this.form && this.form.asset) assets.add(String(this.form.asset).toUpperCase())
      return [...assets].sort((a, b) => {
        const aEngine = a.startsWith('HE:')
        const bEngine = b.startsWith('HE:')
        if (aEngine !== bEngine) return aEngine ? 1 : -1
        return a.localeCompare(b)
      })
    },
    result () {
      return computeCostBasis({
        events: this.events,
        method: this.method,
        unknownOps: this.hiveUnmapped
      })
    },
    summaryRows () {
      return Object.values(this.result.summaryByAsset).sort((a, b) => a.asset.localeCompare(b.asset))
    },
    eventRows () {
      return this.events.map(event => ({
        ...event,
        timestampLabel: formatTime(event.timestamp),
        quantityLabel: formatQuantity(event.quantity),
        priceLabel: event.priceUsd === null ? 'Missing' : formatUsdAmount(event.priceUsd),
        feeLabel: event.feeUsd > 0 ? formatUsdAmount(event.feeUsd) : '—',
        noteLabel: [event.counterparty, event.memo].filter(Boolean).join(' · ') || '—'
      }))
    },
    allWarnings () {
      return [...this.hiveWarnings, ...this.result.warnings]
    }
  },
  watch: {
    account (next, previous) {
      if (next !== previous) this.loadForAccount()
    }
  },
  created () {
    this.loadForAccount()
  },
  mounted () {
    setPageMeta({
      title: 'Basis — Banksia',
      description: 'Local-first cost-basis and realized profit & loss ledger for HIVE, HBD, HP and Hive Engine tokens.',
      url: '/portfolio/ledger',
      baseUrl: typeof window !== 'undefined' ? window.location.origin : undefined,
      noindex: true
    })
  },
  methods: {
    fmtUsd (value) {
      return formatUsdAmount(value)
    },
    fmtQty (value) {
      return formatQuantity(value)
    },
    fmtTime (value) {
      return formatTime(value)
    },
    gainClass (value) {
      if (value === null || value === undefined) return 'is-gap-text'
      if (value > 0) return 'is-positive'
      if (value < 0) return 'is-negative'
      return ''
    },
    notify (message, color = 'primary') {
      if (this.$q && typeof this.$q.notify === 'function') {
        this.$q.notify({ message, color, position: 'top' })
      }
    },
    loadForAccount () {
      this.events = loadCostBasisEvents(this.account)
      this.editingId = null
      this.form = blankForm()
      this.formErrors = []
      this.importErrors = []
      this.importSummary = ''
      this.hiveNotice = ''
      this.hiveUnmapped = []
      this.hiveWarnings = []
    },
    persistEvents (list) {
      const saved = saveCostBasisEvents(this.account, list)
      this.events = saved
      return saved
    },
    resetForm () {
      this.form = blankForm()
      this.formErrors = []
    },
    cancelEdit () {
      this.editingId = null
      this.resetForm()
    },
    startEdit (event) {
      if (!event) return
      this.editingId = event.id
      this.formErrors = []
      this.form = {
        timestamp: timestampInput(event.timestamp),
        type: event.type,
        asset: event.asset,
        quantity: String(event.quantity),
        priceUsd: event.priceUsd === null ? '' : String(event.priceUsd),
        proceedsUsd: event.proceedsUsd === null ? '' : String(event.proceedsUsd),
        feeUsd: event.feeUsd > 0 ? String(event.feeUsd) : '',
        counterparty: event.counterparty || '',
        txId: event.txId || '',
        memo: event.memo || ''
      }
    },
    submitEvent () {
      const optionalNumber = value => String(value ?? '').trim() === '' ? null : String(value).trim()
      const existing = this.editingId
        ? this.events.find(item => item.id === this.editingId) || null
        : null
      const payload = {
        timestamp: this.form.timestamp,
        type: this.form.type,
        asset: String(this.form.asset || '').trim().toUpperCase(),
        quantity: String(this.form.quantity ?? '').trim(),
        priceUsd: optionalNumber(this.form.priceUsd),
        proceedsUsd: optionalNumber(this.form.proceedsUsd),
        feeUsd: optionalNumber(this.form.feeUsd) ?? 0,
        counterparty: this.form.counterparty,
        txId: this.form.txId,
        memo: this.form.memo,
        source: existing ? existing.source : 'manual',
        manualEdited: existing ? true : false
      }
      const { event, errors } = validateCostBasisEvent(payload, {
        source: 'manual',
        id: this.editingId || undefined
      })
      if (!event) {
        this.formErrors = errors
        return
      }
      this.formErrors = []
      const next = this.editingId
        ? this.events.map(item => item.id === event.id ? event : item)
        : [...this.events, event]
      this.persistEvents(next)
      this.editingId = null
      this.resetForm()
      this.notify('Event saved locally.', 'positive')
    },
    removeEvent (target) {
      const id = typeof target === 'string' ? target : (target && target.id)
      if (!id) return
      const next = this.events.filter(event => event.id !== id)
      this.persistEvents(next)
      if (this.editingId === id) {
        this.editingId = null
        this.resetForm()
      }
      this.notify('Event removed.')
    },
    importCsv (text) {
      const raw = text === undefined ? this.csvText : text
      if (typeof raw !== 'string' || !raw.trim()) {
        this.importErrors = [{
          row: 0,
          line: 1,
          field: 'csv',
          message: 'Paste CSV text or choose a CSV file first.'
        }]
        this.importSummary = ''
        return
      }
      const parsed = parseCostBasisCsv(raw)
      this.importErrors = parsed.errors
      if (!parsed.events.length) {
        this.importSummary = parsed.errors.length
          ? 'No valid events were imported; see row errors below.'
          : 'No events found in CSV.'
        return
      }
      const existingIds = new Set(this.events.map(event => event.id))
      const fresh = parsed.events.filter(event => !existingIds.has(event.id))
      const duplicates = parsed.events.length - fresh.length
      const merged = [...this.events, ...fresh]
      const saved = this.persistEvents(merged)
      const dropped = Math.max(0, merged.length - saved.length)
      this.importSummary = 'Imported ' + fresh.length + ' event(s)' +
        (duplicates ? '; ' + duplicates + ' duplicate(s) skipped' : '') +
        (dropped ? '; ' + dropped + ' oldest event(s) dropped to stay within the ' + MAX_COST_BASIS_EVENTS + '-event limit' : '') +
        (parsed.errors.length ? '; ' + parsed.errors.length + ' row error(s)' : '') + '.'
      this.notify('CSV import finished.', parsed.errors.length ? 'warning' : 'positive')
    },
    async onCsvFile (file) {
      if (!file) return
      if (Number(file.size) > MAX_COST_BASIS_CSV_CHARS) {
        this.importErrors = [{
          row: 0,
          line: 1,
          field: 'csv',
          message: 'CSV is too large (maximum 2 MB).'
        }]
        this.importSummary = ''
        this.csvFile = null
        return
      }
      try {
        const text = typeof file.text === 'function'
          ? await file.text()
          : await readFileText(file)
        this.csvText = text
        this.importCsv(text)
      } catch (error) {
        this.importErrors = [{
          row: 0,
          line: 1,
          field: 'csv',
          message: error && error.message ? error.message : 'Could not read the selected file.'
        }]
        this.importSummary = ''
      }
    },
    async loadHiveHistory () {
      const account = this.signedInAccount
      if (!account) {
        this.hiveNotice = 'Sign in with Hive to load account history.'
        return
      }
      if (this.hiveLoading) return
      this.hiveLoading = true
      this.hiveNotice = 'Loading the last ' + HIVE_HISTORY_DAYS + ' days of Hive history…'
      this.hiveUnmapped = []
      this.hiveWarnings = []
      try {
        const since = Date.now() - HIVE_HISTORY_DAYS * 24 * 60 * 60 * 1000
        const pricePromise = getHiveHistoricalPrices({ days: HIVE_HISTORY_DAYS })
          .catch(error => ({ error }))
        const globalPropsPromise = (async () => {
          let globalProps = this.$hiveStore && this.$hiveStore.globalProps ? this.$hiveStore.globalProps : null
          if ((!globalProps || globalProps.empty) && this.$hiveStore &&
            typeof this.$hiveStore.getGlobalProps === 'function') {
            try {
              await this.$hiveStore.getGlobalProps()
            } catch {
              // Fall through to the direct RPC below.
            }
            globalProps = this.$hiveStore.globalProps || globalProps
          }
          if (!globalProps || globalProps.empty) {
            try {
              globalProps = await apiGetGlobalProps()
            } catch {
              globalProps = null
            }
          }
          return globalProps
        })()

        const producerTotalsByDay = new Map()
        let producerRewardRows = 0
        const producerPromise = (async () => {
          // A single filtered row proves the account is a witness before the
          // full year of raw index windows is scheduled.
          const boundary = await findAccountHistoryBoundary({
            account,
            fetchPage: (name, options) => apiGetAccountHistoryFiltered(name, {
              ...options,
              low: HIVE_PRODUCER_FILTER.low,
              high: HIVE_PRODUCER_FILTER.high,
              force: true,
              retries: HIVE_HISTORY_RPC_RETRIES
            }),
            since,
            force: true
          })
          if (boundary.firstIndex === null || boundary.newestIndex === null) {
            return { pages: 0, scanned: 0, producerRewardRows: 0 }
          }
          let lastProgressAt = 0
          const windowed = await collectAccountHistoryWindows({
            account,
            fetchPage: (name, options) => apiGetAccountHistory(name, options.from, options.limit, {
              force: true,
              retries: HIVE_HISTORY_RPC_RETRIES
            }),
            firstIndex: boundary.firstIndex,
            newestIndex: boundary.newestIndex,
            limit: HIVE_HISTORY_LIMIT,
            concurrency: HIVE_PRODUCER_CONCURRENCY,
            force: true,
            onPage: rows => {
              producerRewardRows += aggregateProducerRewards(rows, account, since, producerTotalsByDay)
            },
            onProgress: progress => {
              const now = Date.now()
              if (now - lastProgressAt < 500) return
              lastProgressAt = now
              this.hiveNotice = 'Loading the last ' + HIVE_HISTORY_DAYS +
                ' days of Hive history… witness rewards ' + progress.pages + '/' + progress.chunks + ' pages'
            }
          })
          return { ...windowed, producerRewardRows }
        })().catch(error => ({ error }))

        const scanned = await collectAccountHistory({
          account,
          fetchPage: (name, options) => apiGetAccountHistoryFiltered(name, {
            ...options,
            low: HIVE_NON_PRODUCER_FILTER[0],
            high: HIVE_NON_PRODUCER_FILTER[1],
            force: true,
            retries: HIVE_HISTORY_RPC_RETRIES
          }),
          pages: HIVE_HISTORY_PAGES,
          limit: HIVE_HISTORY_LIMIT,
          since,
          from: -1,
          force: true
        })
        const producerResult = await producerPromise
        if (producerResult.error) throw producerResult.error
        const globalProps = await globalPropsPromise
        const priceHistory = await pricePromise

        const historyRows = (scanned.rows || []).filter(row => {
          const timestamp = parseCostBasisTimestamp(row && row[1] ? row[1].timestamp : null)
          return timestamp === null || timestamp >= since
        })
        const producerRewardTotals = [...producerTotalsByDay.values()].map(total => ({
          ...total,
          vests: Number(total.vests.toFixed(6))
        }))
        const normalized = normalizeHiveHistoryOps(historyRows, account, {
          globalProps,
          producerRewardTotals
        })
        const mergedResult = mergeHiveHistoryEvents(this.events, normalized.events)

        const priceWarnings = []
        let pricedEventCount = 0
        let finalEvents = mergedResult.events
        if (priceHistory && priceHistory.error) {
          const message = priceHistory.error && priceHistory.error.message
            ? priceHistory.error.message
            : 'price service unavailable'
          priceWarnings.push('Historical USD prices were not loaded: ' + message)
        } else if (priceHistory) {
          if (Array.isArray(priceHistory.missing) && priceHistory.missing.length) {
            priceWarnings.push('Historical USD prices are unavailable for ' +
              priceHistory.missing.join(', ') + '; matching events remain unpriced.')
          }
          finalEvents = attachMissingPrices(finalEvents, event => {
            if (!event || event.source !== 'hive-history' || event.manualEdited) return null
            const price = findHistoricalPrice(priceHistory, event.asset, event.timestamp)
            if (price !== null) pricedEventCount += 1
            return price
          })
        }

        const saved = this.persistEvents(finalEvents)
        const dropped = Math.max(0, finalEvents.length - saved.length)
        this.hiveUnmapped = normalized.unmapped
        this.hiveWarnings = [...normalized.warnings, ...priceWarnings]

        let notice = 'Scanned ' + scanned.scanned + ' non-witness history row(s) over ' + scanned.pages + ' page(s)'
        if (producerResult.pages) {
          notice += ' plus ' + producerResult.producerRewardRows + ' witness reward row(s) over ' +
            producerResult.pages + ' page(s)'
        }
        notice += ' within ' + HIVE_HISTORY_DAYS + ' days; added ' + mergedResult.added + ' event(s)'
        if (mergedResult.updated) notice += '; updated ' + mergedResult.updated + ' daily reward total(s)'
        if (mergedResult.removedLegacy) {
          notice += '; replaced ' + mergedResult.removedLegacy + ' unedited legacy reward-claim event(s)'
        }
        if (pricedEventCount) {
          notice += '; filled ' + pricedEventCount +
            ' historical USD price(s) from daily market history (HBD uses its $1 peg where sparse)'
        } else if (priceHistory && priceHistory.error) {
          notice += '; historical USD prices could not be loaded, so events remain unpriced'
        }
        if (normalized.unmapped.length) {
          notice += '; ' + normalized.unmapped.length + ' operation(s) need manual review'
        }
        if (scanned.truncated) {
          notice += '; scan stopped at the ' + HIVE_HISTORY_PAGES + '-page limit, so older rows were not read'
        }
        if (dropped) {
          notice += '; ' + dropped + ' oldest event(s) dropped to stay within the ' + MAX_COST_BASIS_EVENTS + '-event limit'
        }
        notice += '. Historical prices are daily market values; verify before filing.'
        this.hiveNotice = notice
        const warning = normalized.unmapped.length || normalized.warnings.length || scanned.truncated ||
          priceWarnings.length || dropped
        this.notify('Hive history loaded.', warning ? 'warning' : 'positive')
      } catch (error) {
        this.hiveNotice = error && error.message ? error.message : 'Could not load Hive history.'
        this.notify(this.hiveNotice, 'negative')
      } finally {
        this.hiveLoading = false
      }
    },
    exportTaxCsv () {
      const csv = resultToTaxCsv(this.result)
      if (!csv) return ''
      const canDownload = typeof document !== 'undefined' &&
        typeof Blob !== 'undefined' &&
        typeof URL !== 'undefined' &&
        typeof URL.createObjectURL === 'function'
      if (!canDownload) {
        this.notify('CSV is ready, but browser download is unavailable here.', 'warning')
        return csv
      }
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = taxCsvName(this.account)
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      setTimeout(() => URL.revokeObjectURL(url), 0)
      this.notify('Tax CSV downloaded.', 'positive')
      return csv
    }
  }
}
</script>

<style scoped>
.basis-page {
  padding: 24px 16px 64px;
  color: var(--c-text);
}

.basis-shell {
  max-width: 1180px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.basis-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.basis-heading {
  max-width: 760px;
}

.basis-heading h1 {
  margin: 0 0 6px;
  font-size: var(--fs-3xl, 2rem);
  line-height: 1.15;
  color: var(--c-text-strong);
}

.basis-subtitle {
  margin: 0 0 8px;
  color: var(--c-text-muted);
  line-height: 1.5;
}

.basis-scope {
  margin: 0;
  font-size: var(--fs-2xs, 0.78rem);
  color: var(--c-text-subtle);
}

.basis-scope-count {
  color: var(--c-text-muted);
}

.basis-disclaimer {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border: 1px solid var(--c-warning);
  background: color-mix(in srgb, var(--c-warning) 14%, var(--c-surface-2));
  border-radius: var(--radius-pill, 999px);
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs, 0.8rem);
  font-weight: 600;
}

.basis-card {
  border-radius: var(--radius-card, 14px);
  border-color: var(--border-subtle, var(--c-border-subtle));
  background: var(--c-card);
}

.basis-card-pad {
  padding: 18px;
}

.basis-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 16px;
}

.basis-method-select {
  min-width: 210px;
  max-width: 260px;
}

.basis-method-note {
  flex: 1 1 260px;
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs, 0.82rem);
}

.basis-stat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 12px;
}

.basis-stat {
  padding: 14px 16px;
  border-radius: var(--radius-md, 12px);
  border-color: var(--border-subtle, var(--c-border-subtle));
  background: var(--c-surface);
}

.basis-stat-label {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs, 0.76rem);
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.basis-stat-value {
  margin-top: 4px;
  color: var(--c-text-strong);
  font-size: 1.35rem;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.basis-stat-hint {
  margin-top: 4px;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs, 0.74rem);
}

.basis-section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px 16px;
  margin-bottom: 14px;
}

.basis-section-head h2 {
  margin: 0;
  font-size: 1.15rem;
  color: var(--c-text-strong);
}

.basis-section-note {
  margin: 4px 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs, 0.82rem);
  line-height: 1.45;
}

.basis-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.basis-form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 12px;
}

.basis-field-wide {
  grid-column: span 2;
}

@media (max-width: 640px) {
  .basis-field-wide {
    grid-column: span 1;
  }
}

.basis-form-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.basis-errors {
  margin: 0;
  padding: 10px 14px 10px 28px;
  border: 1px solid var(--c-negative);
  border-radius: var(--radius-md, 10px);
  background: var(--c-negative-soft);
  color: var(--c-negative);
  font-size: var(--fs-2xs, 0.82rem);
}

.basis-empty {
  padding: 16px;
  border: 1px dashed var(--border-subtle, var(--c-border-subtle));
  border-radius: var(--radius-md, 10px);
  color: var(--c-text-muted);
  text-align: center;
}

.basis-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--border-subtle, var(--c-border-subtle));
  border-radius: var(--radius-md, 10px);
}

.basis-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--fs-2xs, 0.8rem);
}

.basis-table th,
.basis-table td {
  padding: 8px 10px;
  border-bottom: 1px solid var(--border-subtle, var(--c-border-subtle));
  text-align: left;
  vertical-align: top;
  white-space: nowrap;
}

.basis-table th {
  background: var(--c-surface);
  color: var(--c-text-muted);
  font-weight: 600;
  font-size: var(--fs-2xs, 0.74rem);
  text-transform: uppercase;
  letter-spacing: 0.02em;
}

.basis-table tbody tr:last-child td {
  border-bottom: 0;
}

.basis-table .num {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.basis-table tr.is-editing td {
  background: var(--c-primary-soft);
}

.basis-note-cell {
  max-width: 260px;
  white-space: normal;
  overflow-wrap: anywhere;
  color: var(--c-text-muted);
}

.basis-actions-cell {
  display: flex;
  gap: 4px;
}

.basis-code {
  display: inline-block;
  padding: 4px 8px;
  border: 1px solid var(--c-code-border);
  border-radius: var(--radius-sm, 6px);
  background: var(--c-code-bg);
  color: var(--c-code-text);
  font-size: var(--fs-2xs, 0.78rem);
  overflow-wrap: anywhere;
}

.basis-csv-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.basis-csv-label {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs, 0.78rem);
  font-weight: 600;
}

.basis-csv-controls {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.basis-csv-file {
  max-width: 360px;
}

.basis-import-summary {
  margin: 12px 0 0;
  color: var(--c-text-soft);
  font-size: var(--fs-2xs, 0.84rem);
}

.basis-hint {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs, 0.84rem);
}

.basis-error-table td {
  color: var(--c-negative);
  white-space: normal;
}

.basis-subsection {
  margin-top: 16px;
}

.basis-subsection h3 {
  margin: 0 0 8px;
  font-size: 0.95rem;
  color: var(--c-text-strong);
}

.basis-warnings {
  margin: 0;
  padding-left: 20px;
  color: var(--c-warning);
  font-size: var(--fs-2xs, 0.82rem);
  line-height: 1.5;
}

.basis-footnote {
  margin: 10px 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs, 0.76rem);
}

.basis-badge {
  display: inline-flex;
  align-items: center;
  padding: 3px 10px;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-pill, 999px);
  background: var(--c-surface);
  color: var(--c-text-soft);
  font-size: var(--fs-2xs, 0.74rem);
  font-weight: 600;
}

.basis-badge.is-good {
  border-color: var(--c-positive);
  background: color-mix(in srgb, var(--c-positive) 16%, transparent);
  color: var(--c-positive-soft);
}

.basis-badge.is-warn {
  border-color: var(--c-warning);
  background: color-mix(in srgb, var(--c-warning) 16%, transparent);
  color: var(--c-warning-soft);
}

.basis-coverage-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px;
}

.basis-coverage-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border: 1px solid var(--border-subtle, var(--c-border-subtle));
  border-radius: var(--radius-md, 10px);
  background: var(--c-surface);
}

.basis-coverage-label {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs, 0.74rem);
}

.basis-coverage-item strong {
  color: var(--c-text-strong);
  font-size: 1.15rem;
}

.basis-ok {
  margin-top: 12px;
  padding: 10px 12px;
  border: 1px solid var(--c-positive);
  border-radius: var(--radius-md, 10px);
  background: color-mix(in srgb, var(--c-positive) 14%, transparent);
  color: var(--c-positive-soft);
  font-size: var(--fs-2xs, 0.84rem);
  font-weight: 600;
}

.is-positive {
  color: var(--c-positive);
}

.is-negative {
  color: var(--c-negative);
}

.is-gap-text {
  color: var(--c-warning);
}

.is-gap {
  color: var(--c-warning);
}
</style>
