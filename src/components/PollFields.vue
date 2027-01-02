<template>
  <section class="poll-fields home-card home-panel" aria-labelledby="compose-poll-title">
    <div class="home-panel__head">
      <div>
        <div class="home-eyebrow">Hive Open Polls</div>
        <h2 id="compose-poll-title" class="home-panel__title">{{ $t('pollFields.title') }}</h2>
      </div>
      <span class="poll-fields__pill" :class="fields.enabled ? 'is-on' : 'is-off'">
        {{ fields.enabled ? $t('pollFields.statusOn') : $t('pollFields.statusOff') }}
      </span>
    </div>
    <div class="home-panel__body poll-fields__body">
      <q-toggle
        :model-value="fields.enabled"
        :label="$t('pollFields.addPoll')"
        :aria-label="$t('pollFields.addPoll')"
        :disable="disabled || readOnly"
        dense
        @update:model-value="setEnabled"
      />
      <p class="poll-fields__hint">
        {{ $t('pollFields.hintPrefix') }}
        <code>json_metadata</code>{{ $t('pollFields.hintSuffix') }}
      </p>

      <p v-if="readOnly" class="poll-fields__hint poll-fields__hint--warn">
        {{ $t('pollFields.readOnlyHint') }}
      </p>

      <template v-if="fields.enabled">
        <q-input
          :model-value="fields.question"
          outlined
          dense
          :label="$t('pollFields.question')"
          :aria-label="$t('pollFields.questionAria')"
          maxlength="280"
          counter
          :disable="disabled || readOnly"
          @update:model-value="setQuestion"
        />

        <div class="poll-fields__choices" role="group" :aria-label="$t('pollFields.choicesAria')">
          <div v-for="(choice, index) in fields.choices" :key="index" class="poll-fields__choice">
            <q-input
              :model-value="choice"
              outlined
              dense
              :label="$t('pollFields.choiceLabel', { number: index + 1 })"
              :aria-label="$t('pollFields.choiceLabel', { number: index + 1 })"
              maxlength="120"
              :disable="disabled || readOnly"
              @update:model-value="value => setChoice(index, value)"
            />
            <q-btn
              v-if="fields.choices.length > minChoices"
              flat
              dense
              round
              icon="delete_outline"
              color="red-4"
              :aria-label="$t('pollFields.removeChoice', { number: index + 1 })"
              :disable="disabled || readOnly"
              @click="removeChoice(index)"
            />
          </div>
          <q-btn
            v-if="fields.choices.length < maxChoices"
            outline
            no-caps
            icon="add"
            :label="$t('pollFields.addChoice')"
            :disable="disabled || readOnly"
            @click="addChoice"
          />
        </div>

        <q-option-group
          :model-value="fields.interpretation"
          :options="interpretationOptions"
          color="primary"
          :disable="disabled || readOnly"
          :aria-label="$t('pollFields.interpretationAria')"
          @update:model-value="setInterpretation"
        />

        <q-input
          v-if="fields.interpretation === 'tokens'"
          :model-value="fields.token"
          outlined
          dense
          :label="$t('pollFields.token')"
          :aria-label="$t('pollFields.tokenAria')"
          placeholder="HIVE:HP"
          :hint="$t('pollFields.tokenHint')"
          :disable="disabled || readOnly"
          @update:model-value="setToken"
        />

        <div class="poll-fields__row">
          <q-input
            :model-value="endTimeLocal"
            type="datetime-local"
            outlined
            dense
            :label="$t('pollFields.endsOptional')"
            :aria-label="$t('pollFields.endsAria')"
            :disable="disabled || readOnly"
            @update:model-value="setEndTime"
          />
          <q-input
            :model-value="fields.maxChoices"
            type="number"
            min="1"
            :max="Math.max(1, filledChoices.length)"
            step="1"
            outlined
            dense
            :label="$t('pollFields.choicesPerVoter')"
            :aria-label="$t('pollFields.maxChoicesAria')"
            :disable="disabled || readOnly"
            @update:model-value="setMaxChoices"
          />
        </div>

        <div class="poll-fields__toggle">
          <q-toggle
            :model-value="fields.hideResultsUntilVoted"
            :label="$t('pollFields.hideResults')"
            :aria-label="$t('pollFields.hideResults')"
            :disable="disabled || readOnly"
            dense
            @update:model-value="setHideResults"
          />
          <q-toggle
            :model-value="fields.allowVoteChanges"
            :label="$t('pollFields.allowVoteChanges')"
            :aria-label="$t('pollFields.allowVoteChanges')"
            :disable="disabled || readOnly"
            dense
            @update:model-value="setAllowVoteChanges"
          />
        </div>

        <q-input
          :model-value="fields.accountAgeDays"
          type="number"
          min="0"
          :max="maxAccountAge"
          step="1"
          outlined
          dense
          :label="$t('pollFields.minAccountAge')"
          :aria-label="$t('pollFields.minAccountAge')"
          :hint="$t('pollFields.minAccountAgeHint')"
          :disable="disabled || readOnly"
          @update:model-value="setAccountAge"
        />

        <div class="poll-fields__validation" role="status" aria-live="polite">
          <ul v-if="validation.errors.length" class="poll-fields__errors">
            <li v-for="error in validation.errors" :key="error">
              <q-icon name="error" size="16px" aria-hidden="true" />
              <span>{{ error }}</span>
            </li>
          </ul>
          <ul v-else class="poll-fields__ok">
            <li>
              <q-icon name="check_circle" size="16px" aria-hidden="true" />
              <span>{{ $t('pollFields.ready') }}</span>
            </li>
          </ul>
          <ul v-if="validation.warnings.length" class="poll-fields__warnings">
            <li v-for="warning in validation.warnings" :key="warning">
              <q-icon name="warning" size="16px" aria-hidden="true" />
              <span>{{ warning }}</span>
            </li>
          </ul>
        </div>

        <div class="poll-fields__preview" role="group" :aria-label="$t('pollFields.previewAria')">
          <div class="poll-fields__preview-label">{{ $t('pollFields.preview') }}</div>
          <div class="poll-preview">
            <p class="poll-preview__question">{{ fields.question || $t('pollFields.questionPlaceholder') }}</p>
            <ul class="poll-preview__choices">
              <li v-for="(choice, index) in filledChoices" :key="index">
                <q-icon name="radio_button_unchecked" size="15px" aria-hidden="true" />
                <span>{{ choice }}</span>
              </li>
              <li v-if="!filledChoices.length" class="poll-preview__empty">{{ $t('pollFields.choicesEmpty') }}</li>
            </ul>
            <p class="poll-preview__meta">
              {{ interpretationLabel }}
              <template v-if="fields.endTime"> {{ $t('pollFields.previewCloses', { time: endTimeLabel }) }}</template>
            </p>
          </div>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.poll-fields {
  min-width: 0;
}

