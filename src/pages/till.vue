<template>
  <q-page class="till-page">
    <div class="till-shell">
      <header class="till-head">
        <div class="till-head__text">
          <div class="till-eyebrow">Local merchant ledger</div>
          <h1 class="till-title">Till</h1>
          <p class="till-lede">
            Catalog, sales, printable receipts, transfer matching and refund reconciliation for one Hive account.
          </p>
        </div>
        <div class="till-head__account">
          <q-input
            v-model="accountInput"
            dense
            outlined
            label="Hive account"
            placeholder="alice"
            class="till-account-input"
            :error="Boolean(accountError)"
            :error-message="accountError"
            @keyup.enter="applyAccount"
          />
          <q-btn unelevated no-caps color="primary" icon="storefront" label="Open ledger" @click="applyAccount" />
          <q-btn
            v-if="validAccount"
            flat
            dense
            no-caps
            color="grey-6"
            icon="bolt"
            :to="'/@' + account + '/pos'"
            label="POS"
          />
        </div>
      </header>

      <q-banner class="till-notice" rounded>
        <template #avatar>
          <q-icon name="info" />
        </template>
        Local device ledger. Back up/export regularly; not a server ledger.
      </q-banner>

      <q-banner v-if="storageError" class="till-error" rounded role="alert">
        <template #avatar>
          <q-icon name="warning" />
        </template>
        {{ storageError }}
      </q-banner>

      <section v-if="!validAccount" class="till-card till-invalid">
        <q-icon name="error_outline" size="2em" aria-hidden="true" />
        <h2>That is not a valid Hive account</h2>
        <p>Open <code>/@account/till</code> with a real account name.</p>
      </section>

      <div v-else class="till-stack">
        <section class="till-card" aria-labelledby="till-catalog-title">
          <div class="till-card__head">
            <div>
              <div class="till-eyebrow">Catalog</div>
              <h2 id="till-catalog-title">Items</h2>
            </div>
            <div class="till-toolbar">
              <div class="till-default-asset">
                <span class="till-field-label">Default asset</span>
                <q-select
                  :model-value="ledger.settings.defaultAsset"
                  :options="assetOptions"
                  dense
                  outlined
                  emit-value
                  map-options
                  aria-label="Default asset"
                  class="till-small-select"
                  @update:model-value="setDefaultAsset"
                />
              </div>
              <q-toggle v-model="showArchived" dense label="Show archived" />
              <q-btn flat dense no-caps icon="download" color="grey-6" label="Export ledger" @click="exportLedgerJson" />
            </div>
          </div>

          <div class="till-catalog-grid">
            <form class="till-item-form" @submit.prevent="saveCatalogItem">
              <h3>{{ editingItemId ? 'Edit item' : 'Add item' }}</h3>
              <q-input v-model="itemForm.name" dense outlined label="Name" maxlength="120" />
              <q-input v-model="itemForm.sku" dense outlined label="SKU (optional)" maxlength="64" />
              <div class="till-form-grid">
                <q-input
                  v-model="itemForm.priceAmount"
                  dense
                  outlined
                  type="number"
                  min="0"
                  step="any"
                  label="Price"
                />
                <q-select
                  v-model="itemForm.priceAsset"
                  :options="assetOptions"
                  dense
                  outlined
                  emit-value
                  map-options
                  label="Asset"
                />
              </div>
              <div class="till-actions">
                <q-btn
                  unelevated
                  no-caps
                  color="primary"
                  type="submit"
                  :icon="editingItemId ? 'save' : 'add'"
                  :label="editingItemId ? 'Save item' : 'Add item'"
                />
                <q-btn v-if="editingItemId" flat no-caps label="Cancel" @click="cancelItemEdit" />
              </div>
            </form>

            <div class="till-item-list">
              <p v-if="!catalogItems.length" class="till-empty">No catalog items yet.</p>
              <article
                v-for="item in catalogItems"
                :key="item.id"
                class="till-item"
                :class="{ 'is-archived': !item.active }"
              >
                <div class="till-item__main">
                  <strong>{{ item.name }}</strong>
                  <span v-if="item.sku" class="till-muted">SKU {{ item.sku }}</span>
                  <span class="till-item__price">{{ formatAmount(item.price.amount, item.price.asset) }}</span>
                  <q-badge v-if="!item.active" color="grey-7" label="Archived" />
                </div>
                <div class="till-item__actions">
                  <q-btn
                    v-if="item.active"
                    unelevated
                    dense
                    no-caps
                    color="amber-9"
                    text-color="black"
                    icon="add_shopping_cart"
                    label="Add"
                    @click="addToSale(item)"
                  />
                  <q-btn flat dense no-caps icon="edit" label="Edit" @click="editCatalogItem(item)" />
                  <q-btn
                    v-if="item.active"
                    flat
                    dense
                    no-caps
                    color="negative"
                    icon="archive"
                    label="Archive"
                    @click="archiveItem(item)"
                  />
                  <q-btn
                    v-else
                    flat
                    dense
                    no-caps
                    color="primary"
                    icon="unarchive"
                    label="Restore"
                    @click="restoreItem(item)"
                  />
                </div>
              </article>
            </div>
          </div>
        </section>

        <section class="till-card" aria-labelledby="till-sale-builder-title">
          <div class="till-card__head">
            <div>
              <div class="till-eyebrow">Sale builder</div>
              <h2 id="till-sale-builder-title">New sale</h2>
            </div>
            <span class="till-muted">{{ cart.length }} line(s)</span>
          </div>

          <p v-if="!cart.length" class="till-empty">Add items from the catalog to start a sale.</p>
          <div v-else class="till-cart">
            <div v-for="(line, index) in cart" :key="line.itemId || index" class="till-cart-line">
              <div class="till-cart-line__name">
                <strong>{{ line.name }}</strong>
                <span class="till-muted">{{ formatAmount(line.unitPrice, saleAsset) }} each</span>
              </div>
              <div class="till-cart-line__qty">
                <q-btn flat dense round icon="remove" aria-label="Decrease quantity" @click="stepQuantity(line, -1)" />
                <q-input
                  :model-value="line.quantity"
                  type="number"
                  min="1"
                  dense
                  outlined
                  class="till-qty-input"
                  :aria-label="'Quantity for ' + line.name"
                  @update:model-value="value => setQuantity(line, value)"
                />
                <q-btn flat dense round icon="add" aria-label="Increase quantity" @click="stepQuantity(line, 1)" />
              </div>
              <div class="till-cart-line__subtotal">{{ formatAmount(lineSubtotal(line), saleAsset) }}</div>
              <q-btn
                flat
                dense
                round
                color="negative"
                icon="delete_outline"
                :aria-label="'Remove ' + line.name"
                @click="removeCartLine(index)"
              />
            </div>
          </div>

          <div class="till-form-grid">
            <q-select
              :model-value="saleAsset"
              :options="assetOptions"
              dense
              outlined
              emit-value
              map-options
              label="Sale asset"
              :disable="cart.length > 0"
              @update:model-value="changeSaleAsset"
            />
            <q-input v-model="saleMemo" dense outlined label="Sale note / memo" maxlength="300" />
          </div>

          <div class="till-total-row">
            <span>Total</span>
            <strong>{{ cartTotals.label }}</strong>
          </div>

          <div class="till-actions">
            <q-btn
              unelevated
              no-caps
              color="primary"
              icon="receipt_long"
              label="Record sale"
              :disable="!cart.length"
              @click="createSaleFromCart"
            />
            <q-btn flat no-caps color="grey-6" icon="clear" label="Clear" :disable="!cart.length" @click="clearCart" />
          </div>
        </section>

        <section class="till-card" aria-labelledby="till-sales-title">
          <div class="till-card__head">
            <div>
              <div class="till-eyebrow">Ledger</div>
              <h2 id="till-sales-title">Sales</h2>
            </div>
            <span class="till-muted">{{ filteredSales.length }} of {{ ledger.sales.length }}</span>
          </div>

          <div class="till-form-grid">
            <q-input v-model="filterDay" type="date" dense outlined label="Day (UTC)" clearable />
            <q-select
              v-model="filterStatus"
              :options="statusOptions"
              dense
              outlined
              emit-value
              map-options
              label="Status"
            />
          </div>

          <p v-if="!filteredSales.length" class="till-empty">No sales match this filter.</p>
          <div v-else class="till-sales-list">
            <button
              v-for="sale in filteredSales"
              :key="sale.id"
              type="button"
              class="till-sale-row"
              :class="{ 'is-selected': selectedSaleId === sale.id }"
              @click="selectSale(sale)"
            >
              <span class="till-sale-row__ref">{{ sale.saleRef }}</span>
              <span class="till-sale-row__date">{{ formatDate(sale.createdAt) }}</span>
              <span class="till-sale-row__total">{{ formatAmount(sale.total.amount, sale.total.asset) }}</span>
              <q-badge :color="statusColor(sale.status)" :label="statusLabel(sale.status)" />
            </button>
          </div>
        </section>

        <section
          v-if="selectedSale"
          class="till-card till-detail"
          aria-labelledby="till-detail-title"
        >
          <div class="till-card__head">
            <div>
              <div class="till-eyebrow">Sale detail</div>
              <h2 id="till-detail-title">{{ selectedSale.saleRef }}</h2>
            </div>
            <div class="till-actions">
              <q-btn flat dense no-caps icon="content_copy" label="Copy ref" @click="copySaleRef(selectedSale.saleRef)" />
              <q-btn flat dense no-caps icon="print" label="Print receipt" @click="printReceipt" />
              <q-btn flat dense no-caps icon="content_copy" label="Copy receipt" @click="copyReceiptText" />
              <q-btn flat dense no-caps icon="close" label="Close" @click="closeDetail" />
            </div>
          </div>

          <div class="till-detail-grid">
            <div class="till-detail__receipt">
              <div v-if="receipt" class="till-receipt" role="region" aria-label="Printable receipt">
                <div class="till-receipt__head">
                  <div>
                    <strong>{{ receipt.title }}</strong>
                    <span v-if="receipt.account" class="till-receipt__merchant">@{{ receipt.account }}</span>
                  </div>
                  <span class="till-receipt__status">{{ receipt.statusLabel }}</span>
                </div>
                <div class="till-receipt__meta">
                  <div><span>Sale</span><strong>{{ receipt.saleRef }}</strong></div>
                  <div><span>Date</span><span>{{ receipt.dateLabel }}</span></div>
                  <div v-if="receipt.refundOf"><span>Refund of</span><span>{{ receipt.refundOf }}</span></div>
                  <div v-if="receipt.refundedAtLabel"><span>Refunded</span><span>{{ receipt.refundedAtLabel }}</span></div>
                </div>
                <table class="till-receipt__table">
                  <thead>
                    <tr>
                      <th scope="col">Item</th>
                      <th scope="col">Qty</th>
                      <th scope="col">Unit</th>
                      <th scope="col">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(item, index) in receipt.items" :key="item.itemId || index">
                      <td>{{ item.name }}</td>
                      <td>{{ item.quantity }}</td>
                      <td>{{ item.unitPriceLabel }}</td>
                      <td>{{ item.subtotalLabel }}</td>
                    </tr>
                  </tbody>
                </table>
                <div class="till-receipt__total">
                  <span>Total</span>
                  <strong>{{ receipt.total.label }}</strong>
                </div>
                <p v-if="receipt.memo" class="till-receipt__note">Note: {{ receipt.memo }}</p>
                <p v-if="receipt.payment && receipt.payment.method" class="till-receipt__note">
                  Payment: {{ paymentSummary(receipt.payment) }}
                </p>
                <p v-if="receipt.invoice && receipt.invoice.rHash" class="till-receipt__note">
                  Invoice: {{ receipt.invoice.rHash }}
                </p>
                <p v-if="receipt.refundReason" class="till-receipt__note">Refund reason: {{ receipt.refundReason }}</p>
                <p class="till-receipt__foot">Local device ledger receipt. Not a server-issued receipt.</p>
              </div>
            </div>

            <div class="till-detail__controls">
              <div class="till-panel">
                <div class="till-kv">
                  <span>Status</span>
                  <q-badge :color="statusColor(selectedSale.status)" :label="statusLabel(selectedSale.status)" />
                </div>
                <div class="till-kv">
                  <span>Total</span>
                  <strong>{{ formatAmount(selectedSale.total.amount, selectedSale.total.asset) }}</strong>
                </div>
                <div class="till-kv">
                  <span>Recorded</span>
                  <span>{{ formatDate(selectedSale.createdAt) }}</span>
                </div>
                <div v-if="selectedSale.memo" class="till-kv">
                  <span>Note</span>
                  <span>{{ selectedSale.memo }}</span>
                </div>
                <div v-if="selectedSale.invoice && selectedSale.invoice.rHash" class="till-kv">
                  <span>Invoice hash</span>
                  <code>{{ selectedSale.invoice.rHash }}</code>
                </div>
                <div v-if="selectedSale.payment && selectedSale.payment.method" class="till-kv">
                  <span>Payment</span>
                  <span>{{ paymentSummary(receipt ? receipt.payment : {}) }}</span>
                </div>
                <div v-if="selectedSale.voidedAt" class="till-kv">
                  <span>Voided</span>
                  <span>{{ formatDate(selectedSale.voidedAt) }}</span>
                </div>
                <div v-if="selectedSale.refundOf" class="till-kv">
                  <span>Refund of</span>
                  <code>{{ selectedSale.refundOf }}</code>
                </div>
              </div>

              <div v-if="canPaySelected" class="till-panel">
                <h3>Mark paid manually</h3>
                <p class="till-muted">Records a local cash or off-chain payment. Nothing is broadcast.</p>
                <q-input v-model="manualTxId" dense outlined label="Transaction id (optional for cash)" maxlength="160" />
                <q-input v-model="manualFrom" dense outlined label="Payer Hive account (optional)" maxlength="60" />
                <q-input
                  v-model="manualAmount"
                  dense
                  outlined
                  type="number"
                  min="0"
                  step="any"
                  :label="'Amount (' + selectedSale.total.asset + ')'"
                />
                <div class="till-actions">
                  <q-btn
                    unelevated
                    no-caps
                    color="positive"
                    icon="check_circle"
                    label="Mark paid"
                    @click="recordManual"
                  />
                  <q-btn
                    v-if="selectedSale.status !== 'unmatched'"
                    flat
                    dense
                    no-caps
                    color="warning"
                    icon="help_outline"
                    label="Flag unmatched"
                    @click="flagUnmatched"
                  />
                  <q-btn
                    flat
                    dense
                    no-caps
                    color="negative"
                    icon="block"
                    label="Void sale"
                    @click="confirmVoid"
                  />
                </div>
              </div>

              <div v-if="canPaySelected" class="till-panel">
                <h3>Match incoming transfers</h3>
                <p class="till-muted">
                  Exact matches need the sale reference in the memo plus the same asset and amount. Matching never marks a sale automatically.
                </p>
                <div class="till-actions">
                  <q-btn
                    outline
                    dense
                    no-caps
                    color="primary"
                    icon="cloud_download"
                    label="Load recent history"
                    :loading="transfersLoading"
                    @click="loadTransfersFromChain"
                  />
                  <q-btn
                    flat
                    dense
                    no-caps
                    icon="delete_sweep"
                    label="Clear loaded"
                    :disable="!transfers.length"
                    @click="clearTransfers"
                  />
                </div>
                <q-input
                  v-model="transferText"
                  type="textarea"
                  autogrow
                  dense
                  outlined
                  label="Or paste transfer rows (JSON or CSV)"
                  class="till-transfer-input"
                />
                <div class="till-actions">
                  <q-btn
                    unelevated
                    dense
                    no-caps
                    color="primary"
                    icon="fact_check"
                    label="Normalize pasted rows"
                    :disable="!transferText.trim()"
                    @click="normalizePastedTransfers"
                  />
                </div>
                <p v-if="transfersError" class="till-warn" role="alert">{{ transfersError }}</p>
                <p v-if="transfers.length" class="till-muted">
                  {{ transfers.length }} incoming transfer(s) available. {{ transfersSource }}
                </p>

                <template v-if="matchResult">
                  <p v-if="matchResult.ambiguous" class="till-warn" role="alert">
                    Several exact matches reference {{ selectedSale.saleRef }}. Choose the correct transfer explicitly; nothing was picked automatically.
                  </p>
                  <template v-if="matchResult.matches.length">
                    <h4>{{ matchResult.matches.length === 1 ? 'Exact match' : 'Exact matches — choose one' }}</h4>
                    <article
                      v-for="transfer in matchResult.matches"
                      :key="transferKey(transfer)"
                      class="till-match till-match--exact"
                    >
                      <div class="till-match__head">
                        <strong>Exact match</strong>
                        <span>{{ formatAmount(transfer.amount, transfer.asset) }}</span>
                      </div>
                      <p class="till-match__meta">
                        @{{ transfer.from }} → @{{ transfer.to }} · {{ transfer.txId || 'no txid' }}<template v-if="transfer.timestamp"> · {{ transfer.timestamp }}</template>
                      </p>
                      <p v-if="transfer.memo" class="till-match__memo">{{ transfer.memo }}</p>
                      <q-btn
                        unelevated
                        dense
                        no-caps
                        color="positive"
                        icon="check"
                        label="Mark paid from this transfer"
                        :disable="!transfer.txId"
                        @click="markPaidFromTransfer(transfer)"
                      />
                    </article>
                  </template>
                  <template v-if="matchResult.nearMatches.length">
                    <h4>Near matches</h4>
                    <article
                      v-for="transfer in matchResult.nearMatches"
                      :key="'near-' + transferKey(transfer)"
                      class="till-match till-match--near"
                    >
                      <div class="till-match__head">
                        <strong>Near match</strong>
                        <span>{{ formatAmount(transfer.amount, transfer.asset) }}</span>
                      </div>
                      <p class="till-match__meta">
                        @{{ transfer.from }} → @{{ transfer.to }} · {{ transfer.txId || 'no txid' }}
                      </p>
                      <p class="till-match__reason">Mismatch: {{ matchReasonLabel(transfer.reasons) }}</p>
                      <p v-if="transfer.memo" class="till-match__memo">{{ transfer.memo }}</p>
                    </article>
                  </template>
                  <p
                    v-if="!matchResult.matches.length && !matchResult.nearMatches.length && transfers.length"
                    class="till-muted"
                  >
                    No transfer memo references {{ selectedSale.saleRef }}.
                  </p>
                </template>
              </div>

              <div v-if="selectedSale.status === 'paid' && !selectedSale.refundOf" class="till-panel">
                <h3>Refund</h3>
                <p class="till-muted">
                  Records a negative ledger entry and marks this sale refunded. It does not send or queue a transfer.
                </p>
                <q-input v-model="refundReason" dense outlined label="Refund reason (local)" maxlength="300" />
                <div class="till-actions">
                  <q-btn
                    unelevated
                    no-caps
                    color="negative"
                    icon="undo"
                    label="Refund sale"
                    @click="confirmRefund"
                  />
                </div>
              </div>

              <div v-else-if="selectedSale.status === 'refunded'" class="till-panel">
                <h3>{{ selectedSale.refundOf ? 'Refund entry' : 'Refund recorded' }}</h3>
                <p v-if="selectedSale.refundOf" class="till-muted">
                  This negative ledger entry refunds sale {{ selectedSale.refundOf }}. No separate transfer is drafted from a refund entry.
                </p>
                <template v-else>
                  <p class="till-muted">
                    Refund recorded {{ formatDate(selectedSale.refundedAt) }}<template v-if="selectedSale.refundReason"> · {{ selectedSale.refundReason }}</template>. Nothing has been queued or sent.
                  </p>
                  <div v-if="refundOpBody" class="till-transfer-op">
                    <div class="till-kv"><span>From</span><code>@{{ refundOpBody.from }}</code></div>
                    <div class="till-kv"><span>To</span><code>@{{ refundOpBody.to }}</code></div>
                    <div class="till-kv"><span>Amount</span><strong>{{ refundOpBody.amount }}</strong></div>
                    <div class="till-kv"><span>Memo</span><span>{{ refundOpBody.memo }}</span></div>
                  </div>
                  <q-btn
                    v-if="refundOpBody"
                    unelevated
                    no-caps
                    color="primary"
                    icon="playlist_add"
                    label="Add refund transfer to signing queue"
                    @click="queueRefundTransfer"
                  />
                  <p v-else class="till-muted">{{ selectedRefundUnavailable }}</p>
                  <p v-if="refundOpBody" class="till-muted">
                    Only adds a draft to the signing queue after you confirm. Review and sign it there; nothing is broadcast by Till.
                  </p>
                </template>
              </div>
            </div>
          </div>
        </section>

        <section class="till-card" aria-labelledby="till-close-title">
          <div class="till-card__head">
            <div>
              <div class="till-eyebrow">Reconciliation</div>
              <h2 id="till-close-title">Daily close</h2>
            </div>
            <q-btn
              unelevated
              no-caps
              color="primary"
              icon="download"
              label="Download CSV"
              :disable="!dailyReport.ok"
              @click="downloadDailyCsv"
            />
          </div>

          <div class="till-form-grid">
            <q-input v-model="closeDate" type="date" dense outlined label="Close date (UTC)" />
          </div>

          <div v-if="dailyReport.ok" class="till-close">
            <div class="till-close__summary">
              <div class="till-stat"><span>Sales</span><strong>{{ dailyReport.count }}</strong></div>
              <div class="till-stat"><span>Net entries</span><strong>{{ dailyReport.netCount }}</strong></div>
              <div class="till-stat"><span>Unmatched</span><strong>{{ dailyReport.unmatchedCount }}</strong></div>
              <div v-for="entry in dailyReportAssets" :key="entry.asset" class="till-stat">
                <span>{{ entry.asset }} net</span>
                <strong>{{ entry.label }}</strong>
              </div>
            </div>
            <div class="till-table-wrap">
              <table class="till-close__table">
                <thead>
                  <tr>
                    <th scope="col">Status</th>
                    <th scope="col">Count</th>
                    <th scope="col">Totals by asset</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in dailyReportStatuses" :key="row.status">
                    <td>{{ row.label }}</td>
                    <td>{{ row.count }}</td>
                    <td>{{ totalsLabel(row.totals) }}</td>
                  </tr>
                  <tr v-if="!dailyReportStatuses.length">
                    <td colspan="3" class="till-muted">No sales on this date.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          <p v-else class="till-warn" role="alert">{{ dailyReport.error }}</p>
        </section>
      </div>

      <footer class="till-foot">
        <span>Local device ledger. Back up/export regularly; not a server ledger.</span>
        <span v-if="validAccount">@{{ account }} · {{ ledger.sales.length }} sale(s) on this device</span>
      </footer>
    </div>
  </q-page>
