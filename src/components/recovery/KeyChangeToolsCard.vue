<template>
  <q-card id="recovery-key-changes" flat bordered class="home-card recovery-mini recovery-key-changes">
    <q-card-section>
      <div class="recovery-mini__head">
        <div>
          <div class="recovery-mini__eyebrow">{{ $t('keyChangeToolsCard.eyebrow') }}</div>
          <h2 class="recovery-mini__title">{{ $t('keyChangeToolsCard.title') }}</h2>
        </div>
        <q-badge color="grey-7" :label="$t('keyChangeToolsCard.activeAuthority')" />
      </div>

      <p class="recovery-mini__hint">
        {{ $t('keyChangeToolsCard.hintBefore') }} <strong>{{ $t('keyChangeToolsCard.hintActive') }}</strong> {{ $t('keyChangeToolsCard.hintMid') }} <strong>{{ $t('keyChangeToolsCard.hintPosting') }}</strong> {{ $t('keyChangeToolsCard.hintAfter') }}
      </p>

      <ul class="recovery-key-changes__list">
        <li><strong>{{ $t('keyChangeToolsCard.activeKeysTitle') }}</strong> — {{ $t('keyChangeToolsCard.activeKeysBody') }}</li>
        <li><strong>{{ $t('keyChangeToolsCard.ownerTitle') }}</strong> — {{ $t('keyChangeToolsCard.ownerBody') }}</li>
        <li><strong>{{ $t('keyChangeToolsCard.memoTitle') }}</strong> — {{ $t('keyChangeToolsCard.memoBody') }}</li>
        <li><strong>{{ $t('keyChangeToolsCard.recoveryTitle') }}</strong> — {{ $t('keyChangeToolsCard.recoveryBody') }}</li>
      </ul>

      <div class="recovery-mini__actions">
        <q-btn
          no-caps
          dense
          outline
          color="primary"
          icon="key"
          :label="$t('keyChangeToolsCard.openPermissions')"
          :to="authoritiesLink"
        />
        <q-btn
          no-caps
          dense
          flat
          color="primary"
          icon="shield"
          :label="$t('keyChangeToolsCard.ownerChanges')"
          @click="$emit('owner')"
        />
      </div>

      <p v-if="!isSelf" class="recovery-mini__hint">
        {{ $t('keyChangeToolsCard.signInHint', { account: account?.name }) }}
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
