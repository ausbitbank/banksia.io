<template>
  <section class="owner-workflow" aria-labelledby="owner-workflow-title">
    <div class="owner-workflow__head">
      <div>
        <div class="recovery-card__eyebrow">{{ $t('ownerWorkflow.eyebrow') }}</div>
        <h2 id="owner-workflow-title" class="recovery-card__title">{{ $t('ownerWorkflow.title') }}</h2>
        <p class="owner-workflow__copy">
          {{ $t('ownerWorkflow.copy') }}
        </p>
      </div>
      <span class="owner-workflow__badge" :class="{ 'owner-workflow__badge--ready': Boolean(operation) }">
        {{ operation ? $t('ownerWorkflow.operationReady') : $t('ownerWorkflow.stepOneOfThree') }}
      </span>
    </div>

    <q-tabs
      v-model="tab"
      dense
      no-caps
      align="left"
      class="owner-workflow__tabs"
      active-color="primary"
      indicator-color="primary"
    >
      <q-tab name="prepare" :label="$t('ownerWorkflow.tabPrepare')" />
      <q-tab name="sign" :label="$t('ownerWorkflow.tabSign')" :disable="!operation" />
      <q-tab name="templates" :label="$t('ownerWorkflow.tabTemplates')" />
    </q-tabs>

    <q-tab-panels v-model="tab" :animated="false" keep-alive class="owner-workflow__panels">
      <q-tab-panel name="prepare" class="owner-workflow__panel">
        <owner-operation-panel
          id="recovery-owner"
          ref="ownerPanel"
          :account="account"
          :owner-history="ownerHistory"
          :pending-request="pendingRequest"
          @operation="onOperation"
        />
      </q-tab-panel>

      <q-tab-panel name="sign" class="owner-workflow__panel">
        <offline-signer-panel
          v-if="operation"
          id="recovery-offline-signer"
          :account="account"
          :operation="operation"
          :owner-history="ownerHistory"
        />
        <q-card v-else flat bordered class="home-card owner-workflow__empty">
          <q-card-section>
            <q-icon name="arrow_back" size="22px" color="primary" aria-hidden="true" />
            <h3>{{ $t('ownerWorkflow.emptyTitle') }}</h3>
            <p>{{ $t('ownerWorkflow.emptyBody') }}</p>
            <q-btn no-caps color="primary" :label="$t('ownerWorkflow.goToPrepare')" @click="tab = 'prepare'" />
          </q-card-section>
        </q-card>
      </q-tab-panel>

      <q-tab-panel name="templates" class="owner-workflow__panel">
        <owner-template-card :account-name="account?.name || ''" @apply="onApplyTemplate" />
      </q-tab-panel>
    </q-tab-panels>

    <p class="owner-workflow__note">
      {{ $t('ownerWorkflow.noteBefore') }}
      <router-link :to="authoritiesLink">{{ $t('ownerWorkflow.permissionsEditor') }}</router-link>
      {{ $t('ownerWorkflow.noteAfter') }}
    </p>
  </section>
</template>

<script>
import OwnerOperationPanel from 'components/recovery/OwnerOperationPanel.vue'
import OfflineSignerPanel from 'components/recovery/OfflineSignerPanel.vue'
import OwnerTemplateCard from 'components/recovery/OwnerTemplateCard.vue'

export default {
  name: 'OwnerWorkflow',
  components: { OwnerOperationPanel, OfflineSignerPanel, OwnerTemplateCard },
  props: {
    account: { type: Object, default: null },
    ownerHistory: { type: Array, default: () => [] },
    pendingRequest: { type: Object, default: null }
  },
  data () {
    return {
      tab: 'prepare',
      operation: null
    }
  },
  computed: {
    authoritiesLink () {
      return this.account?.name ? '/@' + this.account.name + '#authorities' : '/'
    }
  },
  watch: {
    'account.name' () {
      this.tab = 'prepare'
      this.operation = null
    }
  },
  methods: {
    onOperation (operation) {
      this.operation = operation || null
    },
    setMode (mode) {
      this.tab = 'prepare'
      this.$nextTick(() => this.$refs.ownerPanel?.setMode(mode))
    },
    applyOwnerKey (authority) {
      this.tab = 'prepare'
      this.$nextTick(() => this.$refs.ownerPanel?.applyOwnerKey(authority))
    },
    applyKeySet (payload) {
      this.tab = 'prepare'
      this.$nextTick(() => this.$refs.ownerPanel?.applyKeySet(payload))
    },
    onApplyTemplate ({ authority }) {
      if (!authority) return
      this.tab = 'prepare'
      this.$nextTick(() => this.$refs.ownerPanel?.applyOwnerKey(authority))
      this.$q.notify({
        type: 'info',
        message: this.$t('ownerWorkflow.templateApplied'),
        caption: this.$t('ownerWorkflow.templateAppliedCaption')
      })
    }
  }
}
</script>

<style scoped>
.owner-workflow {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}

.owner-workflow__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.recovery-card__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.recovery-card__title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  line-height: 1.3;
}

.owner-workflow__copy {
  max-width: 70ch;
  margin: 0.3rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.owner-workflow__badge {
  flex: none;
  padding: 0.16rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.owner-workflow__badge--ready {
  border-color: color-mix(in srgb, var(--c-positive) 35%, transparent);
  color: var(--c-positive);
}

.owner-workflow__tabs {
  color: var(--c-text-muted);
  border-bottom: 1px solid var(--border-subtle);
}

.owner-workflow__panels {
  background: transparent;
}

.owner-workflow__panel {
  padding: 0;
}

.owner-workflow__empty {
  overflow: hidden;
  border-radius: var(--radius-card);
}

.owner-workflow__empty h3 {
  margin: 0.3rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.owner-workflow__empty p {
  margin: 0.2rem 0 0.5rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.owner-workflow__note {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.owner-workflow__note a {
  color: var(--c-link);
}
</style>
