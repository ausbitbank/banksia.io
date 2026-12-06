<template>
  <q-card flat bordered class="blog-settings__card vault-settings">
    <q-card-section>
      <div class="vault-settings__head">
        <div>
          <h2 class="blog-settings__section-title">Membership (Banksia Vault)</h2>
          <p class="blog-settings__hint">
            Sell members-only sections or whole posts for HBD. Content is encrypted
            in your browser; Banksia never holds your keys or plaintext. Payments go
            directly to @{{ accountName }} — there is no platform fee.
          </p>
        </div>
        <q-badge :color="configured ? 'positive' : 'grey-7'" class="vault-settings__badge">
          {{ configured ? 'Live' : 'Off' }}
        </q-badge>
      </div>

      <q-banner v-if="!canEdit" rounded class="vault-settings__banner">
        <template #avatar><q-icon name="lock" /></template>
        <div class="vault-settings__banner-body">
          <span>
            Sign in as <strong>@{{ accountName || 'the blog owner' }}</strong> to
            edit these settings. You can still preview the current configuration
            and open the dashboard read-only.
          </span>
          <q-btn unelevated no-caps color="primary" icon="login" label="Sign in" @click="signIn" />
        </div>
      </q-banner>

      <div v-if="configured" class="vault-status" role="status">
        <div>
          <p class="vault-status__title">Memberships are live</p>
          <p class="vault-status__copy">
            {{ modelValue.price }} {{ cadenceLabel }} · readers pay you directly.
          </p>
        </div>
        <div class="vault-status__actions">
          <q-btn flat no-caps color="primary" icon="edit_note" label="Write a post" to="/compose" />
          <q-btn flat no-caps color="primary" icon="dashboard" label="Open dashboard" :to="dashboardPath" />
        </div>
      </div>

      <section class="vault-step" aria-labelledby="vault-offer-title">
        <h3 id="vault-offer-title" class="vault-settings__subtitle">
          <span class="vault-step__number" aria-hidden="true">1</span>
          Your offer
        </h3>
        <p class="blog-settings__hint">
          This is what readers see on your membership page and at the end of a
          members-only post. You can change it later.
        </p>

        <div class="vault-settings__grid">
          <q-input
            v-model="priceInput"
            outlined
            dense
            label="Price"
            suffix="HBD"
            :disable="!canEdit || Boolean(busy)"
            :rules="[priceRule]"
            @blur="commitPrice"
            @keyup.enter="commitPrice"
          />
        </div>

        <div class="vault-settings__grid vault-settings__grid--copy">
          <q-input
            :model-value="modelValue.productTitle"
            outlined
            dense
            label="Membership name"
            maxlength="80"
            counter
            :disable="!canEdit || Boolean(busy)"
            hint="Shown as the title of your membership page."
            @update:model-value="patch({ productTitle: $event })"
          />
          <q-input
            :model-value="modelValue.productDescription"
            type="textarea"
            autogrow
            outlined
            dense
            label="What members get"
            maxlength="600"
            counter
            :disable="!canEdit || Boolean(busy)"
            hint="A short, friendly description of the content people are paying for."
            @update:model-value="patch({ productDescription: $event })"
          />
          <q-input
            v-model="benefitsText"
            type="textarea"
            autogrow
            outlined
            dense
            label="Benefits (one per line, up to 6)"
            :disable="!canEdit || Boolean(busy)"
            hint="Short bullets shown on the paywall, product page and subscribe page."
            @blur="commitBenefits"
          />
        </div>
      </section>

      <section class="vault-step" aria-labelledby="vault-levels-title">
        <h3 id="vault-levels-title" class="vault-settings__subtitle">
          <span class="vault-step__number" aria-hidden="true">2</span>
          Membership levels
        </h3>
        <p class="blog-settings__hint">
          Every level unlocks the same members-only posts and shares one access
          container, so adding a level never splits your audience. Higher levels
          can also unlock extra encrypted post sections. Create a key set for a
          new level before publishing patron-only content.
        </p>
        <div class="vault-level__keys">
          <q-btn
            outline
            no-caps
            color="primary"
            icon="key"
            label="Create missing level keys"
            :loading="busy === 'tierkeys'"
            :disable="!canEdit || Boolean(busy) || !accountName"
            @click="createLevelKeys"
          />
          <p v-if="tierKeyNotice" class="blog-settings__hint" role="status">{{ tierKeyNotice }}</p>
          <p v-if="tierKeyError" class="vault-settings__error" role="alert">{{ tierKeyError }}</p>
        </div>

        <div v-for="(plan, index) in additionalPlans" :key="plan.id" class="vault-level">
          <div class="vault-level__head">
            <div>
              <strong>{{ plan.title || plan.id }}</strong>
              <span>{{ plan.price }} {{ planCadenceLabel(plan) }}</span>
            </div>
            <q-btn flat dense no-caps color="primary" label="Remove" @click="removePlan(index + 1)" />
          </div>
          <div class="vault-settings__grid">
            <q-input
              :model-value="plan.title"
              outlined
              dense
              label="Level name"
              maxlength="80"
              :disable="!canEdit || Boolean(busy)"
              @blur="patchPlan(index + 1, { title: $event.target.value })"
            />
            <q-input
              :model-value="plan.id"
              outlined
              dense
              label="Level id"
              hint="Used in the product address. Locked after publishing."
              :disable="!canEdit || Boolean(busy) || Boolean(plan.product)"
              @blur="renamePlan(index + 1, $event.target.value)"
            />
            <q-input
              :model-value="plan.price"
              outlined
              dense
              label="Price"
              suffix="HBD"
              :disable="!canEdit || Boolean(busy)"
              @blur="commitPlanPrice(index + 1, $event.target.value)"
            />
            <q-select
              :model-value="plan.recurrence"
              :options="planCadenceOptions"
              outlined
              dense
              emit-value
              map-options
              label="Cadence"
              :disable="!canEdit || Boolean(busy)"
              @update:model-value="patchPlan(index + 1, { recurrence: $event, executions: (planCadenceOptions.find(option => option.value === $event) || {}).executions || plan.executions })"
            />
            <q-input
              :model-value="plan.executions"
              type="number"
              outlined
              dense
              label="Payments"
              min="2"
              max="120"
              :disable="!canEdit || Boolean(busy)"
              @update:model-value="patchPlan(index + 1, { executions: Number($event) || plan.executions })"
            />
            <q-select
              :model-value="plan.archive"
              :options="archiveOptions"
              outlined
              dense
              emit-value
              map-options
              label="Archive access"
              :disable="!canEdit || Boolean(busy)"
              @update:model-value="patchPlan(index + 1, { archive: $event })"
            />
            <q-toggle
              :model-value="plan.enabled !== false"
              label="Offer this level"
              :disable="!canEdit || Boolean(busy)"
              @update:model-value="patchPlan(index + 1, { enabled: $event })"
            />
          </div>
          <q-input
            :model-value="planBenefitsText(plan)"
            type="textarea"
            autogrow
            outlined
            dense
            label="What this level adds (one per line)"
            :disable="!canEdit || Boolean(busy)"
            @blur="commitPlanBenefits(index + 1, $event)"
          />
        </div>

        <q-btn
          v-if="canAddPlan"
          outline
          no-caps
          color="primary"
          icon="add"
          label="Add a level"
          :disable="!canEdit || Boolean(busy)"
          @click="addPlan"
        />
        <p v-else class="blog-settings__hint">
          {{ maxPlans }} levels is the current maximum.
        </p>
      </section>

      <section v-if="!vaultStored && !configured" class="vault-step" aria-labelledby="vault-passphrase-title">
        <h3 id="vault-passphrase-title" class="vault-settings__subtitle">
          <span class="vault-step__number" aria-hidden="true">3</span>
          Protect your content
        </h3>
        <p class="blog-settings__hint">
          Choose a passphrase for the vault that holds your content keys. It is
          encrypted on this device and never sent anywhere. If you lose both the
          passphrase and your backup file, you cannot read your own members-only
          posts again. Never reuse a Hive key as the passphrase.
        </p>

        <div class="vault-settings__grid">
          <q-input
            v-model="passphrase"
            type="password"
            outlined
            dense
            label="Vault passphrase"
            autocomplete="new-password"
            :disable="!canEdit || Boolean(busy)"
          />
          <q-input
            v-model="passphraseConfirm"
            type="password"
            outlined
            dense
            label="Confirm passphrase"
            autocomplete="new-password"
            :disable="!canEdit || Boolean(busy)"
          />
        </div>
      </section>

      <p v-else-if="vaultStored" class="vault-status__copy vault-status__copy--ok">
        <q-icon name="check_circle" size="16px" aria-hidden="true" />
        Vault ready on this device.
      </p>
      <p v-else class="vault-status__copy">
        This device does not have your vault yet. Import your encrypted backup in
        advanced settings to publish members-only posts or give access. Updating
        your offer does not need the vault.
      </p>

      <div class="vault-primary">
        <q-btn
          v-if="!configured"
          unelevated
          no-caps
          color="primary"
          icon="rocket_launch"
          label="Turn on memberships"
          :loading="busy === 'enable'"
          :disable="!canEdit || Boolean(busy)"
          @click="enableMembership"
        />
        <template v-else>
          <q-btn
            unelevated
            no-caps
            color="primary"
            icon="save"
            label="Save offer & update membership"
            :loading="busy === 'offer'"
            :disable="!canEdit || Boolean(busy)"
            @click="saveOffer"
          />
          <q-btn flat no-caps color="primary" label="Preview membership page" :to="productPath" />
        </template>
      </div>
      <p class="blog-settings__hint">
        <template v-if="!configured">
          This creates the passphrase-protected vault, publishes your membership
          page, and saves the setting. Approve the prompts in your signing queue.
        </template>
        <template v-else>
          Price changes apply to new subscriptions. Existing recurring payments keep
          their original amount until the reader updates them.
        </template>
      </p>

      <p v-if="message" class="blog-settings__hint q-mt-sm vault-status__copy--ok" role="status">{{ message }}</p>
      <p v-if="error" class="vault-settings__error" role="alert">{{ error }}</p>

      <details class="vault-advanced">
        <summary>Advanced settings</summary>

        <div class="vault-settings__grid">
          <q-toggle
            :model-value="modelValue.enabled"
            label="Enable members-only content"
            :disable="!canEdit || Boolean(busy)"
            @update:model-value="patch({ enabled: $event })"
          />
          <q-toggle
            :model-value="modelValue.watermark"
            label="Show a reader watermark"
            :disable="!canEdit || Boolean(busy)"
            @update:model-value="patch({ watermark: $event })"
          />
        </div>

        <div class="vault-settings__grid">
          <q-input
            :model-value="modelValue.recurrence"
            type="number"
            outlined
            dense
            label="Renewal (hours)"
            min="24"
            max="8760"
            :disable="!canEdit || Boolean(busy)"
            hint="730 hours is one month."
            @update:model-value="patch({ recurrence: Number($event) || 730 })"
          />
          <q-input
            :model-value="modelValue.executions"
            type="number"
            outlined
            dense
            label="Payments"
            min="2"
            max="120"
            :disable="!canEdit || Boolean(busy)"
            hint="How many recurring payments a reader approves."
            @update:model-value="patch({ executions: Number($event) || 12 })"
          />
          <q-input
            :model-value="modelValue.tier"
            outlined
            dense
            label="Tier"
            maxlength="32"
            :disable="!canEdit || Boolean(busy)"
            hint="Grant tier. Keep member unless you run a separate plan."
            @update:model-value="patch({ tier: String($event || 'member').trim() })"
          />
          <q-select
            :model-value="modelValue.archive"
            :options="archiveOptions"
            outlined
            dense
            label="Archive access"
            emit-value
            map-options
            :disable="!canEdit || Boolean(busy)"
            @update:model-value="patch({ archive: $event })"
          />
        </div>

        <div v-if="modelValue.product" class="vault-settings__refs">
          <p><strong>Product</strong> <code>{{ modelValue.product }}</code></p>
          <p><strong>Container</strong> <code>{{ modelValue.container }}</code></p>
          <p v-if="modelValue.bulletin.permlink">
            <strong>Latest access update</strong>
            <code>{{ modelValue.bulletin.author }}/{{ modelValue.bulletin.permlink }}</code>
          </p>
        </div>

        <h4 class="vault-settings__subtitle">Vault backup</h4>
        <p class="blog-settings__hint">
          Export a passphrase-encrypted backup and keep it somewhere safe. It is
          the only way to recover your content keys on a new device.
        </p>

        <q-input
          v-if="vaultStored"
          v-model="passphrase"
          type="password"
          outlined
          dense
          label="Vault passphrase"
          autocomplete="current-password"
          :disable="!canEdit || Boolean(busy)"
          hint="Enter the vault passphrase to export or import a backup."
        />

        <div class="vault-settings__actions">
          <q-btn
            v-if="!configured && !vaultStored"
            unelevated
            no-caps
            color="primary"
            icon="enhanced_encryption"
            label="Create vault only"
            :loading="busy === 'generate'"
            :disable="!canEdit || Boolean(busy) || !passphraseValid"
            @click="generateVault"
          />
          <q-btn
            outline
            no-caps
            icon="download"
            label="Export vault"
            :loading="busy === 'export'"
            :disable="!canEdit || Boolean(busy) || !passphrase"
            @click="exportVault"
          />
          <q-btn
            outline
            no-caps
            icon="upload"
            label="Import vault"
            :disable="!canEdit || Boolean(busy) || !passphrase"
            @click="$refs.vaultFile && $refs.vaultFile.click()"
          />
          <input
            ref="vaultFile"
            type="file"
            accept="application/json,.json"
            class="vault-settings__file"
            @change="importVault"
          />
        </div>

        <h4 class="vault-settings__subtitle">Hive setup</h4>
        <p class="blog-settings__hint">
          Publish the membership product and its hidden access container. Both are
          ordinary Hive comments signed with your posting key; the queue shows
          every operation before it is broadcast.
        </p>
        <div class="vault-settings__actions">
          <q-btn
            v-if="!modelValue.product"
            unelevated
            no-caps
            color="primary"
            icon="rocket_launch"
            label="Publish product & container"
            :loading="busy === 'product'"
            :disable="!canEdit || Boolean(busy)"
            @click="publishSetup"
          />
          <template v-else>
            <q-btn
              outline
              no-caps
              icon="storefront"
              :label="productButtonLabel"
              :loading="busy === 'product'"
              :disable="!canEdit || Boolean(busy)"
              @click="publishProduct"
            />
            <q-btn
              outline
              no-caps
              icon="inventory_2"
              label="Publish grant container"
              :loading="busy === 'container'"
              :disable="!canEdit || Boolean(busy) || !modelValue.product"
              @click="publishContainer"
            />
          </template>
        </div>

        <div class="vault-settings__save">
          <q-btn
            unelevated
            no-caps
            color="primary"
            label="Save Vault settings"
            :disable="!canEdit || Boolean(busy)"
            @click="$emit('save')"
          />
          <span class="blog-settings__size">Vault object: {{ size }} bytes</span>
        </div>
      </details>
    </q-card-section>
  </q-card>