</template>

<script>
import { copyToClipboard } from 'quasar'
import { formatDate } from 'src/i18n'
import { fetchAccountHistory } from 'src/services/chain/chainData'
import { isValidHiveAccount, normalizeAccount } from 'src/services/lightning'
import {
  TILL_ASSETS,
  TILL_SALE_STATUSES,
  archiveCatalogItem,
  createCatalogItem,
  createSale,
  dailyClose,
  dailyCloseToCsv,
  emptyTillLedger,
  formatTillAmount,
  loadTillLedger,
  markSalePaidByReference,
  markSaleUnmatched,
  matchIncomingTransfer,
  normalizeIncomingTransfers,
  parseTransferRowsText,
  receiptData,
  receiptText,
  recordManualPayment,
  refundSale,
  refundTransferOperation,
  roundTillAmount,
  saveTillLedgerDetailed,
  tillDateKey,
  tillStorageKey,
  tillStatusLabel,
  updateCatalogItem,
  updateTillSettings,
  voidSale
} from 'src/services/shop/till'
import { setPageMeta } from 'src/utils/pageMeta'

export default {
  name: 'AccountTill',
  data () {
    return {
      accountInput: '',
      accountError: '',
      ledger: emptyTillLedger(''),
      storageError: '',
      showArchived: false,
      itemForm: { name: '', sku: '', priceAmount: '', priceAsset: 'HBD' },
      editingItemId: '',
      cart: [],
      saleAsset: 'HBD',
      saleMemo: '',
      filterDay: '',
      filterStatus: '',
      selectedSaleId: '',
      manualTxId: '',
      manualFrom: '',
      manualAmount: '',
      transferText: '',
      transfers: [],
      transfersSource: '',
      transfersError: '',
      transfersLoading: false,
      refundReason: '',
      closeDate: tillDateKey(Date.now())
    }
  },
  computed: {
    account () {
      return normalizeAccount(this.$route.params.account)
    },
    validAccount () {
      return isValidHiveAccount(this.account)
    },
    assetOptions () {
      return TILL_ASSETS.map(asset => ({ label: asset, value: asset }))
    },
    statusOptions () {
      return [
        { label: 'All statuses', value: '' },
        ...TILL_SALE_STATUSES.map(status => ({ label: tillStatusLabel(status), value: status }))
      ]
    },
    catalogItems () {
      const items = Array.isArray(this.ledger.catalog) ? this.ledger.catalog : []
      const visible = this.showArchived ? items : items.filter(item => item.active)
      return visible
        .slice()
        .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name))
    },
    cartTotals () {
      const total = this.cart.reduce((sum, line) => sum + this.lineSubtotal(line), 0)
      const rounded = roundTillAmount(total, this.saleAsset)
      return { total: rounded, label: formatTillAmount(rounded, this.saleAsset) }
    },
    filteredSales () {
      const day = this.filterDay
      return (Array.isArray(this.ledger.sales) ? this.ledger.sales : [])
        .filter(sale => {
          if (this.filterStatus && sale.status !== this.filterStatus) return false
          if (day && tillDateKey(sale.createdAt) !== day) return false
          return true
        })
        .slice()
        .sort((a, b) => b.createdAt - a.createdAt || String(b.id).localeCompare(String(a.id)))
    },
    selectedSale () {
      return this.ledger.sales.find(sale => sale.id === this.selectedSaleId) || null
    },
    canPaySelected () {
      return Boolean(
        this.selectedSale &&
        !this.selectedSale.refundOf &&
        ['open', 'invoice', 'unmatched'].includes(this.selectedSale.status)
      )
    },
    receipt () {
      return this.selectedSale ? receiptData(this.selectedSale) : null
    },
    matchResult () {
      if (!this.selectedSale) return null
      return matchIncomingTransfer({
        transfers: this.transfers,
        sale: this.selectedSale,
        account: this.account
      })
    },
    selectedRefundOp () {
      if (!this.selectedSale) return null
      return refundTransferOperation(this.selectedSale)
    },
    refundOpBody () {
      return this.selectedRefundOp ? this.selectedRefundOp[1] : null
    },
    selectedRefundUnavailable () {
      if (!this.selectedSale) return ''
      if (this.selectedSale.refundOf) return 'This entry is the refund itself.'
      if (this.selectedSale.status !== 'refunded') return 'Record a refund first.'
      const payment = this.selectedSale.payment || {}
      const asset = this.selectedSale.total?.asset
      if (!payment.from) return 'No payer Hive account is recorded for this sale, so a Hive transfer cannot be drafted.'
      if (asset !== 'HBD' && asset !== 'HIVE') return 'Refund transfers can only be drafted for HBD or HIVE sales.'
      return 'This refund cannot be turned into a transfer with the stored details.'
    },
    dailyReport () {
      return dailyClose({ date: this.closeDate, sales: this.ledger.sales, account: this.account })
    },
    dailyReportAssets () {
      if (!this.dailyReport.ok) return []
      return Object.keys(this.dailyReport.byAsset).map(asset => ({
        asset,
        amount: this.dailyReport.byAsset[asset],
        label: formatTillAmount(this.dailyReport.byAsset[asset], asset)
      }))
    },
    dailyReportStatuses () {
      if (!this.dailyReport.ok) return []
      return Object.keys(this.dailyReport.byStatus).map(status => {
        const bucket = this.dailyReport.byStatus[status]
        return {
          status,
          label: tillStatusLabel(status),
          count: bucket.count,
          totals: Object.keys(bucket.byAsset).map(asset => ({
            asset,
            amount: bucket.byAsset[asset],
            label: formatTillAmount(bucket.byAsset[asset], asset)
          }))
        }
      })
    }
  },
  watch: {
    '$route.params.account': {
      immediate: true,
      handler () {
        this.syncAccount()
      }
    },
    selectedSaleId () {
      this.resetSaleDetailFields()
    }
  },
  mounted () {
    if (typeof window !== 'undefined') window.addEventListener('storage', this.onTillStorage)
  },
  beforeUnmount () {
    if (typeof window !== 'undefined') window.removeEventListener('storage', this.onTillStorage)
  },
  methods: {
    setMeta () {
      if (!this.validAccount) return
      setPageMeta({
        title: '@' + this.account + ' Till — local merchant ledger — banksia.io',
        description: 'Local device catalog, sales ledger, receipts and refund reconciliation for @' + this.account + '. No server ledger and no automatic signing.',
        url: '/@' + this.account + '/till'
      })
    },
    syncAccount () {
      const account = this.account
      this.accountInput = account
      this.accountError = ''
      this.storageError = ''
      this.cart = []
      this.saleMemo = ''
      this.editingItemId = ''
      this.showArchived = false
      this.selectedSaleId = ''
      this.transfers = []
      this.transfersSource = ''
      this.transfersError = ''
      this.transfersLoading = false
      this.transferText = ''
      this.filterDay = ''
      this.filterStatus = ''
      this.closeDate = tillDateKey(Date.now())
      if (!this.validAccount) {
        this.ledger = emptyTillLedger('')
        this.resetItemForm()
        return
      }
      this.ledger = loadTillLedger(account)
      this.saleAsset = this.ledger.settings.defaultAsset || 'HBD'
      this.resetItemForm()
      this.setMeta()
    },
    formatAmount (amount, asset) {
      return formatTillAmount(amount, asset)
    },
    statusLabel (status) {
      return tillStatusLabel(status)
    },
    statusColor (status) {
      if (status === 'paid') return 'positive'
      if (status === 'invoice') return 'info'
      if (status === 'unmatched') return 'warning'
      if (status === 'void') return 'grey-7'
      if (status === 'refunded') return 'negative'
      return 'primary'
    },
    formatDate (value) {
      if (!value) return ''
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return ''
      return formatDate(date, { dateStyle: 'medium', timeStyle: 'short' })
    },
    notifyError (message) {
      this.$q.notify({
        color: 'negative',
        message: message || 'Something went wrong.',
        position: 'top',
        timeout: 4000
      })
    },
    notifySuccess (message) {
      this.$q.notify({ color: 'positive', message, position: 'top', timeout: 2200 })
    },
    applyAccount () {
      const name = normalizeAccount(this.accountInput)
      if (!isValidHiveAccount(name)) {
        this.accountError = 'Enter a valid Hive account name (letters, numbers, dots or hyphens).'
        return
      }
      this.accountError = ''
      this.accountInput = name
      if (name === this.account) return
      this.$router.push('/@' + name + '/till').catch(() => {})
    },
    onTillStorage (event) {
      if (!this.validAccount) return
      if (event && event.key && event.key !== tillStorageKey(this.account)) return
      this.ledger = loadTillLedger(this.account)
      this.saleAsset = this.ledger.settings.defaultAsset || this.saleAsset || 'HBD'
      if (this.selectedSaleId && !this.ledger.sales.some(sale => sale.id === this.selectedSaleId)) {
        this.selectedSaleId = ''
      }
      if (this.editingItemId && !this.ledger.catalog.some(item => item.id === this.editingItemId)) {
        this.editingItemId = ''
        this.resetItemForm()
      }
    },
    commit (ledger) {
      const result = saveTillLedgerDetailed(ledger)
      if (!result.ok) {
        this.storageError = result.error || 'Could not save to local storage. Check browser storage and quota, and export a backup before continuing.'
        return false
      }
      this.ledger = result.ledger
      this.storageError = ''
      return true
    },
    commitOrNotify (ledger) {
      if (this.commit(ledger)) return true
      this.notifyError(this.storageError)
      return false
    },
    resetItemForm () {
      this.itemForm = { name: '', sku: '', priceAmount: '', priceAsset: this.saleAsset || 'HBD' }
    },
    editCatalogItem (item) {
      this.editingItemId = item.id
      this.itemForm = {
        name: item.name,
        sku: item.sku || '',
        priceAmount: String(item.price.amount),
        priceAsset: item.price.asset
      }
    },
    cancelItemEdit () {
      this.editingItemId = ''
      this.resetItemForm()
    },
    saveCatalogItem () {
      if (!this.validAccount) return
      const wasEditing = Boolean(this.editingItemId)
      const payload = {
        name: this.itemForm.name,
        sku: this.itemForm.sku,
        price: { asset: this.itemForm.priceAsset, amount: Number(this.itemForm.priceAmount) }
      }
      const result = wasEditing
        ? updateCatalogItem(this.ledger, { id: this.editingItemId, ...payload }, { now: Date.now() })
        : createCatalogItem(this.ledger, payload, { now: Date.now() })
      if (!result.ok) {
        this.notifyError(result.error)
        return
      }
      if (!this.commitOrNotify(result.ledger)) return
      this.editingItemId = ''
      this.resetItemForm()
      this.notifySuccess(wasEditing ? 'Item updated.' : 'Item added.')
    },
    archiveItem (item) {
      const result = archiveCatalogItem(this.ledger, { id: item.id }, { now: Date.now() })
      if (!result.ok) {
        this.notifyError(result.error)
        return
      }
      if (!this.commitOrNotify(result.ledger)) return
      this.notifySuccess('Item archived.')
    },
    restoreItem (item) {
      const result = updateCatalogItem(this.ledger, { id: item.id, active: true }, { now: Date.now() })
      if (!result.ok) {
        this.notifyError(result.error)
        return
      }
      if (!this.commitOrNotify(result.ledger)) return
      this.notifySuccess('Item restored.')
    },
    setDefaultAsset (asset) {
      if (!asset) return
      const result = updateTillSettings(this.ledger, { defaultAsset: asset }, { now: Date.now() })
      if (!result.ok) {
        this.notifyError(result.error)
        return
      }
      if (this.commit(result.ledger)) {
        if (!this.cart.length) this.saleAsset = result.ledger.settings.defaultAsset || asset
        if (!this.editingItemId) this.itemForm.priceAsset = result.ledger.settings.defaultAsset || asset
      } else {
        this.notifyError(this.storageError)
      }
    },
    lineSubtotal (line) {
      return roundTillAmount(Number(line.unitPrice) * Number(line.quantity), this.saleAsset)
    },
    addToSale (item) {
      if (!item || !item.active) return
      if (this.cart.length && item.price.asset !== this.saleAsset) {
        this.notifyError(`This item is priced in ${item.price.asset}. Clear the cart or switch the sale asset before adding it.`)
        return
      }
      if (!this.cart.length) this.saleAsset = item.price.asset
      const existing = this.cart.find(line => line.itemId === item.id)
      if (existing) {
        existing.quantity = Math.min(100000, Number(existing.quantity) + 1)
      } else {
        this.cart.push({
          itemId: item.id,
          name: item.name,
          unitPrice: item.price.amount,
          quantity: 1
        })
      }
    },
    setQuantity (line, value) {
      const quantity = Math.floor(Number(value))
      if (!Number.isFinite(quantity) || quantity < 1) line.quantity = 1
      else line.quantity = Math.min(100000, quantity)
    },
    stepQuantity (line, delta) {
      this.setQuantity(line, Number(line.quantity) + delta)
    },
    removeCartLine (index) {
      this.cart.splice(index, 1)
    },
    clearCart () {
      this.cart = []
      this.saleMemo = ''
    },
    changeSaleAsset (asset) {
      if (!asset) return
      if (this.cart.length) {
        this.notifyError('Clear the cart before changing the sale asset.')
        return
      }
      this.saleAsset = asset
    },
    createSaleFromCart () {
      if (!this.validAccount) return
      if (!this.cart.length) {
        this.notifyError('Add at least one item to the sale.')
        return
      }
      const result = createSale(this.ledger, {
        account: this.account,
        asset: this.saleAsset,
        memo: this.saleMemo,
        items: this.cart.map(line => ({ itemId: line.itemId, quantity: line.quantity }))
      }, { now: Date.now() })
      if (!result.ok) {
        this.notifyError(result.error)
        return
      }
      if (!this.commitOrNotify(result.ledger)) return
      this.cart = []
      this.saleMemo = ''
      this.selectedSaleId = result.sale.id
      this.notifySuccess('Sale ' + result.sale.saleRef + ' recorded.')
    },
    selectSale (sale) {
      this.selectedSaleId = sale.id
    },
    closeDetail () {
      this.selectedSaleId = ''
    },
    resetSaleDetailFields () {
      this.manualTxId = ''
      this.manualFrom = ''
      this.refundReason = ''
      this.transfersError = ''
      const sale = this.selectedSale
      this.manualAmount = sale ? String(sale.total.amount) : ''
    },
    copySaleRef (ref) {
      if (!ref) return
      copyToClipboard(String(ref)).then(ok => {
        if (ok) this.notifySuccess('Sale reference copied.')
        else this.notifyError('Could not copy the sale reference.')
      }).catch(() => {
        this.notifyError('Could not copy the sale reference.')
      })
    },
    copyReceiptText () {
      if (!this.selectedSale) return
      const text = receiptText(this.selectedSale)
      if (!text) {
        this.notifyError('No receipt is available.')
        return
      }
      copyToClipboard(text).then(ok => {
        if (ok) this.notifySuccess('Receipt text copied.')
        else this.notifyError('Could not copy the receipt.')
      }).catch(() => {
        this.notifyError('Could not copy the receipt.')
      })
    },
    printReceipt () {
      if (!this.selectedSale) return
      if (typeof window !== 'undefined' && typeof window.print === 'function') window.print()
    },
    paymentSummary (payment = {}) {
      const parts = []
      if (payment.method === 'manual') parts.push('Manual payment')
      else if (payment.method === 'bridge') parts.push('Bridge payment')
      if (payment.amountLabel) parts.push(payment.amountLabel)
      if (payment.from) parts.push('from @' + payment.from)
      if (payment.txId) parts.push('ref ' + payment.txId)
      return parts.join(' · ')
    },
    recordManual () {
      const sale = this.selectedSale
      if (!sale) return
      const result = recordManualPayment(this.ledger, {
        saleId: sale.id,
        txId: this.manualTxId,
        from: this.manualFrom,
        amount: Number(this.manualAmount),
        asset: sale.total.asset
      }, { now: Date.now() })
      if (!result.ok) {
        this.notifyError(result.error)
        return
      }
      if (!this.commitOrNotify(result.ledger)) return
      this.manualTxId = ''
      this.manualFrom = ''
      this.manualAmount = String(result.sale.total.amount)
      this.notifySuccess('Sale marked paid manually.')
    },
    flagUnmatched () {
      const sale = this.selectedSale
      if (!sale) return
      const result = markSaleUnmatched(this.ledger, {
        saleId: sale.id,
        reason: 'Flagged unmatched in Till.'
      }, { now: Date.now() })
      if (!result.ok) {
        this.notifyError(result.error)
        return
      }
      if (!this.commitOrNotify(result.ledger)) return
      this.notifySuccess('Sale flagged unmatched.')
    },
    confirmVoid () {
      const sale = this.selectedSale
      if (!sale || !this.canPaySelected) return
      this.$q.dialog({
        title: 'Void this sale?',
        message: `This marks ${sale.saleRef} void in the local ledger. Nothing is sent or queued.`,
        cancel: { flat: true, label: 'Cancel' },
        ok: { unelevated: true, color: 'negative', label: 'Void sale' },
        persistent: true
      }).onOk(() => {
        const result = voidSale(this.ledger, {
          saleId: sale.id,
          reason: 'Voided in Till.'
        }, { now: Date.now() })
        if (!result.ok) {
          this.notifyError(result.error)
          return
        }
        if (!this.commitOrNotify(result.ledger)) return
        this.notifySuccess('Sale voided.')
      })
    },
    async loadTransfersFromChain () {
      if (!this.validAccount || this.transfersLoading) return
      this.transfersLoading = true
      this.transfersError = ''
      try {
        const rows = await fetchAccountHistory(this.account, { from: -1, limit: 100, force: true })
        const incoming = normalizeIncomingTransfers(rows, { account: this.account })
        if (!incoming.length) {
          this.transfersError = 'No incoming HBD or HIVE transfers were found in the latest 100 history rows.'
        } else {
          this.transfers = normalizeIncomingTransfers([...incoming, ...this.transfers], { account: this.account })
          this.transfersSource = 'Loaded from the latest 100 Hive account history rows.'
        }
      } catch (error) {
        this.transfersError = error?.message || 'Could not load recent account history.'
      } finally {
        this.transfersLoading = false
      }
    },
    normalizePastedTransfers () {
      if (!this.transferText.trim()) return
      const parsed = parseTransferRowsText(this.transferText, { account: this.account })
      if (!parsed.length) {
        this.transfersError = 'No valid incoming transfer rows were found. Paste JSON or CSV with from, to, amount and memo columns (txid, asset, timestamp optional).'
        return
      }
      this.transfers = normalizeIncomingTransfers([...parsed, ...this.transfers], { account: this.account })
      this.transfersSource = 'Normalized from pasted rows.'
      this.transfersError = ''
      this.transferText = ''
      this.notifySuccess(parsed.length + ' incoming transfer(s) normalized.')
    },
    clearTransfers () {
      this.transfers = []
      this.transfersSource = ''
      this.transfersError = ''
    },
    transferKey (transfer) {
      if (transfer.txId) return transfer.txId
      return [
        transfer.block ?? '',
        transfer.opInTrx ?? '',
        transfer.timestamp || '',
        transfer.from,
        transfer.to,
        transfer.amount,
        transfer.asset,
        transfer.memo
      ].join('|')
    },
    matchReasonLabel (reasons) {
      const labels = { asset: 'asset mismatch', amount: 'amount mismatch' }
      return (Array.isArray(reasons) ? reasons : []).map(reason => labels[reason] || reason).join(', ')
    },
    markPaidFromTransfer (transfer) {
      const sale = this.selectedSale
      if (!sale || !transfer) return
      if (!transfer.txId) {
        this.notifyError('This transfer row has no transaction id, so it cannot be used as a payment reference.')
        return
      }
      const result = markSalePaidByReference(this.ledger, {
        saleId: sale.id,
        txId: transfer.txId,
        from: transfer.from,
        amount: transfer.amount,
        asset: transfer.asset,
        method: 'bridge'
      }, { now: Date.now() })
      if (!result.ok) {
        this.notifyError(result.error)
        return
      }
      if (!this.commitOrNotify(result.ledger)) return
      this.manualTxId = ''
      this.manualFrom = ''
      this.notifySuccess('Sale marked paid from transfer ' + transfer.txId + '.')
    },
    confirmRefund () {
      const sale = this.selectedSale
      if (!sale || sale.status !== 'paid' || sale.refundOf) return
      this.$q.dialog({
        title: 'Record a refund?',
        message: `This records a ${formatTillAmount(sale.total.amount, sale.total.asset)} refund ledger entry for ${sale.saleRef} and marks the sale refunded. It does not send or queue anything.`,
        cancel: { flat: true, label: 'Cancel' },
        ok: { unelevated: true, color: 'negative', label: 'Record refund' },
        persistent: true
      }).onOk(() => {
        const result = refundSale(this.ledger, {
          saleId: sale.id,
          reason: this.refundReason
        }, { now: Date.now() })
        if (!result.ok) {
          this.notifyError(result.error)
          return
        }
        if (!this.commitOrNotify(result.ledger)) return
        this.refundReason = ''
        this.notifySuccess('Refund recorded. Review the explicit transfer below.')
      })
    },
    queueRefundTransfer () {
      const op = this.selectedRefundOp
      if (!op) {
        this.notifyError('No refund transfer can be drafted for this sale.')
        return
      }
      const body = op[1]
      this.$q.dialog({
        title: 'Add refund transfer to signing queue?',
        message: `Draft a transfer of ${body.amount} from @${body.from} to @${body.to} with memo "${body.memo}". Nothing is broadcast until you review and sign it in the signing queue.`,
        cancel: { flat: true, label: 'Cancel' },
        ok: { unelevated: true, color: 'primary', label: 'Add to signing queue' },
        persistent: true
      }).onOk(() => {
        try {
          if (!this.$hiveStore || typeof this.$hiveStore.addToQueue !== 'function') {
            throw new Error('Signing queue is not available.')
          }
          this.$hiveStore.addToQueue([this.account, 'active', op])
          this.$q.notify({
            message: 'Refund transfer queued. Review and sign it in the signing queue.',
            color: 'orange-9',
            textColor: 'black',
            icon: 'playlist_add',
            timeout: 5000,
            position: 'top'
          })
        } catch (error) {
          this.notifyError(error?.message || 'Could not add the refund transfer to the queue.')
        }
      })
    },
    totalsLabel (totals) {
      return (Array.isArray(totals) ? totals : []).map(total => total.label).join(', ')
    },
    downloadText (filename, text, type) {
      if (typeof window === 'undefined' || typeof document === 'undefined') return
      const blob = new Blob([text], { type })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      setTimeout(() => URL.revokeObjectURL(url), 0)
    },
    downloadDailyCsv () {
      const report = dailyClose({ date: this.closeDate, sales: this.ledger.sales, account: this.account })
      if (!report.ok) {
        this.notifyError(report.error)
        return
      }
      this.downloadText(
        `till-daily-close-${this.account}-${report.date}.csv`,
        dailyCloseToCsv(report),
        'text/csv;charset=utf-8'
      )
    },
    exportLedgerJson () {
      if (!this.validAccount) return
      const payload = JSON.stringify({ ...this.ledger, exportedAt: new Date().toISOString() }, null, 2)
      this.downloadText(
        `banksia-till-${this.account}-${tillDateKey(Date.now())}.json`,
        payload,
        'application/json;charset=utf-8'
      )
      this.notifySuccess('Ledger export downloaded.')
    }
  }
}
</script>

