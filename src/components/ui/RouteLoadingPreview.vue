<template>
  <div
    class="route-loading"
    :role="failed ? 'alert' : 'status'"
    :aria-live="failed ? 'assertive' : 'polite'"
    :aria-busy="failed ? 'false' : 'true'"
  >
    <template v-if="failed">
      <p class="route-loading__error">{{ errorLabel }}</p>
      <div>
        <q-btn
          type="button"
          unelevated
          no-caps
          color="primary"
          icon="refresh"
          :label="retryLabel"
          @click="$emit('retry')"
        />
      </div>
    </template>
    <template v-else>
      <p class="route-loading__status">
        <q-spinner-dots size="18px" color="primary" aria-hidden="true" />
        <span>{{ label }}</span>
      </p>
      <p v-if="showSlow" class="route-loading__slow">{{ slowLabel }}</p>
      <div class="route-loading__skeleton" aria-hidden="true">
        <slot />
      </div>
    </template>
  </div>
</template>

<script>
import { t } from 'src/i18n'

export default {
  name: 'RouteLoadingPreview',
  props: {
    label: { type: String, default: () => t('routeLoadingPreview.loading') },
    slowLabel: { type: String, default: () => t('routeLoadingPreview.slow') },
    slowAfter: { type: Number, default: 3000 },
    failed: { type: Boolean, default: false },
    errorLabel: { type: String, default: () => t('routeLoadingPreview.error') },
    retryLabel: { type: String, default: () => t('common.retry') }
  },
  emits: ['retry'],
  data () {
    return { showSlow: false, timer: 0 }
  },
  watch: {
    failed (value) {
      if (value) clearTimeout(this.timer)
    }
  },
  mounted () {
    if (this.slowAfter > 0) {
      this.timer = setTimeout(() => {
        this.showSlow = true
      }, this.slowAfter)
    }
  },
  beforeUnmount () {
    clearTimeout(this.timer)
  }
}
</script>

<style scoped>
.route-loading {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.route-loading__status {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.4;
}

.route-loading__slow {
  margin: -0.35rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
  line-height: 1.4;
}

.route-loading__error {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.route-loading__skeleton {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
}

@media (prefers-reduced-motion: reduce) {
  .route-loading__status :deep(.q-spinner-dots) {
    animation: none;
    opacity: 0.75;
  }
}
</style>