.poll-fields__pill {
  padding: 0.15rem 0.55rem;
  border-radius: var(--radius-pill);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.poll-fields__pill.is-on {
  color: var(--c-positive);
  background: color-mix(in srgb, var(--c-positive) 12%, transparent);
}

.poll-fields__pill.is-off {
  color: var(--c-text-subtle);
  background: color-mix(in srgb, var(--c-text) 8%, transparent);
}

.poll-fields__body {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.poll-fields__hint {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.poll-fields__hint--warn {
  color: var(--c-warning);
}

.poll-fields__choices {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.poll-fields__choice {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.poll-fields__choice .q-field {
  flex: 1 1 auto;
  min-width: 0;
}

.poll-fields__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 0.5rem;
}

.poll-fields__toggle {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.poll-fields__validation ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.poll-fields__validation li {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.poll-fields__errors {
  color: var(--c-negative);
}

.poll-fields__ok {
  color: var(--c-positive);
}

.poll-fields__warnings {
  margin-top: 0.25rem !important;
  color: var(--c-warning);
}

.poll-fields__preview {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding-top: 0.7rem;
  border-top: 1px solid var(--border-subtle);
}

.poll-fields__preview-label {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.poll-preview {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.7rem 0.8rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
}

.poll-preview__question {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 650;
  line-height: 1.35;
}

.poll-preview__choices {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.poll-preview__choices li {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--c-text-soft);
  font-size: var(--fs-2xs);
}

.poll-preview__empty {
  color: var(--c-text-faint);
  font-style: italic;
}

.poll-preview__meta {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

@media (max-width: 599px) {
  .poll-fields__row {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

<script>
import {
  POLL_ACCOUNT_AGE_MAX,
  POLL_INTERPRETATION_LABELS,
  POLL_MAX_CHOICES,
  POLL_MIN_CHOICES,
  normalizePollFields,
  pollTimeToMs,
  validatePollFields
} from 'src/services/polls'
import { formatDate, t } from 'src/i18n'

function pad2 (value) {
  return String(value).padStart(2, '0')
}

/** ISO timestamp -> the local value a datetime-local input expects. */
function toLocalDateTimeInput (value) {
  const time = Date.parse(value || '')
  if (!Number.isFinite(time)) return ''
  const date = new Date(time)
  return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate()) +
    'T' + pad2(date.getHours()) + ':' + pad2(date.getMinutes())
}

/** datetime-local value -> ISO timestamp. */
function fromLocalDateTimeInput (value) {
  if (!value) return ''
  const time = Date.parse(value)
  return Number.isFinite(time) ? new Date(time).toISOString() : ''
}

function pollInterpretationLabel (value) {
  if (value === 'number_of_votes') return t('pollFields.interpretationNumberOfVotes')
  if (value === 'tokens') return t('pollFields.interpretationTokens')
  return ''
}

export default {
  name: 'PollFields',
  props: {
    modelValue: { type: Object, default: null },
    disabled: { type: Boolean, default: false },
    // An existing published poll cannot be redefined; the panel is read-only.
    readOnly: { type: Boolean, default: false }
  },
  emits: ['update:modelValue', 'validation', 'activate'],
  data () {
    return {
      minChoices: POLL_MIN_CHOICES,
      maxChoices: POLL_MAX_CHOICES,
      maxAccountAge: POLL_ACCOUNT_AGE_MAX
    }
  },
  computed: {
    interpretationOptions () {
      return Object.keys(POLL_INTERPRETATION_LABELS).map(value => ({
        label: pollInterpretationLabel(value),
        value
      }))
    },
    fields () {
      return normalizePollFields(this.modelValue)
    },
    endTimeLocal () {
      return toLocalDateTimeInput(this.fields.endTime)
    },
    endTimeLabel () {
      const time = pollTimeToMs(this.fields.endTime)
      if (!time) return ''
      return formatDate(time)
    },
    filledChoices () {
      return this.fields.choices.map(item => String(item || '').trim()).filter(Boolean)
    },
    interpretationLabel () {
      return pollInterpretationLabel(this.fields.interpretation)
    },
    validation () {
      return validatePollFields(this.fields)
    }
  },
  watch: {
    validation: {
      deep: true,
      immediate: true,
      handler (value) {
        this.$emit('validation', value)
      }
    }
  },
  methods: {
    emitFields (patch) {
      const next = normalizePollFields({ ...this.fields, ...patch })
      this.$emit('update:modelValue', next)
      return next
    },
    setEnabled (value) {
      const enabled = value === true
      this.emitFields({ enabled })
      if (enabled) this.$emit('activate')
    },
    setQuestion (value) {
      this.emitFields({ question: value })
    },
    setChoice (index, value) {
      const choices = [...this.fields.choices]
      choices[index] = value
      this.emitFields({ choices })
    },
    addChoice () {
      if (this.fields.choices.length >= POLL_MAX_CHOICES) return
      this.emitFields({ choices: [...this.fields.choices, ''] })
    },
    removeChoice (index) {
      const choices = this.fields.choices.filter((_, item) => item !== index)
      this.emitFields({ choices })
    },
    setInterpretation (value) {
      this.emitFields({ interpretation: value })
    },
    setToken (value) {
      this.emitFields({ token: value })
    },
    setEndTime (value) {
      this.emitFields({ endTime: fromLocalDateTimeInput(value) })
    },
    setMaxChoices (value) {
      this.emitFields({ maxChoices: value })
    },
    setHideResults (value) {
      this.emitFields({ hideResultsUntilVoted: value === true })
    },
    setAllowVoteChanges (value) {
      this.emitFields({ allowVoteChanges: value === true })
    },
    setAccountAge (value) {
      this.emitFields({ accountAgeDays: value })
    }
  }
}
</script>
