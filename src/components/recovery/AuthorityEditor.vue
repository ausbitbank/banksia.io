<template>
  <div class="authority-editor">
    <div class="authority-editor__head">
      <div>
        <div class="authority-editor__label">{{ displayLabel }}</div>
        <div class="authority-editor__meta">{{ $t('authorityEditor.meta', { count: draft.key_auths.length + draft.account_auths.length, threshold: draft.weight_threshold }) }}</div>
      </div>
      <q-input
        v-model.number="draft.weight_threshold"
        dense
        outlined
        type="number"
        min="0"
        :max="65535"
        :label="$t('authorityEditor.threshold')"
        class="authority-editor__threshold"
        @change="commit"
      />
    </div>

    <ul v-if="draft.key_auths.length || draft.account_auths.length" class="authority-editor__list">
      <li v-for="row in draft.key_auths" :key="'key-' + row[0]" class="authority-editor__row">
        <q-icon name="vpn_key" size="14px" aria-hidden="true" />
        <code class="authority-editor__value" :title="row[0]">{{ shortKey(row[0]) }}</code>
        <q-input v-model.number="row[1]" dense outlined type="number" min="1" max="65535" class="authority-editor__weight" :aria-label="$t('authorityEditor.keyWeightAria')" @change="commit" />
        <q-btn flat dense round size="sm" icon="close" color="negative" :aria-label="$t('authorityEditor.removeKeyAria')" @click="removeKey(row[0])" />
      </li>
      <li v-for="row in draft.account_auths" :key="'account-' + row[0]" class="authority-editor__row">
        <q-icon name="person" size="14px" aria-hidden="true" />
        <code class="authority-editor__value">@{{ row[0] }}</code>
        <q-input v-model.number="row[1]" dense outlined type="number" min="1" max="65535" class="authority-editor__weight" :aria-label="$t('authorityEditor.accountWeightAria')" @change="commit" />
        <q-btn flat dense round size="sm" icon="close" color="negative" :aria-label="$t('authorityEditor.removeAccountAria')" @click="removeAccount(row[0])" />
      </li>
    </ul>
    <p v-else class="authority-editor__empty">{{ $t('authorityEditor.empty') }}</p>

    <div class="authority-editor__add">
      <q-input v-model.trim="newKey" dense outlined :label="$t('authorityEditor.addKeyLabel')" class="authority-editor__add-input" @keyup.enter="addKey" />
      <q-input v-model.number="newKeyWeight" dense outlined type="number" min="1" max="65535" :label="$t('authorityEditor.weight')" class="authority-editor__weight" @keyup.enter="addKey" />
      <q-btn flat dense no-caps color="primary" icon="add" :label="$t('authorityEditor.key')" @click="addKey" />
    </div>
    <div class="authority-editor__add">
      <q-input v-model.trim="newAccount" dense outlined :label="$t('authorityEditor.addAccountLabel')" class="authority-editor__add-input" @keyup.enter="addAccount" />
      <q-input v-model.number="newAccountWeight" dense outlined type="number" min="1" max="65535" :label="$t('authorityEditor.weight')" class="authority-editor__weight" @keyup.enter="addAccount" />
      <q-btn flat dense no-caps color="primary" icon="add" :label="$t('authorityEditor.account')" @click="addAccount" />
    </div>

    <p v-if="error" class="authority-editor__error" role="alert">{{ error }}</p>
    <p class="authority-editor__hint">
      {{ $t('authorityEditor.hint') }}
    </p>
  </div>
</template>

<script>
import { cloneAuthority, validateAuthority } from 'src/services/recovery/recoveryOperations'
import { shortKey } from 'src/services/account/accountRecovery'
import { validateAccountName } from 'src/services/hive/hiveNames'

