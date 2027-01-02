<template>
  <q-card flat bordered class="blog-settings__card vault-settings">
    <q-card-section>
      <div class="vault-settings__head">
        <div>
          <h2 class="blog-settings__section-title">{{ $t('vaultSettings.heading') }}</h2>
          <p class="blog-settings__hint">
            {{ $t('vaultSettings.intro', { account: '@' + accountName }) }}
          </p>
        </div>
        <q-badge :color="configured ? 'positive' : 'grey-7'" class="vault-settings__badge">
          {{ configured ? $t('vaultSettings.live') : $t('vaultSettings.off') }}
        </q-badge>
      </div>

      <q-banner v-if="!canEdit" rounded class="vault-settings__banner">
        <template #avatar><q-icon name="lock" /></template>
        <div class="vault-settings__banner-body">
          <span>
            {{ $t('vaultSettings.signInPrompt', { account: '@' + (accountName || $t('vaultSettings.blogOwner')) }) }}
          </span>
          <q-btn unelevated no-caps color="primary" icon="login" :label="$t('userLogin.signIn')" @click="signIn" />
        </div>
      </q-banner>

      <div v-if="configured" class="vault-status" role="status">
        <div>
          <p class="vault-status__title">{{ $t('vaultSettings.liveTitle') }}</p>
          <p class="vault-status__copy">
            {{ allPlans.length > 1 ? $t('vaultSettings.tierCount', { count: allPlans.length }) + ' · ' : '' }}{{ modelValue.price }} {{ cadenceLabel }} · {{ $t('vaultSettings.payDirectly') }}
          </p>
        </div>
        <div class="vault-status__actions">
          <q-btn flat no-caps color="primary" icon="edit_note" :label="$t('vaultSettings.writePost')" to="/compose" />
          <q-btn flat no-caps color="primary" icon="dashboard" :label="$t('vaultSettings.openDashboard')" :to="dashboardPath" />
        </div>
      </div>

      <section v-if="!configured" class="vault-step vault-start" aria-labelledby="vault-start-title">
        <h3 id="vault-start-title" class="vault-settings__subtitle">
          <span class="vault-step__number" aria-hidden="true">★</span>
          {{ $t('vaultSettings.startTemplate') }}
        </h3>
        <p class="blog-settings__hint">
          {{ $t('vaultSettings.templateHint') }}
        </p>
        <div class="vault-template-grid">
          <button
            v-for="template in templates"
            :key="template.id"
            type="button"
            class="vault-template"
            :class="{ 'is-recommended': template.id === 'two-tier' }"
            :disabled="!canEdit || Boolean(busy)"
            @click="applyTemplate(template.id)"
          >
            <span v-if="template.id === 'two-tier'" class="vault-template__badge">{{ $t('vaultSettings.mostPopular') }}</span>
            <span class="vault-template__label">{{ template.label }}</span>
            <span class="vault-template__tagline">{{ template.tagline }}</span>
            <span class="vault-template__copy">{{ template.description }}</span>
            <span class="vault-template__prices">
              <span v-for="plan in template.plans" :key="plan.id">
                {{ $t('vaultSettings.templatePlan', { title: plan.title, price: plan.price }) }}
              </span>
            </span>
          </button>
        </div>
        <p v-if="templateNotice" class="blog-settings__hint vault-template__notice" role="status">
          {{ templateNotice }}
        </p>
      </section>

      <section class="vault-step" aria-labelledby="vault-offer-title">
        <h3 id="vault-offer-title" class="vault-settings__subtitle">
          <span class="vault-step__number" aria-hidden="true">1</span>
          {{ $t('vaultSettings.yourMembership') }}
        </h3>
        <p class="blog-settings__hint">
          {{ $t('vaultSettings.membershipHint') }}
        </p>

        <div class="vault-settings__grid">
          <q-input
            v-model="priceInput"
            outlined
            dense
            :label="$t('vaultSettings.monthlyPrice')"
            suffix="HBD"
            :disable="!canEdit || Boolean(busy)"
            :rules="[priceRule]"
            :hint="$t('vaultSettings.priceHint')"
            @blur="commitPrice"
            @keyup.enter="commitPrice"
          />
        </div>

        <div class="vault-settings__grid vault-settings__grid--copy">
          <q-input
            :model-value="modelValue.productTitle"
            outlined
            dense
            :label="$t('vaultSettings.membershipName')"
            maxlength="80"
            counter
            :disable="!canEdit || Boolean(busy)"
            :hint="$t('vaultSettings.membershipNameHint')"
            @update:model-value="patch({ productTitle: $event })"
          />
          <q-input
            :model-value="modelValue.productDescription"
            type="textarea"
            autogrow
            outlined
            dense
            :label="$t('vaultSettings.whatFansGet')"
            maxlength="600"
            counter
            :disable="!canEdit || Boolean(busy)"
            :hint="$t('vaultSettings.whatFansGetHint')"
            @update:model-value="patch({ productDescription: $event })"
          />
          <q-input
            v-model="benefitsText"
            type="textarea"
            autogrow
            outlined
            dense
            :label="$t('vaultSettings.benefitsLabel')"
            :disable="!canEdit || Boolean(busy)"
            :hint="$t('vaultSettings.benefitsHint')"
            @blur="commitBenefits"
          />
        </div>
      </section>

      <section class="vault-step" aria-labelledby="vault-levels-title">
        <h3 id="vault-levels-title" class="vault-settings__subtitle">
          <span class="vault-step__number" aria-hidden="true">2</span>
          {{ $t('vaultSettings.tiers') }}
        </h3>
        <p class="blog-settings__hint">
          {{ $t('vaultSettings.tiersHint') }}
        </p>
        <p class="blog-settings__hint vault-example">
          <strong>{{ $t('vaultSettings.exampleLadderLabel') }}</strong> {{ $t('vaultSettings.exampleLadderText') }}
        </p>
        <details v-if="additionalPlans.length" class="vault-level__keys">
          <summary>{{ $t('vaultSettings.extraTierKeys') }}</summary>
          <p class="blog-settings__hint">
            {{ $t('vaultSettings.extraTierKeysHint') }}
          </p>
          <q-btn
            outline
            no-caps
            color="primary"
            icon="key"
            :label="$t('vaultSettings.setUpExtraTiers')"
            :loading="busy === 'tierkeys'"
            :disable="!canEdit || Boolean(busy) || !accountName"
            @click="createLevelKeys"
          />
          <p v-if="tierKeyNotice" class="blog-settings__hint" role="status">{{ tierKeyNotice }}</p>
          <p v-if="tierKeyError" class="vault-settings__error" role="alert">{{ tierKeyError }}</p>
        </details>

        <div v-for="(plan, index) in additionalPlans" :key="plan.id" class="vault-level">
          <div class="vault-level__head">
            <div>
              <strong>{{ plan.title || plan.id }}</strong>
              <span>{{ plan.price }} {{ planCadenceLabel(plan) }}</span>
            </div>
            <q-btn flat dense no-caps color="primary" :label="$t('vaultSettings.removeTier')" @click="removePlan(index + 1)" />
          </div>
          <div class="vault-settings__grid vault-settings__grid--copy">
            <q-input
              :model-value="plan.title"
              outlined
              dense
              :label="$t('vaultSettings.tierName')"
              maxlength="80"
              :disable="!canEdit || Boolean(busy)"
              @blur="patchPlan(index + 1, { title: $event.target.value })"
            />
            <q-input
              :model-value="plan.price"
              outlined
              dense
              :label="$t('vaultSettings.price')"
              suffix="HBD"
              :disable="!canEdit || Boolean(busy)"
              @blur="commitPlanPrice(index + 1, $event.target.value)"
            />
          </div>
          <q-input
            :model-value="planBenefitsText(plan)"
            type="textarea"
            autogrow
            outlined
            dense
            :label="$t('vaultSettings.tierAddsLabel')"
            :hint="$t('vaultSettings.tierAddsHint')"
            :disable="!canEdit || Boolean(busy)"
            @blur="commitPlanBenefits(index + 1, $event)"
          />
          <details class="vault-level__advanced">
            <summary>{{ $t('vaultSettings.advancedTierOptions') }}</summary>
            <div class="vault-settings__grid">
              <q-input
                :model-value="plan.id"
                outlined
                dense
                :label="$t('vaultSettings.tierId')"
                :hint="$t('vaultSettings.tierIdHint')"
                :disable="!canEdit || Boolean(busy) || Boolean(plan.product)"
                @blur="renamePlan(index + 1, $event.target.value)"
              />
              <q-select
                :model-value="plan.recurrence"
                :options="planCadenceOptions"
                outlined
                dense
                emit-value
                map-options
                :label="$t('vaultSettings.billingCadence')"
                :disable="!canEdit || Boolean(busy)"
                @update:model-value="patchPlan(index + 1, { recurrence: $event, executions: (planCadenceOptions.find(option => option.value === $event) || {}).executions || plan.executions })"
              />
              <q-input
                :model-value="plan.executions"
                type="number"
                outlined
                dense
                :label="$t('vaultSettings.paymentsPerApproval')"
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
                :label="$t('vaultSettings.archiveAccess')"
                :disable="!canEdit || Boolean(busy)"
                @update:model-value="patchPlan(index + 1, { archive: $event })"
              />
              <q-toggle
                :model-value="plan.enabled !== false"
                :label="$t('vaultSettings.offerTier')"
                :disable="!canEdit || Boolean(busy)"
                @update:model-value="patchPlan(index + 1, { enabled: $event })"
              />
            </div>
          </details>
        </div>

        <q-btn
          v-if="canAddPlan"
          outline
          no-caps
          color="primary"
          icon="add"
          :label="$t('vaultSettings.addAnotherTier')"
          :disable="!canEdit || Boolean(busy)"
          @click="addPlan"
        />
        <p v-else class="blog-settings__hint">
          {{ $t('vaultSettings.maxPlansHint', { count: maxPlans }) }}
        </p>
      </section>

      <section v-if="!vaultStored && !configured" class="vault-step" aria-labelledby="vault-passphrase-title">
        <h3 id="vault-passphrase-title" class="vault-settings__subtitle">
          <span class="vault-step__number" aria-hidden="true">3</span>
          {{ $t('vaultSettings.protectTitle') }}
        </h3>
        <p class="blog-settings__hint">
          {{ $t('vaultSettings.protectHint') }}
        </p>

        <div class="vault-settings__grid">
          <q-input
            v-model="passphrase"
            type="password"
            outlined
            dense
            :label="$t('vaultSettings.vaultPassphrase')"
            autocomplete="new-password"
            :disable="!canEdit || Boolean(busy)"
          />
          <q-input
            v-model="passphraseConfirm"
            type="password"
            outlined
            dense
            :label="$t('vaultSettings.confirmPassphrase')"
            autocomplete="new-password"
            :disable="!canEdit || Boolean(busy)"
          />
        </div>
      </section>

      <p v-else-if="vaultStored" class="vault-status__copy vault-status__copy--ok">
        <q-icon name="check_circle" size="16px" aria-hidden="true" />
        {{ $t('vaultSettings.vaultReady') }}
      </p>
      <p v-else class="vault-status__copy">
        {{ $t('vaultSettings.vaultMissing') }}
      </p>

      <div class="vault-primary">
        <q-btn
          v-if="!configured"
          unelevated
          no-caps
          color="primary"
          icon="rocket_launch"
          :label="$t('vaultSettings.turnOnMemberships')"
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
            :label="$t('vaultSettings.saveOfferUpdate')"
            :loading="busy === 'offer'"
            :disable="!canEdit || Boolean(busy)"
            @click="saveOffer"
          />
          <q-btn flat no-caps color="primary" :label="$t('vaultSettings.previewMembership')" :to="productPath" />
        </template>
      </div>
      <div v-if="!configured" class="vault-next">
        <strong>{{ $t('vaultSettings.whatNext') }}</strong>
        <ol>
          <li>{{ $t('vaultSettings.whatNext1') }}</li>
          <li>{{ $t('vaultSettings.whatNext2') }}</li>
          <li>{{ $t('vaultSettings.whatNext3') }}</li>
        </ol>
      </div>
      <p class="blog-settings__hint">
        <template v-if="!configured">
          {{ $t('vaultSettings.vaultCreatedNote') }}
        </template>
        <template v-else>
          {{ $t('vaultSettings.priceChangeNote') }}
        </template>
      </p>

      <p v-if="message" class="blog-settings__hint q-mt-sm vault-status__copy--ok" role="status">{{ message }}</p>
      <p v-if="error" class="vault-settings__error" role="alert">{{ error }}</p>

      <details class="vault-advanced">
        <summary>{{ $t('vaultSettings.advancedSettings') }}</summary>

        <div class="vault-settings__grid">
          <q-toggle
            :model-value="modelValue.enabled"
            :label="$t('vaultSettings.enableMembersOnly')"
            :disable="!canEdit || Boolean(busy)"
            @update:model-value="patch({ enabled: $event })"
          />
          <q-toggle
            :model-value="modelValue.watermark"
            :label="$t('vaultSettings.showWatermark')"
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
            :label="$t('vaultSettings.renewalHours')"
            min="24"
            max="8760"
            :disable="!canEdit || Boolean(busy)"
            :hint="$t('vaultSettings.renewalHint')"
            @update:model-value="patch({ recurrence: Number($event) || 730 })"
          />
          <q-input
            :model-value="modelValue.executions"
            type="number"
            outlined
            dense
            :label="$t('vaultSettings.payments')"
            min="2"
            max="120"
            :disable="!canEdit || Boolean(busy)"
            :hint="$t('vaultSettings.paymentsHint')"
            @update:model-value="patch({ executions: Number($event) || 12 })"
          />
          <q-input
            :model-value="modelValue.tier"
            outlined
            dense
            :label="$t('vaultSettings.tier')"
            maxlength="32"
            :disable="!canEdit || Boolean(busy)"
            :hint="$t('vaultSettings.tierHint')"
            @update:model-value="patch({ tier: String($event || 'member').trim() })"
          />
          <q-select
            :model-value="modelValue.archive"
            :options="archiveOptions"
            outlined
            dense
            :label="$t('vaultSettings.archiveAccess')"
            emit-value
            map-options
            :disable="!canEdit || Boolean(busy)"
            @update:model-value="patch({ archive: $event })"
          />
        </div>

        <div v-if="modelValue.product" class="vault-settings__refs">
          <p><strong>{{ $t('vaultSettings.refProduct') }}</strong> <code>{{ modelValue.product }}</code></p>
          <p><strong>{{ $t('vaultSettings.refContainer') }}</strong> <code>{{ modelValue.container }}</code></p>
          <p v-if="modelValue.bulletin.permlink">
            <strong>{{ $t('vaultSettings.refLatestAccess') }}</strong>
            <code>{{ modelValue.bulletin.author }}/{{ modelValue.bulletin.permlink }}</code>
          </p>
        </div>

        <h4 class="vault-settings__subtitle">{{ $t('vaultSettings.vaultBackup') }}</h4>
        <p class="blog-settings__hint">
          {{ $t('vaultSettings.vaultBackupHint') }}
        </p>

        <q-input
          v-if="vaultStored"
          v-model="passphrase"
          type="password"
          outlined
          dense
          :label="$t('vaultSettings.vaultPassphrase')"
          autocomplete="current-password"
          :disable="!canEdit || Boolean(busy)"
          :hint="$t('vaultSettings.vaultPassphraseExportHint')"
        />

        <div class="vault-settings__actions">
          <q-btn
            v-if="!configured && !vaultStored"
            unelevated
            no-caps
            color="primary"
            icon="enhanced_encryption"
            :label="$t('vaultSettings.createVaultOnly')"
            :loading="busy === 'generate'"
            :disable="!canEdit || Boolean(busy) || !passphraseValid"
            @click="generateVault"
          />
          <q-btn
            outline
            no-caps
            icon="download"
            :label="$t('vaultSettings.exportVault')"
            :loading="busy === 'export'"
            :disable="!canEdit || Boolean(busy) || !passphrase"
            @click="exportVault"
          />
          <q-btn
            outline
            no-caps
            icon="upload"
            :label="$t('vaultSettings.importVault')"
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

        <h4 class="vault-settings__subtitle">{{ $t('vaultSettings.hiveSetup') }}</h4>
        <p class="blog-settings__hint">
          {{ $t('vaultSettings.hiveSetupHint') }}
        </p>
        <div class="vault-settings__actions">
          <q-btn
            v-if="!modelValue.product"
            unelevated
            no-caps
            color="primary"
            icon="rocket_launch"
            :label="$t('vaultSettings.publishSetup')"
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
              :label="$t('vaultSettings.publishContainer')"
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
            :label="$t('vaultSettings.saveSettings')"
            :disable="!canEdit || Boolean(busy)"
            @click="$emit('save')"
          />
          <span class="blog-settings__size">{{ $t('vaultSettings.vaultObjectSize', { size }) }}</span>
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