</template>

<style scoped>
.vault-settings__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}

.vault-settings__badge {
  flex: none;
  margin-top: 0.2rem;
}

.vault-settings__banner {
  margin: 0.75rem 0 1rem;
  background: var(--c-surface-2);
  color: var(--c-text);
  border: 1px solid var(--c-border);
  font-size: var(--fs-sm);
}

.vault-settings__banner-body {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem 1rem;
  flex-wrap: wrap;
}

.vault-status__actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex-wrap: wrap;
}

.vault-status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  margin: 0.9rem 0 0;
  padding: 0.9rem 1rem;
  border: 1px solid color-mix(in srgb, var(--c-positive) 40%, var(--c-border));
  border-radius: 10px;
  background: color-mix(in srgb, var(--c-positive) 8%, var(--c-surface));
}

.vault-status__title {
  margin: 0;
  font-weight: 700;
}

.vault-status__copy {
  margin: 0.2rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.vault-status__copy--ok {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--c-positive);
}

.vault-step {
  margin-top: 1.4rem;
}

.vault-level {
  margin-top: 0.9rem;
  padding: 0.9rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
}

.vault-level__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.vault-level__head strong {
  font-size: var(--fs-sm);
}

.vault-level__head span {
  margin-left: 0.55rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.vault-level__keys {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-top: 0.75rem;
}

.vault-settings__subtitle {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0 0 0.35rem;
  font-size: var(--fs-base);
}

.vault-step__number {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.55rem;
  height: 1.55rem;
  border: 1px solid var(--c-primary);
  border-radius: 50%;
  color: var(--c-primary);
  font-size: var(--fs-xs);
  font-weight: 700;
}

.vault-settings__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 0.75rem;
  align-items: start;
  margin-top: 0.75rem;
}