export default {
  name: 'AuthorityEditor',
  props: {
    authority: { type: Object, default: () => ({ weight_threshold: 1, key_auths: [], account_auths: [] }) },
    label: { type: String, default: '' },
    accountName: { type: String, default: '' }
  },
  emits: ['update:authority'],
  data () {
    return {
      draft: cloneAuthority(this.authority),
      newKey: '',
      newKeyWeight: 1,
      newAccount: '',
      newAccountWeight: 1,
      error: ''
    }
  },
  computed: {
    displayLabel () {
      return this.label || this.$t('authorityEditor.defaultLabel')
    }
  },
  watch: {
    authority: {
      handler (value) {
        const next = cloneAuthority(value)
        if (JSON.stringify(next) !== JSON.stringify(this.draft)) this.draft = next
      },
      deep: true
    }
  },
  methods: {
    shortKey,
    commit () {
      this.error = ''
      try {
        const normalized = validateAuthority(this.draft, {
          label: this.displayLabel,
          accountName: this.accountName
        })
        this.draft = cloneAuthority(normalized)
        this.$emit('update:authority', cloneAuthority(normalized))
      } catch (error) {
        this.error = error?.message || this.$t('authorityEditor.invalid')
      }
    },
    addKey () {
      this.error = ''
      if (!this.newKey) return
      const weight = Number(this.newKeyWeight)
      if (!Number.isInteger(weight) || weight < 1 || weight > 65535) {
        this.error = this.$t('authorityEditor.keyWeightRange')
        return
      }
      if (this.draft.key_auths.some(row => row[0] === this.newKey)) {
        this.error = this.$t('authorityEditor.duplicateKey')
        return
      }
      this.draft.key_auths.push([this.newKey, weight])
      this.newKey = ''
      this.newKeyWeight = 1
      this.commit()
    },
    addAccount () {
      this.error = ''
      const name = String(this.newAccount || '').trim().replace(/^@/, '').toLowerCase()
      if (!name) return
      const nameError = validateAccountName(name)
      if (nameError) {
        this.error = nameError
        return
      }
      const weight = Number(this.newAccountWeight)
      if (!Number.isInteger(weight) || weight < 1 || weight > 65535) {
        this.error = this.$t('authorityEditor.accountWeightRange')
        return
      }
      if (name === this.accountName) {
        this.error = this.$t('authorityEditor.selfDelegation')
        return
      }
      if (this.draft.account_auths.some(row => row[0] === name)) {
        this.error = this.$t('authorityEditor.duplicateAccount')
        return
      }
      this.draft.account_auths.push([name, weight])
      this.newAccount = ''
      this.newAccountWeight = 1
      this.commit()
    },
    removeKey (key) {
      this.draft.key_auths = this.draft.key_auths.filter(row => row[0] !== key)
      this.commit()
    },
    removeAccount (account) {
      this.draft.account_auths = this.draft.account_auths.filter(row => row[0] !== account)
      this.commit()
    }
  }
}
</script>

<style scoped>
.authority-editor {
  padding: 0.5rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.authority-editor + .authority-editor {
  margin-top: 0.45rem;
}

.authority-editor__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.authority-editor__label {
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.authority-editor__meta {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.authority-editor__threshold {
  width: 105px;
}

.authority-editor__list {
  margin: 0.45rem 0 0;
  padding: 0;
  list-style: none;
}

.authority-editor__row {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  min-width: 0;
  padding: 0.2rem 0;
  border-top: 1px solid color-mix(in srgb, var(--c-text) 5%, transparent);
}

.authority-editor__row:first-child {
  border-top: 0;
}

.authority-editor__row .q-icon {
  flex: none;
  color: var(--c-text-faint);
}

.authority-editor__value {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--c-text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--fs-2xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.authority-editor__weight {
  width: 82px;
}

.authority-editor__empty {
  margin: 0.4rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-style: italic;
}

.authority-editor__add {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  flex-wrap: wrap;
  margin-top: 0.4rem;
}

.authority-editor__add-input {
  flex: 1;
  min-width: 150px;
}

.authority-editor__error {
  margin: 0.4rem 0 0;
  color: var(--c-negative-soft);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.authority-editor__hint {
  margin: 0.35rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.35;
}
</style>
