<template>
  <div class="withdraw-routes">
    <div v-if="loading" class="withdraw-status" role="status" aria-live="polite">
      <q-spinner size="14px" color="primary" aria-hidden="true" />
      <span>{{ $t('withdrawRoutes.loading') }}</span>
    </div>
    <div v-else-if="error" class="withdraw-error" role="alert">
      <q-icon name="error_outline" size="15px" aria-hidden="true" />
      <span>{{ error }}</span>
      <q-btn flat dense no-caps :label="$t('withdrawRoutes.retry')" color="primary" class="withdraw-error__retry" @click="getWithdrawRoutes()" />
    </div>
    <template v-else>
      <ul v-if="routes && routes.length" class="withdraw-list" :aria-label="$t('withdrawRoutes.listAria')">
        <li v-for="route in routes" :key="route.to_account + route.percent" class="withdraw-row">
          <router-link :to="'/@' + route.to_account" class="withdraw-row__account">@{{ route.to_account }}</router-link>
          <span class="withdraw-row__percent">{{ route.percent / 100 }}%</span>
          <span class="withdraw-row__mode" :class="route.auto_vest ? 'is-staked' : 'is-liquid'">
            {{ route.auto_vest ? $t('withdrawRoutes.staked') : $t('withdrawRoutes.liquid') }}
          </span>
          <q-btn
            v-if="loggedInUser === username"
            flat
            dense
            round
            size="sm"
            icon="close"
            color="red-4"
            class="withdraw-row__remove"
            :aria-label="$t('withdrawRoutes.removeAria', { account: route.to_account })"
            :title="$t('withdrawRoutes.removeTitle', { account: route.to_account })"
            @click="setWithdrawRoute(username, route.to_account, 0, false)"
          />
        </li>
      </ul>
      <p v-else class="withdraw-empty">
        <q-icon name="alt_route" size="15px" aria-hidden="true" />
        <span>{{ $t('withdrawRoutes.empty') }}</span>
      </p>
    </template>

    <div v-if="loggedInUser === username" class="withdraw-actions">
      <q-btn flat dense no-caps icon="add" color="primary" class="withdraw-actions__btn" :title="$t('withdrawRoutes.addTitle')">
        <q-popup-proxy>
          <q-card flat class="withdraw-editor">
            <div class="withdraw-editor__head">
              <div class="withdraw-editor__eyebrow">{{ $t('withdrawRoutes.rewardsEyebrow') }}</div>
              <h3 class="withdraw-editor__title">{{ $t('withdrawRoutes.addDialogTitle') }}</h3>
            </div>
            <div class="withdraw-editor__body">
              <q-input disable dense outlined :label="$t('withdrawRoutes.fromAccount')" v-model="newRoute.from_account" />
              <q-input dense outlined :label="$t('withdrawRoutes.toAccount')" v-model="newRoute.to_account" :rules="[val => !!val || $t('withdrawRoutes.required')]" />
              <div class="withdraw-editor__slider">
                <div class="withdraw-editor__slider-row">
                  <span>{{ $t('withdrawRoutes.percentage') }}</span>
                  <span class="withdraw-editor__slider-value">{{ newRoute.percent }}%</span>
                </div>
                <q-slider dense v-model="newRoute.percent" :min="0" :max="100" color="primary" :aria-label="$t('withdrawRoutes.percentageAria')" />
              </div>
              <q-checkbox left-label :label="$t('withdrawRoutes.autoVest')" v-model="newRoute.auto_vest" class="withdraw-editor__check" />
            </div>
            <div class="withdraw-editor__actions">
              <q-btn flat dense no-caps :label="$t('common.cancel')" color="grey" v-close-popup />
              <q-btn unelevated dense no-caps :label="$t('withdrawRoutes.addRoute')" color="primary" @click="setWithdrawRoute(username, newRoute.to_account, newRoute.percent * 100, newRoute.auto_vest)" v-close-popup />
            </div>
          </q-card>
        </q-popup-proxy>
      </q-btn>
      <q-btn flat dense round size="sm" icon="refresh" color="grey" class="withdraw-actions__refresh" :title="$t('withdrawRoutes.refresh')" :aria-label="$t('withdrawRoutes.refresh')" @click="getWithdrawRoutes()" />
    </div>
  </div>