.vault-settings__refs {
  margin-top: 0.9rem;
  padding: 0.75rem;
  border: 1px solid var(--c-border);
  border-radius: 10px;
  background: var(--c-surface-2);
  font-size: var(--fs-xs);
}

.vault-settings__refs p {
  margin: 0.2rem 0;
  overflow-wrap: anywhere;
}

.vault-primary {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 1.1rem;
}

.vault-settings__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.75rem;
}

.vault-settings__file {
  display: none;
}

.vault-settings__error {
  margin: 0.5rem 0 0;
  color: var(--c-warning);
  font-size: var(--fs-sm);
}

.vault-settings__save {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-top: 1rem;
}

.vault-advanced {
  margin-top: 1.4rem;
  padding-top: 0.9rem;
  border-top: 1px solid var(--c-border-subtle);
}

.vault-advanced summary {
  cursor: pointer;
  color: var(--c-link);
  font-size: var(--fs-sm);
  font-weight: 600;
}
</style>

<script>
import { BLOG_MAX_BYTES, VAULT_MAX_BYTES, VAULT_MAX_PLANS } from 'src/config/blog'
import { openLogin } from 'src/utils/openLogin'
import {
  defaultVaultSettings,
  formatVaultPrice,
  normalizeVaultSettings,
  vaultPlanList,
  vaultPlanPermlink
} from 'src/services/vaultSettings'
import { vaultRecurrencePhrase } from 'src/services/vaultPayments'
import {
  createCreatorVault,
  saveCreatorVault,
  loadCreatorVault,
  hasCreatorVault,
  exportCreatorVault,
  importCreatorVault,
  ensureTierKeys
} from 'src/services/vaultKeys'
import {
  getCreatorVault,
  setCreatorVaultSession
} from 'src/services/vaultSession'
import {
  buildVaultContainerOperation,
  buildVaultProductOperation
} from 'src/services/vaultProduct'

