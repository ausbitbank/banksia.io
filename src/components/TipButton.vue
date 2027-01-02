<template>
  <span class="tip-button">
    <q-btn
      flat
      no-caps
      class="tip-button__btn"
      :aria-label="$t('tipButton.sendAria', { account })"
      :title="$t('tipButton.title')"
      @click="dialog = true"
    >
      <q-icon name="volunteer_activism" size="17px" aria-hidden="true" />
      <span class="tip-button__label">{{ $t('tipButton.send') }}</span>
      <span class="tip-button__rails" aria-hidden="true">
        <img src="/statics/hive.svg" alt="" />
        <img src="/statics/hbd.svg" alt="" />
        <img src="/statics/lightning.webp" alt="" />
      </span>
    </q-btn>
    <tip-dialog v-model="dialog" :account="account" :permlink="permlink" />
  </span>
</template>

<script>
import tipDialog from 'components/TipDialog.vue'

export default {
  name: 'tipButton',
  components: { tipDialog },
  props: {
    account: { type: String, required: true },
    permlink: { type: String, default: '' }
  },
  data () {
    return { dialog: false }
  }
}
</script>

<style scoped>
.tip-button {
  display: block;
  width: 100%;
}

.tip-button .tip-button__btn.q-btn {
  width: 100%;
  min-height: 38px;
  padding: 0 12px;
  border: 1px solid color-mix(in srgb, var(--c-primary) 38%, transparent);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-primary) 7%, transparent);
  color: var(--c-primary-soft);
  font-size: var(--fs-xs);
  font-weight: 600;
}

/* Center the icon, label and payment rails as one group. The rails used to
   absorb the free space with margin-left:auto, which left the label stranded
   on the left and the icons pinned to the far edge. */
.tip-button .tip-button__btn.q-btn :deep(.q-btn__content) {
  gap: 0.4rem;
}

.tip-button .tip-button__btn.q-btn .q-icon {
  font-size: 17px;
  color: inherit;
}

.tip-button .tip-button__btn.q-btn:hover {
  border-color: color-mix(in srgb, var(--c-primary) 68%, transparent);
  background: color-mix(in srgb, var(--c-primary) 13%, transparent);
  color: var(--c-primary-soft);
}

.tip-button .tip-button__rails {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  opacity: 0.85;
}

.tip-button .tip-button__rails img {
  width: 13px;
  height: 13px;
  object-fit: contain;
}
</style>
