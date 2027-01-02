<template>
  <q-page class="basis-page">
    <div class="basis-shell">
      <header class="basis-header">
        <div class="basis-heading">
          <h1>{{ $t('nav.links.basis.title') }}</h1>
          <p class="basis-subtitle">
            {{ $t('basisPage.subtitle') }}
          </p>
          <p class="basis-scope">
            {{ $t('basisPage.scopeLabel') }} <strong>{{ scopeLabel }}</strong>
            <span v-if="events.length" class="basis-scope-count"> · {{ $t('basisPage.scopeCount', { count: events.length, max: maxEvents }) }}</span>
          </p>
        </div>
        <div class="basis-disclaimer" role="note">
          <q-icon name="info" size="18px" />
          <span>{{ $t('basisPage.disclaimer') }}</span>
        </div>
      </header>

      <q-card flat bordered class="basis-card">
        <div class="basis-card-pad basis-toolbar">
          <q-select
            v-model="method"
            :options="methodOptions"
            :label="$t('basisPage.methodLabel')"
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
            :label="$t('basisPage.exportCsv')"
            :disable="!events.length"
            @click="exportTaxCsv"
          />
        </div>
      </q-card>

      <section class="basis-stat-grid" :aria-label="$t('basisPage.totalsLabel')">
        <q-card flat bordered class="basis-stat">
          <div class="basis-stat-label">{{ $t('basisPage.realizedGain') }}</div>
          <div class="basis-stat-value" :class="gainClass(result.totals.realizedGainUsd)">
            {{ fmtUsd(result.totals.realizedGainUsd) }}
          </div>
          <div class="basis-stat-hint">{{ $t('basisPage.disposalCount', { count: result.totals.disposalCount }) }}</div>
        </q-card>
        <q-card flat bordered class="basis-stat">
          <div class="basis-stat-label">{{ $t('basisPage.netProceeds') }}</div>
          <div class="basis-stat-value">{{ fmtUsd(result.totals.proceedsUsd) }}</div>
          <div class="basis-stat-hint">{{ $t('basisPage.afterFees') }}</div>
        </q-card>
        <q-card flat bordered class="basis-stat">
          <div class="basis-stat-label">{{ $t('basisPage.costBasisDisposed') }}</div>
          <div class="basis-stat-value">{{ fmtUsd(result.totals.costBasisUsd) }}</div>
          <div class="basis-stat-hint">{{ $t('basisPage.matchedLotsOnly') }}</div>
        </q-card>
        <q-card flat bordered class="basis-stat">
          <div class="basis-stat-label">{{ $t('basisPage.income') }}</div>
          <div class="basis-stat-value">{{ fmtUsd(result.totals.incomeUsd) }}</div>
          <div class="basis-stat-hint">{{ $t('basisPage.incomeCount', { count: result.totals.incomeCount }) }}</div>
        </q-card>
        <q-card flat bordered class="basis-stat">
          <div class="basis-stat-label">{{ $t('basisPage.fees') }}</div>
          <div class="basis-stat-value">{{ fmtUsd(result.totals.feesUsd) }}</div>
          <div class="basis-stat-hint">{{ $t('basisPage.feesHint') }}</div>
        </q-card>
        <q-card flat bordered class="basis-stat">
          <div class="basis-stat-label">{{ $t('basisPage.remainingBasis') }}</div>
          <div class="basis-stat-value" :class="{ 'is-gap': result.totals.remainingCostBasisUsd === null }">
            {{ fmtUsd(result.totals.remainingCostBasisUsd) }}
          </div>
          <div class="basis-stat-hint">{{ $t('basisPage.openLotCount', { count: result.lots.length }) }}</div>
        </q-card>
      </section>

      <q-card flat bordered class="basis-card">
        <div class="basis-card-pad">
          <div class="basis-section-head">
            <div>
              <h2>{{ formTitle }}</h2>
              <p class="basis-section-note">
                {{ $t('basisPage.formNote') }}
              </p>
            </div>
            <q-btn
              v-if="editingId"
              flat
              dense
              no-caps
              :label="$t('basisPage.cancelEdit')"
              @click="cancelEdit"
            />
          </div>

          <form class="basis-form" @submit.prevent="submitEvent">
            <div class="basis-form-grid">
              <q-input
                v-model="form.timestamp"
                type="datetime-local"
                step="1"
                :label="$t('basisPage.timestampLabel')"
                hint="YYYY-MM-DD HH:MM:SS UTC"
                outlined
                dense
              />
              <q-select
                v-model="form.type"
                :options="typeOptions"
                :label="$t('basisPage.eventType')"
                emit-value
                map-options
                outlined
                dense
              />
              <q-select
                v-model="form.asset"
                :options="assetOptions"
                :label="$t('basisPage.asset')"
                :hint="$t('basisPage.assetHint')"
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
                :label="$t('basisPage.quantity')"
                min="0"
                step="any"
                outlined
                dense
              />
              <q-input
                v-model="form.priceUsd"
                type="number"
                :label="$t('basisPage.priceLabel')"
                min="0"
                step="any"
                :placeholder="$t('basisPage.pricePlaceholder')"
                outlined
                dense
              />
              <q-input
                v-model="form.proceedsUsd"
                type="number"
                :label="$t('basisPage.proceedsLabel')"
                min="0"
                step="any"
                :hint="$t('basisPage.proceedsHint')"
                outlined
                dense
              />
              <q-input
                v-model="form.feeUsd"
                type="number"
                :label="$t('basisPage.feeLabel')"
                min="0"
                step="any"
                outlined
                dense
              />
              <q-input
                v-model="form.counterparty"
                type="text"
                :label="$t('basisPage.counterpartyLabel')"
                maxlength="64"
                outlined
                dense
              />
              <q-input
                v-model="form.txId"
                type="text"
                :label="$t('basisPage.txIdLabel')"
                maxlength="80"
                outlined
                dense
              />
              <q-input
                v-model="form.memo"
                type="text"
                :label="$t('basisPage.memoLabel')"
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
                :label="editingId ? $t('basisPage.saveChanges') : $t('basisPage.addEvent')"
              />
              <q-btn
                v-if="editingId"
                flat
                no-caps
                :label="$t('common.cancel')"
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
              <h2>{{ $t('basisPage.eventsTitle') }}</h2>
              <p class="basis-section-note">
                {{ $t('basisPage.eventsNote') }}
              </p>
            </div>
          </div>

          <div v-if="!eventRows.length" class="basis-empty">
            {{ $t('basisPage.eventsEmpty') }}
          </div>

          <div v-else class="basis-table-wrap">
            <table class="basis-table">
              <thead>
                <tr>
                  <th>{{ $t('basisPage.timeUtc') }}</th>
                  <th>{{ $t('basisPage.type') }}</th>
                  <th>{{ $t('basisPage.asset') }}</th>
                  <th class="num">{{ $t('basisPage.quantity') }}</th>
                  <th class="num">{{ $t('basisPage.price') }}</th>
                  <th class="num">{{ $t('basisPage.fee') }}</th>
                  <th>{{ $t('basisPage.source') }}</th>
                  <th>{{ $t('basisPage.noteCounterparty') }}</th>
                  <th>{{ $t('basisPage.actions') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="event in eventRows" :key="event.id" :class="{ 'is-editing': editingId === event.id }">
                  <td>{{ event.timestampLabel }}</td>
                  <td>{{ eventTypeLabel(event.type) }}</td>
                  <td><strong>{{ event.asset }}</strong></td>
                  <td class="num">{{ event.quantityLabel }}</td>
                  <td class="num" :class="{ 'is-gap-text': event.priceUsd === null }">{{ event.priceLabel }}</td>
                  <td class="num">{{ event.feeLabel }}</td>
                  <td>{{ event.source }}</td>
                  <td class="basis-note-cell">{{ event.noteLabel }}</td>
                  <td class="basis-actions-cell">
                    <q-btn flat dense no-caps size="sm" :label="$t('basisPage.edit')" @click="startEdit(event)" />
                    <q-btn flat dense no-caps size="sm" color="negative" :label="$t('common.remove')" @click="removeEvent(event)" />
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
              <h2>{{ $t('basisPage.csvTitle') }}</h2>
              <p class="basis-section-note">
                {{ $t('basisPage.csvNote') }}
              </p>
            </div>
          </div>

          <div class="basis-csv-header">
            <span class="basis-csv-label">{{ $t('basisPage.requiredHeader') }}</span>
            <code class="basis-code">{{ sampleHeader }}</code>
          </div>

          <div class="basis-csv-controls">
            <q-file
              v-model="csvFile"
              :label="$t('basisPage.chooseCsvFile')"
              accept=".csv,text/csv"
              outlined
              dense
              class="basis-csv-file"
              @update:model-value="onCsvFile"
            />
            <q-input
              v-model="csvText"
              type="textarea"
              :label="$t('basisPage.csvTextLabel')"
              :hint="$t('basisPage.csvPasteHint', { header: sampleHeader })"
              outlined
              autogrow
              input-style="min-height: 120px; font-family: monospace;"
            />
            <div class="basis-form-actions">
              <q-btn
                color="primary"
                unelevated
                no-caps
                :label="$t('basisPage.importCsv')"
                @click="importCsv()"
              />
            </div>
          </div>

          <p v-if="importSummary" class="basis-import-summary">{{ importSummary }}</p>

          <div v-if="importErrors.length" class="basis-table-wrap">
            <table class="basis-table basis-error-table">
              <thead>
                <tr>
                  <th>{{ $t('basisPage.row') }}</th>
                  <th>{{ $t('basisPage.line') }}</th>
                  <th>{{ $t('basisPage.field') }}</th>
                  <th>{{ $t('basisPage.message') }}</th>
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
              <h2>{{ $t('basisPage.hiveHistoryTitle') }}</h2>
              <p class="basis-section-note">
                {{ $t('basisPage.hiveHistoryNote', { days: hiveHistoryDays }) }}
              </p>
            </div>
            <q-btn
              color="primary"
              outline
              no-caps
              icon="history"
              :label="$t('basisPage.loadHiveHistory')"
              :loading="hiveLoading"
              :disable="!signedInAccount || hiveLoading"
              @click="loadHiveHistory"
            />
          </div>

          <p v-if="!signedInAccount" class="basis-hint">
            {{ $t('basisPage.hiveSignInHint') }}
          </p>
          <p v-if="hiveNotice" class="basis-import-summary">{{ hiveNotice }}</p>

          <div v-if="hiveUnmapped.length" class="basis-subsection">
            <h3>{{ $t('basisPage.unmappedTitle', { count: hiveUnmapped.length }) }}</h3>
            <div class="basis-table-wrap">
              <table class="basis-table">
                <thead>
                  <tr>
                    <th>{{ $t('basisPage.index') }}</th>
                    <th>{{ $t('basisPage.type') }}</th>
                    <th>{{ $t('basisPage.timestamp') }}</th>
                    <th>{{ $t('basisPage.txId') }}</th>
                    <th>{{ $t('basisPage.reason') }}</th>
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
            <h2>{{ $t('basisPage.summaryTitle') }}</h2>
          </div>
          <div v-if="!summaryRows.length" class="basis-empty">{{ $t('basisPage.summaryEmpty') }}</div>
          <div v-else class="basis-table-wrap">
            <table class="basis-table">
              <thead>
                <tr>
                  <th>{{ $t('basisPage.asset') }}</th>
                  <th class="num">{{ $t('basisPage.acquired') }}</th>
                  <th class="num">{{ $t('basisPage.disposed') }}</th>
                  <th class="num">{{ $t('basisPage.remainingQty') }}</th>
                  <th class="num">{{ $t('basisPage.proceeds') }}</th>
                  <th class="num">{{ $t('basisPage.costBasis') }}</th>
                  <th class="num">{{ $t('basisPage.realizedGainLabel') }}</th>
                  <th class="num">{{ $t('basisPage.income') }}</th>
                  <th class="num">{{ $t('basisPage.fees') }}</th>
                  <th class="num">{{ $t('basisPage.remainingBasisShort') }}</th>
                  <th class="num">{{ $t('basisPage.unmatchedQty') }}</th>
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
            <h2>{{ $t('basisPage.disposalsTitle') }}</h2>
            <span class="basis-badge">{{ result.method.toUpperCase() }}</span>
          </div>
          <div v-if="!result.disposals.length" class="basis-empty">
            {{ $t('basisPage.disposalsEmpty') }}
          </div>
          <div v-else class="basis-table-wrap">
            <table class="basis-table">
              <thead>
                <tr>
                  <th>{{ $t('basisPage.timeUtc') }}</th>
                  <th>{{ $t('basisPage.type') }}</th>
                  <th>{{ $t('basisPage.asset') }}</th>
                  <th class="num">{{ $t('basisPage.quantity') }}</th>
                  <th class="num">{{ $t('basisPage.matched') }}</th>
                  <th class="num">{{ $t('basisPage.unmatched') }}</th>
                  <th class="num">{{ $t('basisPage.proceeds') }}</th>
                  <th class="num">{{ $t('basisPage.costBasis') }}</th>
                  <th class="num">{{ $t('basisPage.realizedGain') }}</th>
                  <th class="num">{{ $t('basisPage.holdingDays') }}</th>
                  <th class="num">{{ $t('basisPage.lots') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="disposal in result.disposals" :key="disposal.eventId">
                  <td>{{ fmtTime(disposal.timestamp) }}</td>
                  <td>{{ eventTypeLabel(disposal.type) }}</td>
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
            {{ $t('basisPage.disposalsFootnote') }}
          </p>
        </div>
      </q-card>

      <q-card flat bordered class="basis-card">
        <div class="basis-card-pad">
          <div class="basis-section-head">
            <h2>{{ $t('basisPage.coverageTitle') }}</h2>
            <span class="basis-badge" :class="result.totals.complete ? 'is-good' : 'is-warn'">
              {{ result.totals.complete ? $t('basisPage.complete') : $t('basisPage.needsReview') }}
            </span>
          </div>

          <div class="basis-coverage-grid">
            <div class="basis-coverage-item">
              <span class="basis-coverage-label">{{ $t('basisPage.matchedDisposals') }}</span>
              <strong>{{ result.coverage.matchedEvents }}</strong>
            </div>
            <div class="basis-coverage-item">
              <span class="basis-coverage-label">{{ $t('basisPage.unmatchedDisposals') }}</span>
              <strong :class="{ 'is-gap-text': result.coverage.unmatchedEvents > 0 }">{{ result.coverage.unmatchedEvents }}</strong>
            </div>
            <div class="basis-coverage-item">
              <span class="basis-coverage-label">{{ $t('basisPage.missingPrices') }}</span>
              <strong :class="{ 'is-gap-text': result.coverage.unpricedEvents.length > 0 }">{{ result.coverage.unpricedEvents.length }}</strong>
            </div>
            <div class="basis-coverage-item">
              <span class="basis-coverage-label">{{ $t('basisPage.unmappedHiveOps') }}</span>
              <strong :class="{ 'is-gap-text': result.coverage.unknownOps.length > 0 }">{{ result.coverage.unknownOps.length }}</strong>
            </div>
            <div class="basis-coverage-item">
              <span class="basis-coverage-label">{{ $t('basisPage.invalidSkipped') }}</span>
              <strong :class="{ 'is-gap-text': result.coverage.invalidEvents > 0 }">{{ result.coverage.invalidEvents }}</strong>
            </div>
          </div>

          <div v-if="result.totals.complete && !hiveUnmapped.length && !allWarnings.length" class="basis-ok">
            {{ $t('basisPage.noGaps') }}
          </div>

          <div v-if="result.coverage.unmatchedSells.length" class="basis-subsection">
            <h3>{{ $t('basisPage.unmatchedDisposals') }}</h3>
            <div class="basis-table-wrap">
              <table class="basis-table">
                <thead>
                  <tr>
                    <th>{{ $t('basisPage.event') }}</th>
                    <th>{{ $t('basisPage.timeUtc') }}</th>
                    <th>{{ $t('basisPage.type') }}</th>
                    <th>{{ $t('basisPage.asset') }}</th>
                    <th class="num">{{ $t('basisPage.unmatchedQuantity') }}</th>
                    <th class="num">{{ $t('basisPage.requestedQuantity') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in result.coverage.unmatchedSells" :key="item.eventId + ':' + item.asset">
                    <td>{{ item.eventId }}</td>
                    <td>{{ fmtTime(item.timestamp) }}</td>
                    <td>{{ eventTypeLabel(item.type) }}</td>
                    <td><strong>{{ item.asset }}</strong></td>
                    <td class="num is-gap-text">{{ fmtQty(item.quantity) }}</td>
                    <td class="num">{{ fmtQty(item.requestedQuantity) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div v-if="result.coverage.unpricedEvents.length" class="basis-subsection">
            <h3>{{ $t('basisPage.missingPrices') }}</h3>
            <div class="basis-table-wrap">
              <table class="basis-table">
                <thead>
                  <tr>
                    <th>{{ $t('basisPage.event') }}</th>
                    <th>{{ $t('basisPage.timeUtc') }}</th>
                    <th>{{ $t('basisPage.type') }}</th>
                    <th>{{ $t('basisPage.asset') }}</th>
                    <th>{{ $t('basisPage.gap') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in result.coverage.unpricedEvents" :key="item.eventId + ':' + item.reason">
                    <td>{{ item.eventId }}</td>
                    <td>{{ fmtTime(item.timestamp) }}</td>
                    <td>{{ eventTypeLabel(item.type) }}</td>
                    <td><strong>{{ item.asset }}</strong></td>
                    <td>{{ item.reason }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div v-if="allWarnings.length" class="basis-subsection">
            <h3>{{ $t('basisPage.warnings') }}</h3>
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
import { formatNumber, t } from 'src/i18n'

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
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return t('basisPage.unknown')
  const number = Number(value)
  const abs = Math.abs(number)
  if (abs > 0 && abs < 0.01) {
    const sign = number < 0 ? '-' : ''
    return sign + '$' + abs.toPrecision(6).replace(/0+$/, '').replace(/\.$/, '')
  }
  return formatNumber(number, {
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
  return formatNumber(number, { maximumFractionDigits: 8 })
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
    reader.onerror = () => reject(new Error(t('basisPage.readFileError')))
    reader.readAsText(file)
  })
}

export default {
  name: 'BasisPage',
  data () {
    return {
      events: [],
      method: 'fifo',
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
    methodOptions () {
      return COST_BASIS_METHOD_OPTIONS.map(option => ({
        ...option,
        label: t('basisPage.methodLabels.' + option.value)
      }))
    },
    typeOptions () {
      return COST_BASIS_EVENT_TYPES.map(value => ({
        value,
        label: t('basisPage.eventTypes.' + value)
      }))
    },
    signedInAccount () {
      const username = this.$hiveStore && this.$hiveStore.user ? this.$hiveStore.user.username : ''
      return normalizeAccountName(username)
    },
    account () {
      return this.signedInAccount || 'local'
    },
    scopeLabel () {
      return this.signedInAccount ? '@' + this.signedInAccount : t('basisPage.localOnly')
    },
    sampleHeader () {
      return COST_BASIS_CSV_HEADER
    },
    maxEvents () {
      return MAX_COST_BASIS_EVENTS
    },
    methodDescription () {
      const known = COST_BASIS_METHOD_OPTIONS.some(option => option.value === this.method)
      return t('basisPage.methodDesc.' + (known ? this.method : 'fifo'))
    },
    formTitle () {
      return this.editingId ? t('basisPage.formEditTitle') : t('basisPage.formAddTitle')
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
        priceLabel: event.priceUsd === null ? t('basisPage.missingPrice') : formatUsdAmount(event.priceUsd),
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
      title: t('basisPage.metaTitle'),
      description: t('basisPage.metaDescription'),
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
    eventTypeLabel (value) {
      return COST_BASIS_EVENT_TYPES.includes(value) ? t('basisPage.eventTypes.' + value) : value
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
      this.notify(t('basisPage.notifyEventSaved'), 'positive')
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
      this.notify(t('basisPage.notifyEventRemoved'))
    },
    importCsv (text) {
      const raw = text === undefined ? this.csvText : text
      if (typeof raw !== 'string' || !raw.trim()) {
        this.importErrors = [{
          row: 0,
          line: 1,
          field: 'csv',
          message: t('basisPage.csvEmptyError')
        }]
        this.importSummary = ''
        return
      }
      const parsed = parseCostBasisCsv(raw)
      this.importErrors = parsed.errors
      if (!parsed.events.length) {
        this.importSummary = parsed.errors.length
          ? t('basisPage.importNoValid')
          : t('basisPage.importNone')
        return
      }
      const existingIds = new Set(this.events.map(event => event.id))
      const fresh = parsed.events.filter(event => !existingIds.has(event.id))
      const duplicates = parsed.events.length - fresh.length
      const merged = [...this.events, ...fresh]
      const saved = this.persistEvents(merged)
      const dropped = Math.max(0, merged.length - saved.length)
      let summary = t('basisPage.importSummary', { count: fresh.length })
      if (duplicates) summary += t('basisPage.importDuplicates', { count: duplicates })
      if (dropped) {
        summary += t('basisPage.importDropped', { count: dropped, max: MAX_COST_BASIS_EVENTS })
      }
      if (parsed.errors.length) {
        summary += t('basisPage.importErrors', { count: parsed.errors.length })
      }
      this.importSummary = summary + '.'
      this.notify(t('basisPage.notifyCsvImported'), parsed.errors.length ? 'warning' : 'positive')
    },
    async onCsvFile (file) {
      if (!file) return
      if (Number(file.size) > MAX_COST_BASIS_CSV_CHARS) {
        this.importErrors = [{
          row: 0,
          line: 1,
          field: 'csv',
          message: t('basisPage.csvTooLarge')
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
          message: error && error.message ? error.message : t('basisPage.readFileError')
        }]
        this.importSummary = ''
      }
    },
    async loadHiveHistory () {
      const account = this.signedInAccount
      if (!account) {
        this.hiveNotice = t('basisPage.hiveSignInNotice')
        return
      }
      if (this.hiveLoading) return
      this.hiveLoading = true
      this.hiveNotice = t('basisPage.hiveLoading', { days: HIVE_HISTORY_DAYS })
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
              this.hiveNotice = t('basisPage.hiveLoadingWitness', {
                days: HIVE_HISTORY_DAYS,
                pages: progress.pages,
                chunks: progress.chunks
              })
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
            : t('basisPage.priceServiceUnavailable')
          priceWarnings.push(t('basisPage.priceWarnNotLoaded', { message }))
        } else if (priceHistory) {
          if (Array.isArray(priceHistory.missing) && priceHistory.missing.length) {
            priceWarnings.push(t('basisPage.priceWarnUnavailable', {
              assets: priceHistory.missing.join(', ')
            }))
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

        let notice = t('basisPage.hiveNoticeScanned', {
          rows: scanned.scanned,
          pages: scanned.pages
        })
        if (producerResult.pages) {
          notice += t('basisPage.hiveNoticeWitness', {
            rows: producerResult.producerRewardRows,
            pages: producerResult.pages
          })
        }
        notice += t('basisPage.hiveNoticeWindow', {
          days: HIVE_HISTORY_DAYS,
          added: mergedResult.added
        })
        if (mergedResult.updated) {
          notice += t('basisPage.hiveNoticeUpdated', { count: mergedResult.updated })
        }
        if (mergedResult.removedLegacy) {
          notice += t('basisPage.hiveNoticeReplaced', { count: mergedResult.removedLegacy })
        }
        if (pricedEventCount) {
          notice += t('basisPage.hiveNoticePriced', { count: pricedEventCount })
        } else if (priceHistory && priceHistory.error) {
          notice += t('basisPage.hiveNoticePriceError')
        }
        if (normalized.unmapped.length) {
          notice += t('basisPage.hiveNoticeUnmapped', { count: normalized.unmapped.length })
        }
        if (scanned.truncated) {
          notice += t('basisPage.hiveNoticeTruncated', { max: HIVE_HISTORY_PAGES })
        }
        if (dropped) {
          notice += t('basisPage.hiveNoticeDropped', { count: dropped, max: MAX_COST_BASIS_EVENTS })
        }
        notice += t('basisPage.hiveNoticeFooter')
        this.hiveNotice = notice
        const warning = normalized.unmapped.length || normalized.warnings.length || scanned.truncated ||
          priceWarnings.length || dropped
        this.notify(t('basisPage.notifyHiveLoaded'), warning ? 'warning' : 'positive')
      } catch (error) {
        this.hiveNotice = error && error.message ? error.message : t('basisPage.hiveLoadError')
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
        this.notify(t('basisPage.csvDownloadUnavailable'), 'warning')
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
      this.notify(t('basisPage.taxCsvDownloaded'), 'positive')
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
