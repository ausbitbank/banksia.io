<template>
  <q-table
    flat
    dense
    :rows="filteredPosts"
    :columns="postTableColumns"
    :visible-columns="postTableColumnsVisible"
    :row-key="row => row.post_id || (row.author + '/' + row.permlink)"
    :pagination="postTablePagination"
    separator="horizontal"
    :loading="loading"
    class="browse-table"
    :no-data-label="$t('browseTable.noData')"
  >
    <template v-slot:top>
      <div class="browse-table__top">
        <div class="browse-table__label">
          <q-icon name="table_rows" size="18px" aria-hidden="true" />
          {{ $t('browseTable.postsTable') }}
        </div>
        <div class="browse-table__actions">
          <q-select
            v-model="postTableColumnsVisible"
            multiple
            outlined
            dense
            options-dense
            :display-value="$q.lang.table.columns"
            emit-value
            map-options
            :options="postTableColumns"
            option-value="name"
            options-cover
            class="browse-table__columns"
            :aria-label="$t('browseTable.chooseColumns')"
          />
          <q-btn flat dense round icon="restart_alt" :aria-label="$t('browseTable.resetColumns')" :title="$t('browseTable.resetColumns')" @click="resetColumns" />
          <q-btn dense outline no-caps color="primary" icon="download" :label="$t('votesPage.exportCsv')" @click="exportTable" />
        </div>
      </div>
    </template>

    <template v-slot:header="props">
      <q-tr :props="props">
        <q-th auto-width />
        <q-th v-for="col in props.cols" :key="col.name" :props="props">{{ col.label }}</q-th>
      </q-tr>
    </template>

    <template v-slot:body="props">
      <q-tr :props="props">
        <q-td auto-width>
          <q-btn
            size="sm"
            color="primary"
            flat
            round
            dense
            @click="props.expand = !props.expand"
            :icon="props.expand ? 'expand_less' : 'expand_more'"
            :title="$t('browseTable.viewPost')"
            :aria-label="$t('browseTable.viewPostDetails')"
          />
        </q-td>
        <q-td v-for="col in props.cols" :key="col.name" :props="props">
          <template v-if="col.name === 'title'">
            <router-link
              :to="returnPostPath(props.row.author, props.row.permlink)"
              data-post-nav
            >
              {{ col.value }}
            </router-link>
            <q-badge v-if="aiDisclosureKind(props.row) === 'human'" color="positive" class="browse-table__ai">{{ $t('browseTable.humanBadge') }}</q-badge>
            <q-badge v-else-if="aiDisclosureKind(props.row) === 'ai'" color="info" class="browse-table__ai">{{ $t('browseTable.aiAssistedBadge') }}</q-badge>
          </template>
          <span v-else>{{ col.value }}</span>
        </q-td>
      </q-tr>
      <q-tr v-if="props.expand" :props="props">
        <q-td colspan="100%">
          <post-dialog :post="props.row" style="white-space: normal" />
        </q-td>
      </q-tr>
    </template>
  </q-table>
</template>

<style scoped>
.browse-table {
  border-radius: var(--radius-card);
  overflow: hidden;
}

.browse-table__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
  width: 100%;
  min-width: 0;
}

