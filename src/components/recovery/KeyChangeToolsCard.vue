<template>
  <q-card id="recovery-key-changes" flat bordered class="home-card recovery-mini recovery-key-changes">
    <q-card-section>
      <div class="recovery-mini__head">
        <div>
          <div class="recovery-mini__eyebrow">Key changes</div>
          <h2 class="recovery-mini__title">Existing Permissions editor</h2>
        </div>
        <q-badge color="grey-7" label="Active authority" />
      </div>

      <p class="recovery-mini__hint">
        Use the account Permissions editor to add or remove <strong>active</strong> and <strong>posting</strong> keys and account authorities. It queues an active-authority update, so review it in the signing queue.
      </p>

      <ul class="recovery-key-changes__list">
        <li><strong>Active / posting keys</strong> — Permissions editor, signed with active authority.</li>
        <li><strong>Owner key or threshold</strong> — owner workflow or Keychain Change Keys; never the active queue.</li>
        <li><strong>Memo key</strong> — full key reset in the owner workflow.</li>
        <li><strong>Recovery account</strong> — owner workflow, takes effect after 30 days.</li>
      </ul>

      <div class="recovery-mini__actions">
        <q-btn
          no-caps
          dense
          outline
          color="primary"
          icon="key"
          label="Open Permissions editor"
          :to="authoritiesLink"
        />
        <q-btn
          no-caps
          dense
          flat
          color="primary"
          icon="shield"
          label="Owner key changes"
          @click="$emit('owner')"
        />
      </div>

      <p v-if="!isSelf" class="recovery-mini__hint">
        Sign in as @{{ account?.name }} to edit these permissions. Viewing is open to anyone.
      </p>
    </q-card-section>
  </q-card>
</template>

<script>
export default {
  name: 'KeyChangeToolsCard',
  props: {
    account: { type: Object, default: null },
    isSelf: { type: Boolean, default: false }
  },
  emits: ['owner'],
  computed: {
    authoritiesLink () {
      return this.account?.name ? '/@' + this.account.name + '#authorities' : '/'
    }
  }
}
</script>

<style scoped>
.recovery-key-changes {
  overflow: hidden;
  border-radius: var(--radius-card);
}

.recovery-key-changes__list {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  margin: 0.5rem 0 0;
  padding-left: 1rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.recovery-key-changes__list strong {
  color: var(--c-text-soft);
}
</style>