export default {
  name: 'VaultSettings',
  props: {
    account: { type: Object, default: null },
    modelValue: { type: Object, default: () => defaultVaultSettings() },
    canEdit: { type: Boolean, default: false }
  },
  emits: ['update:modelValue', 'save', 'queue'],
  data () {
    return {
      passphrase: '',
      passphraseConfirm: '',
      priceInput: '',
      benefitsText: '',
      vaultStored: false,
      busy: '',
      message: '',
      error: '',
      tierKeyNotice: '',
      tierKeyError: '',
      archiveOptions: [
        { label: 'Full archive', value: 'all' },
        { label: 'Current period only', value: 'current' }
      ],
      maxPlans: VAULT_MAX_PLANS,
      planCadenceOptions: [
        { label: 'Monthly', value: 730, executions: 12 },
        { label: 'Annual', value: 8760, executions: 2 },
        { label: 'Weekly', value: 168, executions: 12 }
      ]
    }
  },
  computed: {
    accountName () {
      return (this.account && this.account.name) || ''
    },
    dashboardPath () {
      return '/settings/blog/vault' + (this.accountName ? '?account=' + encodeURIComponent(this.accountName) : '')
    },
    productPath () {
      const product = String(this.modelValue.product || '').trim()
      if (!product.includes('/')) return this.accountName ? '/@' + this.accountName : '/'
      const [author, permlink] = product.split('/')
      return '/@' + author + '/' + permlink
    },
    configured () {
      return Boolean(this.modelValue.enabled && this.modelValue.product)
    },
    cadenceLabel () {
      return vaultRecurrencePhrase(this.modelValue.recurrence)
    },
    passphraseValid () {
      return this.passphrase.length >= 10 && this.passphrase === this.passphraseConfirm
    },
    size () {
      try {
        return new TextEncoder().encode(JSON.stringify(this.modelValue)).length
      } catch {
        return 0
      }
    },
    maxBytes () {
      return Math.min(VAULT_MAX_BYTES, BLOG_MAX_BYTES)
    },
    productButtonLabel () {
      return this.modelValue.product ? 'Update membership product' : 'Publish membership product'
    },
    allPlans () {
      return vaultPlanList(this.modelValue)
    },
    additionalPlans () {
      return this.allPlans.slice(1)
    },
    canAddPlan () {
      return this.additionalPlans.length < VAULT_MAX_PLANS - 1
    }
  },
  watch: {
    'modelValue.price' (value) {
      this.priceInput = typeof value === 'string' ? value : ''
    },
    'modelValue.benefits' (value) {
      this.benefitsText = Array.isArray(value) ? value.join('\n') : ''
    }
  },
  created () {
    this.priceInput = this.modelValue.price || ''
    this.benefitsText = Array.isArray(this.modelValue.benefits) ? this.modelValue.benefits.join('\n') : ''
    this.vaultStored = Boolean(this.accountName && hasCreatorVault(this.accountName))
  },
  methods: {
    signIn () {
      openLogin()
    },
    patch (changes) {
      const next = normalizeVaultSettings(this.syncedPlans({ ...this.modelValue, ...changes }), { account: this.account })
      this.$emit('update:modelValue', next.settings)
      if (!next.ok) this.error = next.errors[0] || 'The Vault settings are not valid.'
      else this.error = ''
    },
    commitPrice () {
      const formatted = formatVaultPrice(this.priceInput)
      if (!formatted) {
        this.error = 'Use a price like 5.000 HBD'
        this.priceInput = this.modelValue.price || ''
        return
      }
      this.priceInput = formatted
      this.patch({ price: formatted })
    },
    priceRule (value) {
      return Boolean(formatVaultPrice(value)) || 'Use a price like 5.000 HBD'
    },
    benefitsFromText () {
      return String(this.benefitsText || '')
        .split('\n')
        .map(item => item.trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 6)
    },
    commitBenefits () {
      this.patch({ benefits: this.benefitsFromText() })
    },
    syncedPlans (settings) {
      if (!Array.isArray(settings.plans) || !settings.plans.length) return settings
      const plans = vaultPlanList(settings)
      const first = {
        ...plans[0],
        product: settings.product || plans[0].product || '',
        container: settings.container || plans[0].container,
        title: settings.productTitle,
        description: settings.productDescription,
        price: settings.price,
        recurrence: settings.recurrence,
        executions: settings.executions,
        benefits: settings.benefits,
        archive: settings.archive
      }
      return { ...settings, plans: [first, ...plans.slice(1)] }
    },
    currentSettings () {
      const price = formatVaultPrice(this.priceInput) || this.modelValue.price
      return normalizeVaultSettings(this.syncedPlans({
        ...this.modelValue,
        price,
        benefits: this.benefitsFromText()
      }), { account: this.account }).settings
    },
    plansWithDefault (settings) {
      const plans = vaultPlanList(settings)
      const first = {
        ...plans[0],
        product: settings.product || plans[0].product || '',
        container: settings.container || plans[0].container,
        title: settings.productTitle,
        description: settings.productDescription,
        price: settings.price,
        recurrence: settings.recurrence,
        executions: settings.executions,
        benefits: settings.benefits,
        archive: settings.archive,
        enabled: true
      }
      return [first, ...plans.slice(1)]
    },
    patchPlan (index, changes) {
      const plans = this.plansWithDefault(this.currentSettings())
      if (!plans[index]) return
      plans[index] = { ...plans[index], ...changes }
      this.patch({ plans })
    },
    addPlan () {
      if (!this.canAddPlan) return
      const plans = this.plansWithDefault(this.currentSettings())
      const used = new Set(plans.map(plan => plan.id))
      const id = ['patron', 'supporter', 'friend', 'founder'].find(value => !used.has(value)) || 'level' + (plans.length + 1)
      const base = plans[0]
      plans.push({
        ...base,
        id,
        title: id.charAt(0).toUpperCase() + id.slice(1),
        description: '',
        benefits: [],
        product: '',
        container: base.container || 'banksia-vault',
        enabled: true
      })
      this.patch({ plans })
    },
    removePlan (index) {
      const plans = this.plansWithDefault(this.currentSettings())
      if (index <= 0 || !plans[index]) return
      plans.splice(index, 1)
      this.patch({ plans })
    },
    renamePlan (index, value) {
      const plans = this.plansWithDefault(this.currentSettings())
      const plan = plans[index]
      if (!plan) return
      if (plan.product) {
        this.error = 'A published level keeps its id. Remove it and add a new level to change the address.'
        return
      }
      const id = String(value || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')
      if (!/^[a-z][a-z0-9_-]{0,31}$/.test(id)) {
        this.error = 'Use a level id such as patron or founder.'
        return
      }
      if (plans.some((entry, entryIndex) => entryIndex !== index && entry.id === id)) {
        this.error = 'That level id is already used.'
        return
      }
      this.patchPlan(index, { id })
    },
    commitPlanPrice (index, value) {
      const price = formatVaultPrice(value)
      if (!price) {
        this.error = 'Use a price like 15.000 HBD'
        return
      }
      this.patchPlan(index, { price })
    },
    commitPlanBenefits (index, event) {
      const value = event && event.target ? event.target.value : ''
      const benefits = String(value || '').split('\n').map(item => item.trim().slice(0, 80)).filter(Boolean).slice(0, 6)
      this.patchPlan(index, { benefits })
    },
    planBenefitsText (plan) {
      return Array.isArray(plan && plan.benefits) ? plan.benefits.join('\n') : ''
    },
    planCadenceLabel (plan) {
      return vaultRecurrencePhrase(plan && plan.recurrence)
    },
    buildPlanSettings (plan, settings) {
      return {
        ...settings,
        product: plan.product || this.accountName + '/' + vaultPlanPermlink(plan),
        container: plan.container,
        price: plan.price,
        recurrence: plan.recurrence,
        executions: plan.executions,
        tier: plan.id || 'member',
        archive: plan.archive,
        productTitle: plan.title,
        productDescription: plan.description,
        benefits: plan.benefits
      }
    },
    queuePlanProducts (settings, { containers = true } = {}) {
      const plans = this.plansWithDefault(settings)
      const published = []
      let containerQueued = false
      for (const plan of plans) {
        if (plan.enabled === false) {
          published.push(plan)
          continue
        }
        const permlink = vaultPlanPermlink(plan)
        const planSettings = this.buildPlanSettings(plan, settings)
        const inherits = plans
          .slice(0, plans.indexOf(plan))
          .map(item => item.id)
          .filter(id => id && id !== plan.id)
        const product = buildVaultProductOperation({
          account: this.accountName,
          settings: planSettings,
          permlink,
          plan: plan.id,
          inherits
        })
        if (!product) throw new Error('The ' + (plan.title || plan.id) + ' membership product could not be built.')
        this.$emit('queue', product)
        if (containers && !containerQueued) {
          // All support levels share one keyring and one bulletin container.
          // Create that container once, under the first enabled level product.
          const container = buildVaultContainerOperation({
            account: this.accountName,
            container: plan.container,
            parentAuthor: this.accountName,
            parentPermlink: permlink
          })
          if (!container) throw new Error('The access container could not be built.')
          this.$emit('queue', container)
          containerQueued = true
        }
        published.push({ ...plan, product: this.accountName + '/' + permlink })
      }
      return published
    },
    applyPublishedPlans (published) {
      const first = published[0]
      this.patch({
        enabled: true,
        plans: published,
        product: first.product,
        container: first.container,
        price: first.price,
        recurrence: first.recurrence,
        executions: first.executions,
        productTitle: first.title,
        productDescription: first.description,
        benefits: first.benefits,
        archive: first.archive
      })
    },
    offerSettings () {
      const price = formatVaultPrice(this.priceInput) || this.modelValue.price
      if (!formatVaultPrice(price)) throw new Error('Enter a price like 5.000 HBD.')
      return normalizeVaultSettings(this.syncedPlans({
        ...this.modelValue,
        price,
        benefits: this.benefitsFromText()
      }), { account: this.account }).settings
    },
    async createLevelKeys () {
      this.tierKeyError = ''
      this.tierKeyNotice = ''
      if (!this.accountName) return
      const plans = this.plansWithDefault(this.currentSettings())
      const tiers = plans
        .map(plan => String(plan.id || '').trim().toLowerCase())
        .filter(id => id && id !== 'member')
      if (!tiers.length) {
        this.tierKeyNotice = 'Only the default member level exists, so there are no extra level keys to create.'
        return
      }
      this.busy = 'tierkeys'
      try {
        let vault = getCreatorVault(this.accountName)
        const passphrase = String(this.passphrase || '')
        if (!vault) {
          if (!passphrase) throw new Error('Enter your vault passphrase first, then create the level keys.')
          vault = await loadCreatorVault(this.accountName, passphrase)
        }
        if (!vault) throw new Error('No Vault is stored on this device for @' + this.accountName + '.')
        if (!passphrase) throw new Error('Enter your vault passphrase to save new level keys.')
        const next = ensureTierKeys(vault, tiers)
        await saveCreatorVault(this.accountName, next, passphrase)
        setCreatorVaultSession(this.accountName, next)
        this.vaultStored = true
        const created = tiers.filter(tier => !(vault.tierKeys && vault.tierKeys[tier]))
        this.tierKeyNotice = created.length
          ? 'Created keys for: ' + created.join(', ') + '. Re-export the relay bundle and republish those level products.'
          : 'Every level already has a key set.'
      } catch (err) {
        this.tierKeyError = err && err.message ? err.message : 'The level keys could not be created.'
      } finally {
        this.busy = ''
      }
    },
    async ensureVaultForEnable () {
      if (this.vaultStored) return
      if (!this.passphraseValid) {
        throw new Error('Choose a passphrase of at least 10 characters and confirm it.')
      }
      const vault = await createCreatorVault({
        account: this.accountName,
        passphrase: this.passphrase
      })
      await saveCreatorVault(this.accountName, vault, this.passphrase)
      setCreatorVaultSession(this.accountName, vault)
      this.vaultStored = true
    },
    async enableMembership () {
      this.error = ''
      this.message = ''
      if (!this.canEdit || this.busy) return
      this.busy = 'enable'
      try {
        await this.ensureVaultForEnable()
        const settings = this.offerSettings()
        const published = this.queuePlanProducts(settings)
        this.applyPublishedPlans(published)
        this.message = 'Membership created. Approve the membership pages, access setup and settings in your signing queue.'
        await this.$nextTick()
        this.$emit('save')
      } catch (err) {
        this.error = err?.message || 'The membership could not be turned on.'
      } finally {
        this.busy = ''
      }
    },
    async saveOffer () {
      this.error = ''
      this.message = ''
      if (!this.canEdit || this.busy) return
      this.busy = 'offer'
      try {
        this.publishProduct()
        if (this.error) return
        await this.$nextTick()
        this.$emit('save')
      } finally {
        this.busy = ''
      }
    },
    async generateVault () {
      this.error = ''
      this.message = ''
      if (!this.passphraseValid) {
        this.error = 'Use a passphrase of at least 10 characters and confirm it.'
        return
      }
      this.busy = 'generate'
      try {
        const vault = await createCreatorVault({
          account: this.accountName,
          passphrase: this.passphrase
        })
        await saveCreatorVault(this.accountName, vault, this.passphrase)
        setCreatorVaultSession(this.accountName, vault)
        this.vaultStored = true
        this.message = 'Vault created and encrypted on this device. Export a backup now.'
        this.error = ''
      } catch (err) {
        this.error = err?.message || 'The vault could not be generated.'
      } finally {
        this.busy = ''
      }
    },
    async exportVault () {
      this.error = ''
      this.message = ''
      this.busy = 'export'
      try {
        if (!hasCreatorVault(this.accountName)) {
          this.error = 'No vault is stored on this device for @' + this.accountName + '.'
          return
        }
        const vault = await loadCreatorVault(this.accountName, this.passphrase)
        if (!vault) {
          this.error = 'No vault is stored on this device.'
          return
        }
        const envelope = await exportCreatorVault(vault, this.passphrase)
        const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = 'banksia-vault-' + this.accountName + '.json'
        link.click()
        URL.revokeObjectURL(url)
        this.message = 'Encrypted vault exported. Store it somewhere safe.'
      } catch (err) {
        this.error = err?.message || 'The vault could not be exported. Check the passphrase.'
      } finally {
        this.busy = ''
      }
    },
    async importVault (event) {
      this.error = ''
      this.message = ''
      const file = event?.target?.files?.[0]
      if (!file) return
      this.busy = 'import'
      try {
        if (!this.passphrase) {
          this.error = 'Enter the passphrase that protects the vault file first.'
          return
        }
        const text = await file.text()
        const vault = await importCreatorVault(text, this.passphrase)
        await saveCreatorVault(this.accountName, vault, this.passphrase)
        setCreatorVaultSession(this.accountName, vault)
        this.vaultStored = true
        this.message = 'Vault imported and re-encrypted on this device.'
      } catch (err) {
        this.error = err?.message || 'That vault file could not be imported.'
      } finally {
        if (event?.target) event.target.value = ''
        this.busy = ''
      }
    },
    publishProduct () {
      this.error = ''
      this.message = ''
      this.busy = 'product'
      try {
        const settings = this.offerSettings()
        const published = this.queuePlanProducts(settings)
        this.applyPublishedPlans(published)
        this.message = (this.modelValue.product ? 'Membership update' : 'Membership pages') +
          ' queued. Approve them in your signing queue.'
      } catch (err) {
        this.error = err?.message || 'The membership product could not be built.'
      } finally {
        this.busy = ''
      }
    },
    async publishSetup () {
      this.error = ''
      this.message = ''
      this.busy = 'product'
      try {
        const settings = this.offerSettings()
        const published = this.queuePlanProducts(settings)
        this.applyPublishedPlans(published)
        this.message = 'Products and access containers queued. Approve them, then save the Vault settings.'
      } catch (err) {
        this.error = err?.message || 'The Vault setup could not be prepared.'
      } finally {
        this.busy = ''
      }
    },
    publishContainer () {
      this.error = ''
      this.message = ''
      this.busy = 'container'
      try {
        const product = String(this.modelValue.product || '').trim().toLowerCase()
        const [productAuthor, productPermlink] = product.split('/')
        if (!productAuthor || !productPermlink) {
          throw new Error('Publish the membership product first; the container is a reply under it.')
        }
        if (productAuthor !== this.accountName) {
          throw new Error('The membership product must be authored by @' + this.accountName + '.')
        }
        const operation = buildVaultContainerOperation({
          account: this.accountName,
          container: this.modelValue.container,
          parentAuthor: this.accountName,
          parentPermlink: productPermlink
        })
        if (!operation) throw new Error('The container permlink is not valid.')
        this.$emit('queue', operation)
        this.message = 'Access container queued as a reply to the product. Approve it, then save the Vault settings.'
      } catch (err) {
        this.error = err?.message || 'The grant container could not be built.'
      } finally {
        this.busy = ''
      }
    }
  }
}
</script>
