<template>
  <q-card id="recovery-templates" flat bordered class="home-card recovery-templates">
    <q-card-section>
      <div class="recovery-mini__head">
        <div>
          <div class="recovery-mini__eyebrow">Owner templates</div>
          <h2 class="recovery-mini__title">Multisig owner setups</h2>
        </div>
        <q-badge color="blue-grey-8" label="Public keys only" />
      </div>

      <p class="recovery-mini__hint">
        Start from a reviewed shape, then place it in the owner handoff above. Nothing is broadcast and no private key is requested.
      </p>

      <div class="recovery-templates__grid" role="group" aria-label="Owner authority template">
        <q-btn
          v-for="template in templates"
          :key="template.id"
          no-caps
          dense
          class="recovery-templates__option"
          :outline="selected !== template.id"
          :unelevated="selected === template.id"
          color="primary"
          :label="template.label"
          @click="select(template.id)"
        />
      </div>

      <div v-if="guidance" class="recovery-templates__tradeoff" :class="'recovery-templates__tradeoff--' + guidance.risk">
        <strong>{{ guidance.summary }}</strong>
        <span>{{ guidance.tradeoff }}</span>
        <span class="recovery-templates__warning">{{ guidance.lockoutWarning }}</span>
      </div>

      <div v-if="selected" class="recovery-templates__form">
        <q-input
          v-model="keysText"
          type="textarea"
          autogrow
          dense
          outlined
          :label="keyLabel"
          :hint="keyHint"
          :input-style="{ minHeight: '52px', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '12px' }"
        />
        <q-input
          v-if="template?.guardian"
          v-model.trim="guardian"
          dense
          outlined
          label="Guardian account"
          placeholder="cold-account"
        />
        <div class="recovery-templates__actions">
          <q-btn
            no-caps
            outline
            color="primary"
            icon="checklist"
            label="Validate &amp; preview"
            @click="preview"
          />
          <q-btn
            no-caps
            unelevated
            color="primary"
            icon="arrow_upward"
            label="Use in owner handoff"
            :disable="!authority"
            @click="apply"
          />
        </div>
        <p v-if="error" class="recovery-templates__error" role="alert">{{ error }}</p>
        <div v-else-if="authority" class="recovery-templates__result" role="status">
          <strong>{{ authorityLabel }}</strong>
          <span>Threshold {{ authority.weight_threshold }} across {{ authority.key_auths.length + authority.account_auths.length }} member{{ authority.key_auths.length + authority.account_auths.length === 1 ? '' : 's' }}.</span>
        </div>
      </div>
    </q-card-section>
  </q-card>
</template>

<script>
import {
  OWNER_TEMPLATES,
  buildOwnerTemplate,
  ownerTemplateById,
  ownerTemplateGuidance
} from 'src/services/ownerTemplates'
import { describeAuthority } from 'src/services/account/accountRecovery'

export default {
  name: 'OwnerTemplateCard',
  emits: ['apply'],
  props: {
    accountName: { type: String, default: '' }
  },
  data () {
    return {
      templates: OWNER_TEMPLATES,
      selected: '',
      keysText: '',
      guardian: '',
      authority: null,
      error: ''
    }
  },
  computed: {
    template () {
      return ownerTemplateById(this.selected)
    },
    guidance () {
      return ownerTemplateGuidance(this.selected)
    },
    keyLabel () {
      const count = this.template?.keyCount || 1
      return count === 1 ? 'Owner public key (STM…)' : 'Owner public keys (one per line, exactly ' + count + ')'
    },
    keyHint () {
      return this.template?.guardian
        ? 'This key plus the guardian account must both sign owner changes.'
        : 'Public keys only. Never paste a private key here.'
    },
    authorityLabel () {
      return this.authority ? describeAuthority(this.authority).summary : ''
    }
  },
  methods: {
    select (id) {
      this.selected = id
      this.authority = null
      this.error = ''
      this.guardian = ''
      this.keysText = ''
    },
    preview () {
      this.error = ''
      this.authority = null
      try {
        this.authority = buildOwnerTemplate(this.selected, {
          keys: this.keysText,
          guardian: this.guardian,
          account: this.accountName
        })
      } catch (error) {
        this.error = error?.message || 'That template is not valid.'
      }
    },
    apply () {
      if (!this.authority) return
      this.$emit('apply', { authority: this.authority, template: this.selected })
      this.$q.notify({
        type: 'info',
        message: 'Template placed in the owner handoff.',
        caption: 'Review the authority diff and prepare an operation when you are ready.'
      })
    }
  }
}
</script>

<style scoped>
.recovery-templates {
  overflow: hidden;
  border-radius: var(--radius-card);
}

.recovery-templates__grid {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.55rem;
}

.recovery-templates__option {
  flex: 1 1 auto;
}

.recovery-templates__tradeoff {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  margin-top: 0.6rem;
  padding: 0.5rem 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.recovery-templates__tradeoff strong {
  color: var(--c-text);
}

.recovery-templates__tradeoff--high {
  border-color: color-mix(in srgb, var(--c-negative) 30%, transparent);
}

.recovery-templates__tradeoff--medium {
  border-color: color-mix(in srgb, var(--c-warning) 30%, transparent);
}

.recovery-templates__tradeoff--low {
  border-color: color-mix(in srgb, var(--c-positive) 28%, transparent);
}

.recovery-templates__warning {
  color: var(--c-warning-soft);
}

.recovery-templates__form {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  margin-top: 0.6rem;
  padding-top: 0.55rem;
  border-top: 1px solid var(--border-subtle);
}

.recovery-templates__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.recovery-templates__error {
  margin: 0;
  padding: 0.45rem 0.55rem;
  border: 1px solid color-mix(in srgb, var(--c-negative) 32%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-negative) 5%, transparent);
  color: var(--c-negative-soft);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.recovery-templates__result {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  padding: 0.45rem 0.55rem;
  border: 1px solid color-mix(in srgb, var(--c-positive) 30%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-positive) 5%, transparent);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}

.recovery-templates__result strong {
  color: var(--c-text);
}
</style>