.browse-table__label {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.browse-table__ai {
  margin-left: 0.35rem;
  font-size: var(--fs-2xs);
  vertical-align: middle;
}

.browse-table__actions {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.browse-table__columns {
  min-width: 130px;
}

.browse-table :deep(td a) {
  color: var(--c-link);
}
</style>

<script>
import { defineAsyncComponent } from 'vue'
import dayjs from 'src/utils/dayjs'
import { exportFile } from 'quasar'
import { csvCell } from 'src/utils/csv'
import { aiDisclosureKind } from 'src/utils/aiDisclosure'
import { t } from 'src/i18n'

function wrapCsvValue (val, formatFn) {
  const formatted = formatFn !== undefined ? formatFn(val) : val
  return csvCell(formatted)
}

const DEFAULT_VISIBLE_COLUMNS = ['author', 'title', 'pending_payout_value', 'children', 'created']

export default {
  name: 'browseTable',
  props: ['filteredPosts', 'loading'],
  data () {
    return {
      postTableColumns: [
        { name: 'author', label: t('browseTable.colAuthor'), field: 'author', required: false, sortable: true, align: 'left' },
        { name: 'title', label: t('browseTable.colTitle'), field: row => row.title || t('browseTable.commentBy', { author: row.author }), format: val => `${String(val).substring(0, 100)}`, required: false, sortable: true, align: 'left' },
        { name: 'post_id', label: t('browseTable.colPostId'), field: 'post_id', required: false, sortable: true, align: 'left' },
        { name: 'permlink', label: t('browseTable.colPermlink'), field: 'permlink', required: false, sortable: true, align: 'left' },
        { name: 'created', label: t('browseTable.colCreated'), field: 'created', required: false, sortable: true, align: 'left', format: val => val ? dayjs.utc(val).format('D MMM YY') : '' },
        { name: 'payout_at', label: t('browseTable.colPayoutAt'), field: 'payout_at', required: false, sortable: true, align: 'left', format: val => val ? dayjs.utc(val).format('D MMM YY') : '' },
        { name: 'is_paidout', label: t('browseTable.colPaidOut'), field: 'is_paidout', required: false, sortable: true, align: 'left' },
        { name: 'payout', label: t('browseTable.colPayout'), field: 'payout', required: false, sortable: true, align: 'left' },
        { name: 'updated', label: t('browseTable.colUpdated'), field: 'updated', required: false, sortable: true, align: 'left', format: val => val ? dayjs.utc(val).format('D MMM YY') : '' },
        { name: 'children', label: t('browseTable.colComments'), field: 'children', required: false, sortable: true, align: 'left' },
        { name: 'category', label: t('browseTable.colCategory'), field: 'category', required: false, sortable: true, align: 'left' },
        { name: 'beneficiaries', label: t('browseTable.colBeneficiaries'), field: 'beneficiaries', format: val => Array.isArray(val) ? val.map(b => '@' + b.account + ' ' + Math.round(Number(b.weight) / 100) + '%').join(', ') : '', required: false, sortable: true, align: 'left' },
        { name: 'app', label: t('browseTable.colApp'), field: row => (row.json_metadata && row.json_metadata.app) || '', required: false, sortable: true, align: 'left' },
        { name: 'format', label: t('browseTable.colFormat'), field: row => (row.json_metadata && row.json_metadata.format) || '', required: false, sortable: true, align: 'left' },
        { name: 'total_votes', label: t('browseTable.colTotalVotes'), field: row => (row.stats && row.stats.total_votes) || '', required: false, sortable: true, align: 'left' },
        { name: 'flag_weight', label: t('browseTable.colFlagWeight'), field: row => (row.stats && row.stats.flag_weight) || '', required: false, sortable: true, align: 'left' },
        { name: 'author_reputation', label: t('browseTable.colAuthorReputation'), field: 'author_reputation', required: false, sortable: true, align: 'left' },
        { name: 'url', label: t('browseTable.colUrl'), field: 'url', required: false, sortable: true, align: 'left' },
        { name: 'community', label: t('browseTable.colCommunity'), field: 'community', required: false, sortable: true, align: 'left' },
        { name: 'community_title', label: t('browseTable.colCommunityTitle'), field: 'community_title', required: false, sortable: true, align: 'left' },
        { name: 'author_role', label: t('browseTable.colAuthorRole'), field: 'author_role', required: false, sortable: true, align: 'left' },
        { name: 'author_title', label: t('browseTable.colAuthorTitle'), field: 'author_title', required: false, sortable: true, align: 'left' },
        { name: 'tags', label: t('browseTable.colTags'), field: row => (row.json_metadata && Array.isArray(row.json_metadata.tags) ? row.json_metadata.tags.join(', ') : ''), required: false, sortable: false, align: 'left' },
        { name: 'pending_payout_value', label: t('browseTable.colPendingPayout'), field: 'pending_payout_value', required: false, sortable: true, sort: (a, b) => parseFloat(a) - parseFloat(b), align: 'left' },
        { name: 'author_payout_value', label: t('browseTable.colAuthorPayout'), field: 'author_payout_value', required: false, sortable: true, sort: (a, b) => parseFloat(a) - parseFloat(b), align: 'left' },
        { name: 'curator_payout_value', label: t('browseTable.colCuratorPayout'), field: 'curator_payout_value', required: false, sortable: true, sort: (a, b) => parseFloat(a) - parseFloat(b), align: 'left' }
      ],
      postTableColumnsVisible: [...DEFAULT_VISIBLE_COLUMNS],
      postTablePagination: { rowsPerPage: 0 }
    }
  },
  components: {
    postDialog: defineAsyncComponent(() => import('components/PostDialog.vue'))
  },
  watch: {
    postTableColumnsVisible (value) {
      if (!Array.isArray(value) || value.length === 0) {
        this.postTableColumnsVisible = ['author', 'title']
      }
    }
  },
  methods: {
    aiDisclosureKind,
    returnPostPath (author, permlink) { return '/@' + author + '/' + permlink },
    resetColumns () {
      this.postTableColumnsVisible = [...DEFAULT_VISIBLE_COLUMNS]
    },
    exportTable () {
      const content = [this.postTableColumns.map(col => wrapCsvValue(col.label))].concat(
        this.filteredPosts.map(row => this.postTableColumns.map(col => wrapCsvValue(
          typeof col.field === 'function'
            ? col.field(row)
            : row[col.field === undefined ? col.name : col.field],
          col.format
        )).join(','))
      ).join('\r\n')
      const status = exportFile('posts-export.csv', content, 'text/csv')
      if (status !== true) { this.$q.notify({ message: t('browseTable.browserDeniedDownload'), color: 'negative', icon: 'warning' }) }
    }
  },
  mounted () {
    const requested = String(this.$route.query.columns || '')
      .split(',')
      .map(name => name.trim())
      .filter(name => this.postTableColumns.some(column => column.name === name))

    if (requested.length) this.postTableColumnsVisible = requested
  }
}
</script>