.vault-template-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 0.75rem;
  margin-top: 0.85rem;
}

.vault-template {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-height: 9.5rem;
  padding: 0.9rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  background: var(--c-surface);
  color: var(--c-text);
  text-align: left;
  cursor: pointer;
  transition: border-color 120ms ease, transform 120ms ease, box-shadow 120ms ease;
}

.vault-template:hover:not(:disabled),
.vault-template:focus-visible {
  border-color: var(--c-primary);
  box-shadow: 0 8px 24px color-mix(in srgb, var(--c-primary) 12%, transparent);
  transform: translateY(-1px);
  outline: none;
}

.vault-template.is-recommended {
  border-color: color-mix(in srgb, var(--c-primary) 64%, var(--c-border));
  background:
    linear-gradient(150deg, color-mix(in srgb, var(--c-primary) 10%, transparent), transparent 62%),
    var(--c-surface);
}

.vault-template__badge {
  align-self: flex-start;
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
  background: var(--c-primary);
  color: var(--c-on-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.vault-template__label {
  font-size: var(--fs-base);
  font-weight: 700;
}

.vault-template__tagline {
  color: var(--c-primary);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.vault-template__copy {
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.vault-template__prices {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  margin-top: auto;
  padding-top: 0.45rem;
  border-top: 1px solid var(--c-border-subtle);
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.vault-template__notice {
  margin-top: 0.65rem;
  padding: 0.5rem 0.65rem;
  border-left: 3px solid var(--c-primary);
  background: color-mix(in srgb, var(--c-primary) 7%, transparent);
}

.vault-next {
  margin-top: 0.85rem;
  padding: 0.7rem 0.85rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-md);
  background: var(--c-surface-2);
  font-size: var(--fs-sm);
}

.vault-next strong {
  display: block;
  margin-bottom: 0.35rem;
}

.vault-next ol {
  margin: 0;
  padding-left: 1.1rem;
  color: var(--c-text-muted);
}

.vault-next li + li {
  margin-top: 0.2rem;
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
  margin-top: 0.75rem;
}

.vault-example {
  padding: 0.55rem 0.7rem;
  border-left: 3px solid color-mix(in srgb, var(--c-primary) 55%, transparent);
  background: color-mix(in srgb, var(--c-primary) 6%, transparent);
}

.vault-level__keys summary,
.vault-level__advanced summary {
  cursor: pointer;
  color: var(--c-link);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.vault-level__keys[open] summary,
.vault-level__advanced[open] summary {
  margin-bottom: 0.6rem;
}

.vault-level__advanced {
  margin-top: 0.65rem;
  padding-top: 0.55rem;
  border-top: 1px solid var(--c-border-subtle);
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
import { t } from 'src/i18n'
import { BLOG_MAX_BYTES, VAULT_MAX_BYTES, VAULT_MAX_PLANS } from 'src/config/blog'
import { openLogin } from 'src/utils/openLogin'
import {
  defaultVaultSettings,
  formatVaultPrice,
  normalizeVaultSettings,
  vaultPlanList,
  vaultPlanPermlink
} from 'src/services/vault/vaultSettings'
import { vaultRecurrencePhrase } from 'src/services/vault/vaultPayments'
import {
  createCreatorVault,
  saveCreatorVault,
  loadCreatorVault,
  hasCreatorVault,
  exportCreatorVault,
  importCreatorVault,
  ensureTierKeys
} from 'src/services/vault/vaultKeys'
import {
  getCreatorVault,
  setCreatorVaultSession
} from 'src/services/vault/vaultSession'
import {
  buildVaultContainerOperation,
  buildVaultProductOperation
} from 'src/services/vault/vaultProduct'
import { applyVaultTemplate, vaultTemplates } from 'src/services/vault/vaultTemplates'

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
      templateNotice: '',
      maxPlans: VAULT_MAX_PLANS
    }
  },
  computed: {
    archiveOptions () {
      return [
        { label: t('vaultSettings.archiveFull'), value: 'all' },
        { label: t('vaultSettings.archiveCurrent'), value: 'current' }
      ]
    },
    planCadenceOptions () {
      return [
        { label: t('vaultSettings.cadenceMonthly'), value: 730, executions: 12 },
        { label: t('vaultSettings.cadenceAnnual'), value: 8760, executions: 2 },
        { label: t('vaultSettings.cadenceWeekly'), value: 168, executions: 12 }
      ]
    },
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
      return this.modelValue.product ? t('vaultSettings.updateProduct') : t('vaultSettings.publishProduct')
    },
    allPlans () {
      return vaultPlanList(this.modelValue)
    },
    additionalPlans () {
      return this.allPlans.slice(1)
    },
    canAddPlan () {
      return this.additionalPlans.length < VAULT_MAX_PLANS - 1
    },
    templates () {
      return vaultTemplates()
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
      if (!next.ok) this.error = next.errors[0] || t('vaultSettings.invalidError')
      else this.error = ''
    },
    commitPrice () {
      const formatted = formatVaultPrice(this.priceInput)
      if (!formatted) {
        this.error = t('vaultSettings.priceError')
        this.priceInput = this.modelValue.price || ''
        return
      }
      this.priceInput = formatted
      this.patch({ price: formatted })
    },
    priceRule (value) {
      return Boolean(formatVaultPrice(value)) || t('vaultSettings.priceError')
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
    applyTemplate (id) {
      if (!this.canEdit || this.busy) return
      const next = applyVaultTemplate(this.modelValue, id)
      if (!next) return
      const normalized = normalizeVaultSettings(next, { account: this.account })
      if (!normalized.ok) {
        this.error = normalized.errors[0] || t('vaultSettings.templateError')
        return
      }
      this.$emit('update:modelValue', normalized.settings)
      this.priceInput = normalized.settings.price
      this.benefitsText = Array.isArray(normalized.settings.benefits)
        ? normalized.settings.benefits.join('\n')
        : ''
      this.error = ''
      const plans = vaultPlanList(normalized.settings)
      this.templateNotice = plans.length > 1
        ? t('vaultSettings.templateReadyMulti', { count: plans.length })
        : t('vaultSettings.templateReadySingle')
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
      const id = ['superfan', 'vip', 'friend', 'founder'].find(value => !used.has(value)) || 'level' + (plans.length + 1)
      const example = vaultTemplates()
        .flatMap(template => template.plans)
        .find(plan => plan.id === id)
      const base = plans[0]
      plans.push({
        ...base,
        id,
        title: example ? example.title : id.charAt(0).toUpperCase() + id.slice(1),
        description: '',
        price: example ? example.price : base.price,
        benefits: example ? [...example.benefits] : [],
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
        this.error = t('vaultSettings.publishedLevelIdError')
        return
      }
      const id = String(value || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')
      if (!/^[a-z][a-z0-9_-]{0,31}$/.test(id)) {
        this.error = t('vaultSettings.levelIdError')
        return
      }
      if (plans.some((entry, entryIndex) => entryIndex !== index && entry.id === id)) {
        this.error = t('vaultSettings.levelIdTaken')
        return
      }
      this.patchPlan(index, { id })
    },
    commitPlanPrice (index, value) {
      const price = formatVaultPrice(value)
      if (!price) {
        this.error = t('vaultSettings.planPriceError')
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
        if (!product) throw new Error(t('vaultSettings.productBuildError', { plan: plan.title || plan.id }))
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
          if (!container) throw new Error(t('vaultSettings.containerBuildError'))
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
      if (!formatVaultPrice(price)) throw new Error(t('vaultSettings.priceError'))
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
        this.tierKeyNotice = t('vaultSettings.onlyMemberLevel')
        return
      }
      this.busy = 'tierkeys'
      try {
        let vault = getCreatorVault(this.accountName)
        const passphrase = String(this.passphrase || '')
        if (!vault) {
          if (!passphrase) throw new Error(t('vaultSettings.enterPassphraseForKeys'))
          vault = await loadCreatorVault(this.accountName, passphrase)
        }
        if (!vault) throw new Error(t('vaultSettings.noVaultForAccount', { account: '@' + this.accountName }))
        if (!passphrase) throw new Error(t('vaultSettings.enterPassphraseToSaveKeys'))
        const next = ensureTierKeys(vault, tiers)
        await saveCreatorVault(this.accountName, next, passphrase)
        setCreatorVaultSession(this.accountName, next)
        this.vaultStored = true
        const created = tiers.filter(tier => !(vault.tierKeys && vault.tierKeys[tier]))
        this.tierKeyNotice = created.length
          ? t('vaultSettings.keysCreated', { tiers: created.join(', ') })
          : t('vaultSettings.keysAlreadyPresent')
      } catch (err) {
        this.tierKeyError = err && err.message ? err.message : t('vaultSettings.levelKeysError')
      } finally {
        this.busy = ''
      }
    },
    async ensureVaultForEnable () {
      if (this.vaultStored) return
      if (!this.passphraseValid) {
        throw new Error(t('vaultSettings.passphraseError'))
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
        const plans = this.plansWithDefault(settings)
        const extraTiers = plans
          .map(plan => String(plan.id || '').trim().toLowerCase())
          .filter(id => id && id !== 'member')
        if (extraTiers.length) {
          if (!String(this.passphrase || '')) {
            throw new Error(t('vaultSettings.enterPassphraseForExtraTiers'))
          }
          await this.createLevelKeys()
          if (this.tierKeyError) throw new Error(this.tierKeyError)
          this.busy = 'enable'
        }
        const published = this.queuePlanProducts(settings)
        this.applyPublishedPlans(published)
        this.message = t('vaultSettings.membershipCreated')
        await this.$nextTick()
        this.$emit('save')
      } catch (err) {
        this.error = err?.message || t('vaultSettings.enableError')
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
        const extraTiers = this.plansWithDefault(this.currentSettings())
          .map(plan => String(plan.id || '').trim().toLowerCase())
          .filter(id => id && id !== 'member')
        if (extraTiers.length && String(this.passphrase || '')) {
          await this.createLevelKeys()
          if (this.tierKeyError) throw new Error(this.tierKeyError)
          this.busy = 'offer'
        }
        this.publishProduct()
        if (this.error) return
        if (extraTiers.length && !String(this.passphrase || '')) {
          this.message += ' ' + t('vaultSettings.newTierReminder')
        }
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
        this.error = t('vaultSettings.passphraseError')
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
        this.message = t('vaultSettings.vaultCreated')
        this.error = ''
      } catch (err) {
        this.error = err?.message || t('vaultSettings.vaultGenerateError')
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
          this.error = t('vaultSettings.noVaultForAccount', { account: '@' + this.accountName })
          return
        }
        const vault = await loadCreatorVault(this.accountName, this.passphrase)
        if (!vault) {
          this.error = t('vaultSettings.noVaultStored')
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
        this.message = t('vaultSettings.vaultExported')
      } catch (err) {
        this.error = err?.message || t('vaultSettings.vaultExportError')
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
          this.error = t('vaultSettings.enterVaultFilePassphrase')
          return
        }
        const text = await file.text()
        const vault = await importCreatorVault(text, this.passphrase)
        await saveCreatorVault(this.accountName, vault, this.passphrase)
        setCreatorVaultSession(this.accountName, vault)
        this.vaultStored = true
        this.message = t('vaultSettings.vaultImported')
      } catch (err) {
        this.error = err?.message || t('vaultSettings.vaultImportError')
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
        this.message = this.modelValue.product
          ? t('vaultSettings.membershipUpdateQueued')
          : t('vaultSettings.membershipPagesQueued')
      } catch (err) {
        this.error = err?.message || t('vaultSettings.productError')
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
        this.message = t('vaultSettings.setupQueued')
      } catch (err) {
        this.error = err?.message || t('vaultSettings.setupError')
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
          throw new Error(t('vaultSettings.containerNeedsProduct'))
        }
        if (productAuthor !== this.accountName) {
          throw new Error(t('vaultSettings.productAuthorError', { account: '@' + this.accountName }))
        }
        const operation = buildVaultContainerOperation({
          account: this.accountName,
          container: this.modelValue.container,
          parentAuthor: this.accountName,
          parentPermlink: productPermlink
        })
        if (!operation) throw new Error(t('vaultSettings.containerPermlinkError'))
        this.$emit('queue', operation)
        this.message = t('vaultSettings.containerQueued')
      } catch (err) {
        this.error = err?.message || t('vaultSettings.grantContainerError')
      } finally {
        this.busy = ''
      }
    }
  }
}
</script>
