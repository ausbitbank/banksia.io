<template>
  <transition enter-active-class="animated fadeInUp" leave-active-class="animated fadeOutDown">
    <div
      v-if="notice.visible"
      class="update-banner"
      role="status"
      aria-live="polite"
      aria-label="App update"
    >
      <q-icon name="system_update" size="20px" aria-hidden="true" />
      <div class="update-banner__text">
        <strong>{{ copy.title }}</strong>
        <span>{{ copy.message }}</span>
      </div>
      <div class="update-banner__actions">
        <q-btn
          unelevated
          dense
          no-caps
          class="update-banner__reload"
          color="primary"
          label="Reload now"
          :loading="notice.applying"
          @click="applyUpdateNow"
        />
        <q-btn
          flat
          dense
          no-caps
          color="grey-5"
          label="Not now"
          :disable="notice.applying"
          @click="dismissUpdateNotice"
        />
      </div>
    </div>
  </transition>
</template>

<script>
import {
  applyUpdateNow,
  dismissUpdateNotice,
  updateCopy,
  updateNotice
} from 'src/services/updateNotice'

export default {
  name: 'UpdateBanner',
  computed: {
    notice () {
      return updateNotice
    },
    copy () {
      return updateCopy(updateNotice.kind)
    }
  },
  methods: {
    applyUpdateNow,
    dismissUpdateNotice
  }
}
</script>

<style scoped>
.update-banner {
  position: fixed;
  left: 50%;
  bottom: max(18px, env(safe-area-inset-bottom));
  z-index: 2600;
  display: flex;
  align-items: center;
  gap: 0.6rem;
  width: min(680px, calc(100% - 1.5rem));
  padding: 0.65rem 0.75rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-1);
  color: var(--c-text);
  box-shadow: var(--shadow-pop);
  transform: translateX(-50%);
}

.update-banner > .q-icon {
  flex: none;
  color: var(--c-primary);
}

.update-banner__text {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.update-banner__text strong {
  color: var(--c-text);
  font-size: var(--fs-xs);
}

.update-banner__reload {
  color: var(--c-on-primary);
}

.update-banner__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.25rem;
}

@media (max-width: 599px) {
  .update-banner {
    align-items: flex-start;
    flex-wrap: wrap;
    padding: 0.6rem;
  }

  .update-banner__actions {
    width: 100%;
    padding-left: 1.7rem;
  }
}
</style>