<style scoped>
.till-page {
  padding: var(--space-4) var(--space-3) 4rem;
}

.till-shell {
  width: min(1150px, 100%);
  margin: 0 auto;
}

.till-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
  margin-bottom: var(--space-4);
}

.till-head__text {
  min-width: 0;
}

.till-eyebrow {
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.till-title {
  margin: 0.15rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-2xl);
  line-height: 1.1;
}

.till-lede {
  max-width: 62ch;
  margin: 0.4rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.till-head__account {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.till-account-input {
  width: min(240px, 70vw);
}

.till-notice,
.till-error {
  margin-bottom: var(--space-3);
  border: 1px solid var(--border-subtle);
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
}

.till-error {
  border-color: color-mix(in srgb, var(--c-negative) 40%, transparent);
  background: color-mix(in srgb, var(--c-negative) 12%, transparent);
  color: var(--c-negative);
}

.till-stack {
  display: grid;
  gap: var(--space-3);
}

.till-card {
  padding: 1rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.till-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin-bottom: 0.75rem;
}

.till-card__head h2 {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-md);
}

.till-card h3 {
  margin: 0 0 0.5rem;
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.till-card h4 {
  margin: 0.75rem 0 0.4rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.till-muted {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.till-empty {
  margin: 0;
  padding: 0.75rem;
  border: 1px dashed var(--border-subtle);
  border-radius: var(--radius-md);
  color: var(--c-text-faint);
  font-size: var(--fs-sm);
}

.till-warn {
  margin: 0.5rem 0;
  color: var(--c-warning-soft);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.till-toolbar {
  display: flex;
  align-items: end;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.till-default-asset {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.till-field-label {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.till-small-select {
  min-width: 110px;
}

.till-form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 0.6rem;
  margin: 0.6rem 0;
}

.till-actions {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  margin-top: 0.5rem;
}

.till-catalog-grid {
  display: grid;
  grid-template-columns: minmax(220px, 300px) minmax(0, 1fr);
  gap: var(--space-3);
  align-items: start;
}

.till-item-form {
  display: grid;
  gap: 0.5rem;
  padding: 0.75rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-shadow) 18%, transparent);
}

.till-item-list {
  display: grid;
  gap: 0.4rem;
}

.till-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  flex-wrap: wrap;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
}

.till-item.is-archived {
  opacity: 0.65;
}

.till-item__main {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  flex-wrap: wrap;
  min-width: 0;
}

.till-item__price {
  color: var(--c-warning-soft);
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

.till-item__actions {
  display: flex;
  align-items: center;
  gap: 0.2rem;
  flex-wrap: wrap;
}

.till-cart {
  display: grid;
  gap: 0.35rem;
  margin-bottom: 0.5rem;
}

.till-cart-line {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto auto;
  align-items: center;
  gap: 0.5rem;
  padding: 0.4rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
}

.till-cart-line__name {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.till-cart-line__qty {
  display: flex;
  align-items: center;
  gap: 0.1rem;
}

.till-qty-input {
  width: 76px;
}

.till-cart-line__subtotal {
  min-width: 90px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.till-total-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.55rem 0;
  border-top: 1px solid var(--border-subtle);
  font-variant-numeric: tabular-nums;
}

.till-total-row strong {
  color: var(--c-warning-soft);
  font-size: var(--fs-md);
}

.till-sales-list {
  display: grid;
  gap: 0.35rem;
  max-height: 360px;
  overflow: auto;
}

.till-sale-row {
  display: grid;
  grid-template-columns: minmax(150px, 1.2fr) minmax(130px, 1fr) minmax(100px, auto) auto;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--c-text);
  text-align: left;
  cursor: pointer;
  font: inherit;
}

.till-sale-row:hover,
.till-sale-row:focus-visible {
  border-color: color-mix(in srgb, var(--c-primary) 55%, transparent);
}

.till-sale-row.is-selected {
  border-color: var(--c-primary);
  background: color-mix(in srgb, var(--c-primary) 12%, transparent);
}

.till-sale-row__ref {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--fs-xs);
}

.till-sale-row__date {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.till-sale-row__total {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.till-detail-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-3);
  align-items: start;
}

.till-receipt {
  padding: 0.9rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
  font-size: var(--fs-xs);
}

.till-receipt__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
  padding-bottom: 0.5rem;
  border-bottom: 1px solid var(--border-subtle);
}

.till-receipt__head strong {
  display: block;
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.till-receipt__merchant {
  color: var(--c-text-subtle);
}

.till-receipt__status {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.till-receipt__meta {
  display: grid;
  gap: 0.25rem;
  padding: 0.5rem 0;
}

.till-receipt__meta > div {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
}

.till-receipt__meta span:first-child {
  color: var(--c-text-subtle);
}

.till-receipt__table {
  width: 100%;
  border-collapse: collapse;
  margin: 0.25rem 0 0.5rem;
  font-variant-numeric: tabular-nums;
}

.till-receipt__table th,
.till-receipt__table td {
  padding: 0.25rem 0.2rem;
  border-bottom: 1px solid var(--border-subtle);
  text-align: left;
  vertical-align: top;
}

.till-receipt__table th {
  color: var(--c-text-subtle);
  font-weight: 500;
}

.till-receipt__table th:nth-child(n + 2),
.till-receipt__table td:nth-child(n + 2) {
  text-align: right;
  white-space: nowrap;
}

.till-receipt__total {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.45rem 0;
  border-top: 2px solid var(--border-subtle);
  font-size: var(--fs-sm);
  font-variant-numeric: tabular-nums;
}

.till-receipt__note {
  margin: 0.3rem 0;
  color: var(--c-text-subtle);
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.till-receipt__foot {
  margin: 0.6rem 0 0;
  padding-top: 0.4rem;
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.till-detail__controls {
  display: grid;
  gap: 0.6rem;
}

.till-panel {
  padding: 0.7rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-shadow) 16%, transparent);
}

.till-panel p {
  margin: 0.3rem 0;
  line-height: 1.45;
}

.till-kv {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.6rem;
  padding: 0.25rem 0;
  font-size: var(--fs-xs);
}

.till-kv > span:first-child {
  color: var(--c-text-subtle);
  flex: 0 0 auto;
}

.till-kv code {
  overflow-wrap: anywhere;
  text-align: right;
}

.till-transfer-input {
  margin-top: 0.4rem;
}

.till-match {
  display: grid;
  gap: 0.3rem;
  margin-top: 0.45rem;
  padding: 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
}

.till-match--exact {
  border-color: color-mix(in srgb, var(--c-positive) 50%, transparent);
}

.till-match--near {
  border-color: color-mix(in srgb, var(--c-warning) 45%, transparent);
}

.till-match__head {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: var(--fs-xs);
}

.till-match__meta,
.till-match__memo,
.till-match__reason {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.till-match__reason {
  color: var(--c-warning-soft);
}

.till-transfer-op {
  display: grid;
  gap: 0.15rem;
  margin: 0.5rem 0;
  padding: 0.5rem;
  border: 1px solid color-mix(in srgb, var(--c-primary) 35%, transparent);
  border-radius: var(--radius-sm);
}

.till-close__summary {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin: 0.6rem 0;
}

.till-stat {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 110px;
  padding: 0.5rem 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  font-size: var(--fs-xs);
}

.till-stat span {
  color: var(--c-text-subtle);
}

.till-stat strong {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-variant-numeric: tabular-nums;
}

.till-table-wrap {
  overflow-x: auto;
}

.till-close__table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--fs-xs);
}

.till-close__table th,
.till-close__table td {
  padding: 0.4rem 0.35rem;
  border-bottom: 1px solid var(--border-subtle);
  text-align: left;
}

.till-close__table th {
  color: var(--c-text-subtle);
  font-weight: 500;
}

.till-invalid {
  display: grid;
  justify-items: center;
  gap: 0.4rem;
  text-align: center;
  color: var(--c-text-subtle);
}

.till-invalid h2 {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-md);
}

.till-foot {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin-top: var(--space-4);
  padding-top: var(--space-2);
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
}

@media (max-width: 760px) {
  .till-catalog-grid,
  .till-detail-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .till-sale-row {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .till-sale-row__date,
  .till-sale-row__total {
    display: none;
  }
}

@media print {
  :global(body *) {
    visibility: hidden !important;
  }

  .till-receipt,
  .till-receipt * {
    visibility: visible !important;
  }

  .till-receipt {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    max-width: 760px;
    margin: 0 auto;
    padding: 1rem;
    border: 0;
    background: var(--c-print-bg, #fff);
    color: var(--c-print-ink);
  }

  :global(.q-page) {
    min-height: 0 !important;
    padding: 0 !important;
  }
}
</style>