</template>
<script>
import { t } from 'src/i18n'

export default {
  name: 'withdrawRoutes',
  data () {
    return {
      routes: null,
      loading: true,
      error: '',
      newRoute: { from_account: this.username, to_account: '', percent: 100, auto_vest: false }
    }
  },
  props: ['username'],
  computed: {
    loggedInUser: {
      get () { return this.$hiveStore.user.username }
    }
  },
  methods: {
    async getWithdrawRoutes () {
      this.loading = true
      this.error = ''
      try {
        const res = await this.$hive.api.getWithdrawRoutesAsync(this.username, 1)
        // A successful read with no rows is genuinely empty; anything else
        // would hide a failed read behind the empty-state message.
        this.routes = Array.isArray(res) ? res : []
      } catch (error) {
        this.error = (error && error.message) || t('withdrawRoutes.loadFailed')
      } finally {
        this.loading = false
      }
    },
    setWithdrawRoute (fromAccount, toAccount, percent, autoVest) {
      this.$hiveStore.addToQueue([this.username, 'active', ['set_withdraw_vesting_route', { from_account: fromAccount, to_account: toAccount, percent: percent, auto_vest: autoVest }]])
    }
  },
  mounted () {
    this.getWithdrawRoutes()
  }
}
</script>

<style scoped>
.withdraw-routes {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.withdraw-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.withdraw-row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  min-width: 0;
  padding: 0.35rem 0;
  border-top: 1px solid var(--border-subtle);
  font-size: var(--fs-xs);
}

.withdraw-row:first-child {
  border-top: 0;
}

.withdraw-row__account {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--c-link);
  font-weight: 600;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.withdraw-row__account:hover {
  text-decoration: underline;
}

.withdraw-row__percent {
  color: var(--c-text);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.withdraw-row__mode {
  padding: 0.05rem 0.4rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.03em;
  text-transform: uppercase;
}

.withdraw-row__mode.is-staked {
  border-color: color-mix(in srgb, var(--c-positive) 35%, transparent);
  color: var(--c-positive);
}

.withdraw-row__mode.is-liquid {
  border-color: color-mix(in srgb, var(--c-link) 30%, transparent);
  color: var(--c-link-hover);
}

.withdraw-row__remove {
  flex: none;
}

.withdraw-empty {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.withdraw-empty .q-icon {
  color: var(--c-text-faint);
}

.withdraw-status,
.withdraw-error {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0;
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.withdraw-status {
  color: var(--c-text-subtle);
}

.withdraw-error {
  color: var(--c-negative);
}

.withdraw-error__retry {
  margin-left: auto;
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.withdraw-actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  padding-top: 0.35rem;
  border-top: 1px solid var(--border-subtle);
}

.withdraw-actions__btn {
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  color: var(--c-link);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.withdraw-actions__btn:hover {
  border-color: color-mix(in srgb, var(--c-link) 40%, transparent);
  background: color-mix(in srgb, var(--c-link) 8%, transparent);
}

.withdraw-actions__refresh {
  margin-left: auto;
  color: var(--c-text-subtle);
}

.withdraw-editor {
  width: min(340px, 92vw);
  overflow: hidden;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
  box-shadow: var(--shadow-pop);
}

.withdraw-editor__head {
  padding: var(--space-3) var(--space-3) 0;
}

.withdraw-editor__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.withdraw-editor__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.withdraw-editor__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
}

.withdraw-editor__slider-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.withdraw-editor__slider-value {
  color: var(--c-text);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.withdraw-editor__check {
  font-size: var(--fs-xs);
}

.withdraw-editor__actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.3rem;
  padding: 0 var(--space-3) var(--space-3);
}
</style>
