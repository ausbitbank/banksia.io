<template>
  <q-page class="create-community-page">
    <div class="create-community-shell">
      <header class="create-community-head">
        <div>
          <div class="home-eyebrow">{{ $t('createCommunity.eyebrow') }}</div>
          <h1 class="page-title">{{ $t('createCommunity.title') }}</h1>
          <p class="page-intro">
            {{ $t('createCommunity.introBefore') }}<code>hive-1</code>{{ $t('createCommunity.introAfter') }}
          </p>
        </div>
        <q-btn flat no-caps icon="arrow_back" :label="$t('createCommunity.communitiesButton')" to="/communities" />
      </header>

      <q-card v-if="!loggedInUser" flat bordered class="create-community-signin">
        <q-icon name="login" size="2rem" aria-hidden="true" />
        <h2>{{ $t('createCommunity.signInFirstTitle') }}</h2>
        <p>{{ $t('createCommunity.signInFirstBody') }}</p>
        <q-btn color="primary" no-caps icon="login" :label="$t('userLogin.signIn')" @click="openLogin" />
      </q-card>

      <q-card v-else-if="success" flat bordered class="create-community-success">
        <q-icon name="check_circle" size="2.4rem" color="positive" aria-hidden="true" />
        <h2>{{ $t('createCommunity.liveTitle', { community: communityName }) }}</h2>
        <p>{{ title }}</p>
        <ul class="create-community-progress">
          <li v-for="item in successChecklist" :key="item.id">
            <q-icon name="check_circle" size="16px" color="positive" aria-hidden="true" />
            <span><strong>{{ item.label }}</strong><small>{{ item.detail }}</small></span>
          </li>
        </ul>
        <div class="create-community-actions">
          <q-btn color="primary" no-caps icon="forum" :label="$t('createCommunity.openCommunity')" :to="'/c/' + communityName" />
          <q-btn outline color="primary" no-caps icon="edit_note" :label="$t('createCommunity.writeFirstPost')" :to="{ path: '/compose', query: { community: communityName } }" />
        </div>
        <p class="create-community-warning">{{ $t('createCommunity.recoveryWarning') }}</p>
      </q-card>

      <template v-else>
        <q-card flat bordered class="create-community-card">
          <q-card-section>
            <div class="home-eyebrow">{{ $t('createCommunity.stepType') }}</div>
            <h2 class="create-community-title">{{ $t('createCommunity.whoCanPost') }}</h2>
          </q-card-section>
          <q-card-section class="create-community-types" role="radiogroup" :aria-label="$t('createCommunity.communityTypeAria')">
            <button
              v-for="type in communityTypes"
              :key="type.value"
              type="button"
              class="create-community-type"
              :class="{ 'create-community-type--active': typeId === type.value }"
              role="radio"
              :aria-checked="typeId === type.value"
              :disabled="creating"
              @click="selectType(type.value)"
            >
              <q-icon :name="type.value === 1 ? 'public' : type.value === 2 ? 'article' : 'groups'" size="22px" aria-hidden="true" />
              <strong>{{ type.label }}</strong>
              <span>{{ type.description }}</span>
            </button>
          </q-card-section>
        </q-card>

        <q-card flat bordered class="create-community-card">
          <q-card-section>
            <div class="home-eyebrow">{{ $t('createCommunity.stepDetails') }}</div>
            <h2 class="create-community-title">{{ $t('createCommunity.whatAbout') }}</h2>
          </q-card-section>
          <q-card-section class="create-community-fields">
            <q-input
              v-model="title"
              outlined
              dense
              :label="$t('createCommunity.titleLabel')"
              maxlength="20"
              counter
              :disable="creating"
              :error="Boolean(errors.title)"
              :error-message="errors.title"
              :hint="$t('createCommunity.titleHint')"
            />
            <q-input
              v-model="about"
              outlined
              dense
              :label="$t('createCommunity.shortDescriptionLabel')"
              maxlength="120"
              counter
              :disable="creating"
              :error="Boolean(errors.about)"
              :error-message="errors.about"
            />
            <q-select
              v-model="lang"
              outlined
              dense
              :label="$t('createCommunity.languageLabel')"
              :options="languageOptions"
              :disable="creating"
              emit-value
              map-options
            />
            <q-input
              v-model="description"
              outlined
              dense
              type="textarea"
              autogrow
              :label="$t('createCommunity.descriptionLabel')"
              maxlength="1000"
              counter
              :disable="creating"
              :error="Boolean(errors.description)"
              :error-message="errors.description"
            />
            <q-input
              v-model="flagText"
              outlined
              dense
              type="textarea"
              autogrow
              :label="$t('createCommunity.rulesLabel')"
              maxlength="1000"
              counter
              :disable="creating"
              :error="Boolean(errors.flagText)"
              :error-message="errors.flagText"
            />
            <q-toggle v-model="nsfw" :label="$t('createCommunity.nsfwLabel')" :disable="creating" />
          </q-card-section>
        </q-card>

        <q-card flat bordered class="create-community-card">
          <q-card-section>
            <div class="home-eyebrow">{{ $t('createCommunity.stepAccount') }}</div>
            <h2 class="create-community-title">{{ $t('createCommunity.reserveNameTitle') }}</h2>
          </q-card-section>
          <q-card-section class="create-community-fields">
            <div class="create-community-name-row">
              <q-input
                :model-value="communityName"
                outlined
                dense
                readonly
                :label="$t('createCommunity.communityAccountLabel')"
                :hint="$t('createCommunity.communityAccountHint')"
              />
              <q-btn outline no-caps color="primary" icon="refresh" :label="$t('createCommunity.newName')" :disable="creating || checking" @click="regenerateName" />
              <q-btn outline no-caps color="primary" icon="search" :label="$t('createCommunity.checkButton')" :loading="checking" :disable="creating" @click="checkName" />
            </div>
            <p v-if="nameMessage" class="create-community-name-status" :class="'is-' + nameStatus">{{ nameMessage }}</p>

            <div class="create-community-cost">
              <div><span>{{ $t('createCommunity.accountTokens') }}</span><strong>{{ tokenCount }}</strong></div>
              <div><span>{{ $t('createCommunity.liquidHiveCost') }}</span><strong>{{ accountBalance }}</strong></div>
              <div><span>{{ $t('createCommunity.creationFee') }}</span><strong>{{ creationFee }}</strong></div>
            </div>

            <q-option-group
              v-model="funding"
              :options="fundingOptions"
              color="primary"
              :disable="creating"
            />
            <p class="create-community-hint">{{ $t('createCommunity.rcDelegationHint', { rc: rcDelegationLabel }) }}</p>
          </q-card-section>
        </q-card>

        <q-card flat bordered class="create-community-card">
          <q-card-section>
            <div class="home-eyebrow">{{ $t('createCommunity.stepKeys') }}</div>
            <h2 class="create-community-title">{{ $t('createCommunity.saveRecoveryTitle') }}</h2>
          </q-card-section>
          <q-card-section class="create-community-fields">
            <q-banner rounded class="create-community-warning-banner">
              <template #avatar><q-icon name="warning" color="warning" aria-hidden="true" /></template>
              {{ $t('createCommunity.keyWarning') }}
            </q-banner>
            <div class="create-community-actions">
              <q-btn color="orange" no-caps icon="enhanced_encryption" :label="$t('createCommunity.generateKeys')" :disable="creating || Boolean(keys)" @click="generateCommunityKeys" />
              <template v-if="keys">
                <q-btn dense outline no-caps icon="download" :label="$t('createCommunity.downloadRecovery')" @click="downloadKeys" />
                <q-btn dense flat no-caps icon="content_copy" :label="$t('createCommunity.copyKeys')" @click="copyKeys" />
              </template>
            </div>
            <json-viewer v-if="keys" :data="keys" class="create-community-keys" />
            <q-checkbox v-if="keys" v-model="confirmedSaved" :label="$t('createCommunity.savedKeysLabel')" :disable="creating" />
          </q-card-section>
        </q-card>

        <q-card flat bordered class="create-community-card">
          <q-card-section class="create-community-submit">
            <div>
              <div class="home-eyebrow">{{ $t('createCommunity.stepCreate') }}</div>
              <h2 class="create-community-title">{{ $t('createCommunity.createName', { name: communityName }) }}</h2>
              <p class="create-community-hint">
                {{ $t('createCommunity.createHint', { funding: funding === 'token' ? $t('createCommunity.fundingToken') : $t('createCommunity.fundingHive') }) }}
              </p>
            </div>
            <div class="create-community-actions">
              <q-btn
                color="primary"
                no-caps
                icon="groups"
                :label="creating ? $t('createCommunity.creating') : createLabel"
                :loading="creating"
                :disable="!canCreate"
                @click="createCommunity"
              />
            </div>
          </q-card-section>
        </q-card>

        <q-card v-if="progress.length" flat bordered class="create-community-card">
          <q-card-section>
            <div class="home-eyebrow">{{ $t('createCommunity.progressEyebrow') }}</div>
            <h2 class="create-community-title">{{ $t('createCommunity.creatingHeading', { name: communityName }) }}</h2>
            <ul class="create-community-progress">
              <li v-for="item in progress" :key="item.id" :class="'is-' + item.status">
                <q-icon :name="item.status === 'done' ? 'check_circle' : item.status === 'error' ? 'error' : item.status === 'active' ? 'sync' : 'circle'" size="16px" :color="item.status === 'done' ? 'positive' : item.status === 'error' ? 'negative' : 'grey'" aria-hidden="true" />
                <span><strong>{{ item.label }}</strong><small v-if="item.detail">{{ item.detail }}</small></span>
              </li>
            </ul>
            <p v-if="error" class="create-community-error">{{ error }}</p>
            <q-btn v-if="error && awaitingBootstrap" class="q-mt-sm" outline color="primary" no-caps icon="refresh" :label="$t('createCommunity.retrySetup')" :loading="bootstrapping" @click="bootstrapCommunity" />
          </q-card-section>
        </q-card>
      </template>
    </div>
  </q-page>
</template>

<script>
import { defineAsyncComponent } from 'vue'
import { copyToClipboard, exportFile } from 'quasar'
import { setPageMeta } from 'src/utils/pageMeta'
import { formatNumber } from 'src/i18n'
import { fetchCommunity, invalidateCommunityCache } from 'src/services/chain/chainData'
import { pollWhileVisible } from 'src/services/polling'
import { buildAccountCreationMetadata } from 'src/services/account/accountOnboarding'
import { buildDelegationOperations } from 'src/services/account/accountDelegation'
import {
  buildCommunityBootstrapOperations,
  buildCommunityCreatorSubscribe,
  communityCreationChecklist,
  generateCommunityName,
  validateCommunityCreationDraft
} from 'src/services/community/communityCreate'
import { COMMUNITY_TYPES } from 'src/services/community/communityIdentity'
import { COMMUNITY_LANGUAGES } from 'src/services/community/communityOps'
import { broadcastOperations, createPassword, generateKeys } from 'src/services/hive/hiveTx'
import { guardDirectSigning } from 'src/services/security/signingGate'

const COMMUNITY_RC_DELEGATION = 5_000_000_000

export default {
  name: 'CreateCommunityPage',
  components: {
    jsonViewer: defineAsyncComponent(() => import('components/JsonViewer.vue'))
  },
  data () {
    return {
      communityTypes: COMMUNITY_TYPES,
      languageOptions: COMMUNITY_LANGUAGES.map(code => ({ label: code.toUpperCase(), value: code })),
      typeId: 1,
      title: '',
      about: '',
      lang: 'en',
      description: '',
      flagText: '',
      nsfw: false,
      communityName: '',
      nameStatus: 'idle',
      checking: false,
      keys: null,
      generatedAuthorities: null,
      confirmedSaved: false,
      funding: 'hive',
      creating: false,
      bootstrapping: false,
      success: false,
      error: '',
      progress: [],
      chainProperties: null,
      pollTimer: null,
      pollAttempts: 0,
      awaitingBootstrap: false
    }
  },
  computed: {
    loggedInUser () {
      return this.$hiveStore.user.username || ''
    },
    account () {
      return this.$hiveStore.accounts[this.loggedInUser] || null
    },
    tokenCount () {
      return Number(this.account?.pending_claimed_accounts) || 0
    },
    accountBalance () {
      return String(this.account?.balance || '0.000 HIVE')
    },
    liquidHive () {
      const value = parseFloat(String(this.account?.balance || '0').split(' ')[0])
      return Number.isFinite(value) ? value : 0
    },
    creationFee () {
      return this.formatCreationFee(this.chainProperties?.account_creation_fee)
    },
    creationFeeAmount () {
      const amount = parseFloat(this.creationFee)
      return Number.isFinite(amount) ? amount : 3
    },
    canUseToken () {
      return this.tokenCount > 0
    },
    canUseHive () {
      return this.liquidHive >= this.creationFeeAmount
    },
    fundingOptions () {
      return [
        { label: this.$t('createCommunity.fundingUseToken', { count: this.tokenCount }), value: 'token', disable: !this.canUseToken },
        { label: this.$t('createCommunity.fundingPayHive', { fee: this.creationFee }), value: 'hive', disable: !this.canUseHive }
      ]
    },
    rcDelegationLabel () {
      return formatNumber(COMMUNITY_RC_DELEGATION / 1e9) + 'B'
    },
    draft () {
      return {
        community: this.communityName,
        creator: this.loggedInUser,
        typeId: this.typeId,
        title: this.title,
        about: this.about,
        lang: this.lang,
        description: this.description,
        flagText: this.flagText,
        nsfw: this.nsfw
      }
    },
    validation () {
      return validateCommunityCreationDraft(this.draft)
    },
    errors () {
      const out = {}
      for (const message of this.validation.errors) {
        if (/title/i.test(message)) out.title = out.title || message
        else if (/about/i.test(message)) out.about = out.about || message
        else if (/language/i.test(message)) out.lang = out.lang || message
        else if (/description/i.test(message)) out.description = out.description || message
        else if (/rules/i.test(message)) out.flagText = out.flagText || message
      }
      return out
    },
    nameMessage () {
      if (this.nameStatus === 'checking') return this.$t('createCommunity.checkingAvailability')
      if (this.nameStatus === 'available') return this.$t('createCommunity.nameAvailable')
      if (this.nameStatus === 'taken') return this.$t('createCommunity.nameTaken')
      if (this.nameStatus === 'invalid') return this.$t('createCommunity.nameInvalid')
      return this.$t('createCommunity.nameIdle')
    },
    createLabel () {
      return this.$t('createCommunity.createName', {
        name: this.communityName || this.$t('createCommunity.fallbackCommunityName')
      })
    },
    canCreate () {
      if (this.creating || !this.loggedInUser || !this.keys || !this.confirmedSaved) return false
      if (this.nameStatus !== 'available' || !this.validation.valid) return false
      return this.funding === 'token' ? this.canUseToken : this.canUseHive
    },
    successChecklist () {
      return communityCreationChecklist({ community: this.communityName, creator: this.loggedInUser })
    }
  },
  watch: {
    loggedInUser () {
      if (this.loggedInUser) this.loadAccount()
    },
    typeId () {
      this.regenerateName()
    },
    canUseHive (value) {
      if (!value && this.canUseToken) this.funding = 'token'
      if (value && !this.canUseToken) this.funding = 'hive'
    }
  },
  methods: {
    openLogin () {
      window.dispatchEvent(new CustomEvent('banksia:open-login'))
    },
    warnBeforeUnload (event) {
      if (!this.keys || this.success) return
      event.preventDefault()
      event.returnValue = ''
    },
    loadAccount () {
      if (!this.loggedInUser) return
      this.$hiveStore.getAccount(this.loggedInUser, { force: true }).catch(() => {})
      this.getChainProperties()
    },
    async getChainProperties () {
      try {
        this.chainProperties = await this.$hive.api.callAsync('condenser_api.get_chain_properties', [])
      } catch (error) {
        console.error('Failed to load chain properties', error?.cause?.data || error)
      }
    },
    formatCreationFee (fee) {
      if (typeof fee === 'string' && /^\d+(\.\d+)?\s+HIVE$/.test(fee.trim())) return fee.trim()
      if (fee && typeof fee === 'object' && fee.amount !== undefined) {
        const precision = Number.isInteger(fee.precision) ? fee.precision : 3
        return (Number(fee.amount) / Math.pow(10, precision)).toFixed(precision) + ' HIVE'
      }
      return '3.000 HIVE'
    },
    selectType (value) {
      if (this.creating) return
      this.typeId = value
    },
    regenerateName () {
      if (this.creating) return
      this.communityName = generateCommunityName(this.typeId)
      this.nameStatus = 'idle'
      this.keys = null
      this.generatedAuthorities = null
      this.confirmedSaved = false
      this.checkName()
    },
    async checkName () {
      if (this.creating || this.checking) return
      const name = String(this.communityName || '').trim().toLowerCase()
      if (!this.validation.community || this.validation.errors.some(item => /Community name/.test(item))) {
        this.nameStatus = 'invalid'
        return
      }
      this.checking = true
      this.nameStatus = 'checking'
      try {
        const accounts = await this.$hive.api.getAccountsAsync([name])
        this.nameStatus = Array.isArray(accounts) && accounts.length === 0 ? 'available' : 'taken'
      } catch (error) {
        console.error('Failed to check community name', error?.cause?.data || error)
        this.nameStatus = 'idle'
      } finally {
        this.checking = false
      }
    },
    async generateCommunityKeys () {
      if (!this.communityName || this.nameStatus !== 'available') {
        this.$q.notify({ message: this.$t('createCommunity.checkNameFirst'), color: 'orange', position: 'top' })
        return
      }
      const password = await createPassword()
      const generated = await generateKeys(this.communityName, password)
      this.generatedAuthorities = generated
      this.keys = {
        username: this.communityName,
        password,
        ...generated.privateKeys
      }
      this.confirmedSaved = false
    },
    downloadKeys () {
      if (!this.keys) return
      const status = exportFile(this.communityName + '-HiveKeys.txt', JSON.stringify(this.keys, null, 2))
      if (status === true) this.$q.notify({ message: this.$t('createCommunity.recoveryDownloaded'), color: 'primary', position: 'top' })
    },
    copyKeys () {
      if (!this.keys) return
      copyToClipboard(JSON.stringify(this.keys, null, 2))
      this.$q.notify({ message: this.$t('createCommunity.keysCopied'), color: 'primary', position: 'top' })
    },
    setProgress (id, label, status, detail = '') {
      const existing = this.progress.find(item => item.id === id)
      if (existing) Object.assign(existing, { label, status, detail })
      else this.progress.push({ id, label, status, detail })
    },
    async createCommunity () {
      if (!this.canCreate || !this.generatedAuthorities) return
      this.error = ''
      this.awaitingBootstrap = false
      this.creating = true
      this.progress = []
      const user = this.loggedInUser
      const name = this.communityName
      try {
        const authorities = this.generatedAuthorities
        const metadata = buildAccountCreationMetadata({ sponsor: user, via: 'community-create' })
        const base = {
          creator: user,
          new_account_name: name,
          owner: authorities.owner,
          active: authorities.active,
          posting: authorities.posting,
          memo_key: authorities.memo_key,
          json_metadata: metadata,
          extensions: []
        }
        const operation = this.funding === 'token'
          ? ['create_claimed_account', base]
          : ['account_create', { ...base, fee: this.creationFee }]
        this.$hiveStore.addToQueue([user, 'active', operation])
        this.setProgress('account', this.$t('createCommunity.progressAccountQueued'), 'active', this.$t('createCommunity.progressApproveInWallet'))

        const delegation = buildDelegationOperations({
          sponsor: user,
          account: name,
          rcAmount: COMMUNITY_RC_DELEGATION
        })
        for (const item of delegation) this.$hiveStore.addToQueue([user, 'posting', item])
        this.setProgress('rc', this.$t('createCommunity.progressRcQueued'), 'active', this.rcDelegationLabel + ' RC')

        this.pollAttempts = 0
        this.watchForAccount()
      } catch (error) {
        this.error = error?.message || this.$t('createCommunity.queueFailed')
        this.creating = false
        this.setProgress('account', this.$t('createCommunity.progressAccountFailed'), 'error', this.error)
      }
    },
    watchForAccount () {
      this.stopPolling()
      const name = this.communityName
      const tick = async () => {
        if (this.success || this.communityName !== name) return this.stopPolling()
        this.pollAttempts += 1
        try {
          const accounts = await this.$hive.api.getAccountsAsync([name])
          if (Array.isArray(accounts) && accounts.length) {
            this.stopPolling()
            this.setProgress('account', this.$t('createCommunity.progressAccountCreated'), 'done', name)
            this.setProgress('rc', this.$t('createCommunity.progressRcDelegated'), 'done', this.rcDelegationLabel + ' RC')
            // The queue sends the account creation and the RC delegation as
            // separate actions. Give the delegation a moment to land before
            // signing the first community operation.
            await new Promise(resolve => setTimeout(resolve, 4000))
            await this.bootstrapCommunity()
            return
          }
        } catch {
          // Keep polling; the queue may still be waiting for wallet approval.
        }
        if (this.pollAttempts >= 60) {
          this.stopPolling()
          this.creating = false
          this.error = this.$t('createCommunity.notIndexedError')
          this.awaitingBootstrap = true
          this.setProgress('account', this.$t('createCommunity.progressWaitingAccount'), 'error', this.$t('createCommunity.progressApproveQueuedActions'))
        }
      }
      this.pollTimer = pollWhileVisible(tick, 5000, { immediate: true })
      this.pollTimer.start()
    },
    stopPolling () {
      if (this.pollTimer) {
        this.pollTimer.stop()
        this.pollTimer = null
      }
    },
    async bootstrapCommunity () {
      if (this.bootstrapping) return
      this.bootstrapping = true
      this.awaitingBootstrap = false
      this.error = ''
      try {
        const name = this.communityName
        const creator = this.loggedInUser
        // Hivemind can lag behind the account create. Wait for get_community
        // before signing settings so the owner role exists.
        const record = await this.waitForCommunity(name)
        if (!record) throw new Error(this.$t('createCommunity.accountNotIndexed'))
        this.setProgress('index', this.$t('createCommunity.progressCommunityIndexed'), 'done', name)
        const { props } = validateCommunityCreationDraft(this.draft)
        const operations = buildCommunityBootstrapOperations({ community: name, creator, props })
        const gate = await guardDirectSigning(this, {
          account: name,
          keyType: 'posting',
          operations
        })
        if (!gate.ok) {
          this.error = gate.error || this.$t('createCommunity.guardBlocked')
          this.awaitingBootstrap = true
          this.creating = false
          this.setProgress('props', this.$t('createCommunity.progressSetupBlocked'), 'error', this.error)
          return
        }
        await broadcastOperations(operations, this.keys.posting)
        invalidateCommunityCache(name)
        this.setProgress('props', this.$t('createCommunity.progressSettingsPublished'), 'done', this.$t('createCommunity.signedBy', { name }))
        const verified = await this.waitForAdmin(name, creator)
        if (!verified) {
          throw new Error(this.$t('createCommunity.adminNotIndexed'))
        }
        this.setProgress('admin', this.$t('createCommunity.progressCreatorIsAdmin'), 'done', '@' + creator)
        this.$hiveStore.addToQueue([creator, 'posting', buildCommunityCreatorSubscribe(name, creator)])
        this.setProgress('subscribe', this.$t('createCommunity.progressSubscribeQueued'), 'done', '@' + creator)
        this.$hiveStore.getCommunityInfo(name, { force: true }).catch(() => {})
        this.success = true
        this.creating = false
        this.keys = null
        this.generatedAuthorities = null
      } catch (error) {
        this.error = error?.message || this.$t('createCommunity.setupFailedFallback')
        this.awaitingBootstrap = true
        this.creating = false
        this.setProgress('props', this.$t('createCommunity.progressSetupFailed'), 'error', this.error)
      } finally {
        this.bootstrapping = false
      }
    },
    async waitForCommunity (name, attempts = 30, delayMs = 4000) {
      for (let attempt = 0; attempt < attempts; attempt += 1) {
        try {
          const record = await fetchCommunity(name, this.loggedInUser, { force: true })
          if (record?.name) return record
        } catch {
          // Not indexed yet.
        }
        if (attempt < attempts - 1) await new Promise(resolve => setTimeout(resolve, delayMs))
      }
      return null
    },
    async waitForAdmin (name, creator, attempts = 12, delayMs = 3000) {
      const account = String(creator || '').toLowerCase()
      for (let attempt = 0; attempt < attempts; attempt += 1) {
        try {
          const record = await fetchCommunity(name, creator, { force: true })
          const role = String(record?.context?.role || '').toLowerCase()
          const inTeam = Array.isArray(record?.team) &&
            record.team.some(member => Array.isArray(member) && member[0] === account)
          if (role === 'admin' || role === 'owner' || inTeam) return true
        } catch {
          // The indexer may still be applying the transaction.
        }
        if (attempt < attempts - 1) await new Promise(resolve => setTimeout(resolve, delayMs))
      }
      return false
    }
  },
  beforeRouteLeave (to, from, next) {
    if (!this.keys || this.success) {
      next()
      return
    }
    this.$q.dialog({
      title: this.$t('createCommunity.leaveTitle'),
      message: this.$t('createCommunity.leaveMessage'),
      ok: this.$t('createCommunity.leaveConfirm'),
      cancel: true,
      persistent: true
    }).onOk(() => next()).onCancel(() => next(false))
  },
  mounted () {
    setPageMeta({
      title: this.$t('createCommunity.pageTitle'),
      description: this.$t('createCommunity.pageDescription'),
      url: '/communities/create'
    })
    if (this.$hiveStore.globalProps?.empty) this.$hiveStore.getGlobalProps()
    this.loadAccount()
    this.regenerateName()
    window.addEventListener('beforeunload', this.warnBeforeUnload)
  },
  beforeUnmount () {
    window.removeEventListener('beforeunload', this.warnBeforeUnload)
    this.stopPolling()
    this.keys = null
    this.generatedAuthorities = null
  }
}
</script>

<style scoped>
.create-community-page {
  padding-bottom: var(--space-6);
}

.create-community-shell {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  width: 100%;
  max-width: 960px;
  margin: 0 auto;
  padding: var(--space-4);
}

.create-community-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.create-community-head .page-intro {
  margin-left: 0;
}

.create-community-card,
.create-community-signin,
.create-community-success {
  min-width: 0;
}

.create-community-title {
  margin: 0.15rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-md);
  font-weight: 600;
}

.create-community-types {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-2);
}

.create-community-type {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.3rem;
  padding: 0.8rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: transparent;
  color: var(--c-text-muted);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.create-community-type strong {
  color: var(--c-text);
  font-size: var(--fs-sm);
}

.create-community-type span {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.4;
}

.create-community-type:hover,
.create-community-type--active {
  border-color: color-mix(in srgb, var(--c-link) 50%, transparent);
  background: color-mix(in srgb, var(--c-link) 8%, transparent);
}

.create-community-fields {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.create-community-name-row {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.create-community-name-row .q-field {
  flex: 1 1 260px;
}

.create-community-name-status {
  margin: 0;
  font-size: var(--fs-xs);
}

.create-community-name-status.is-available {
  color: var(--c-positive);
}

.create-community-name-status.is-taken,
.create-community-name-status.is-invalid {
  color: var(--c-negative);
}

.create-community-cost {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.4rem;
}

.create-community-cost > div {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  padding: 0.5rem 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.create-community-cost span {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.create-community-cost strong {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-variant-numeric: tabular-nums;
}

.create-community-hint,
.create-community-warning {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.create-community-warning-banner {
  border: 1px solid color-mix(in srgb, var(--c-warning) 35%, transparent);
  background: color-mix(in srgb, var(--c-warning) 8%, transparent);
}

.create-community-keys {
  max-height: 320px;
  overflow: auto;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
}

.create-community-actions {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.create-community-submit {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.create-community-progress {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  margin: 0.6rem 0 0;
  padding: 0;
  list-style: none;
}

.create-community-progress li {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.create-community-progress li span {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.create-community-progress small {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.create-community-progress li.is-error,
.create-community-error {
  color: var(--c-negative);
}

.create-community-signin,
.create-community-success {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-6) var(--space-4);
  text-align: center;
}

.create-community-signin h2,
.create-community-success h2 {
  margin: 0;
  font-size: var(--fs-md);
}

.create-community-signin p,
.create-community-success p {
  max-width: 60ch;
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

@media (max-width: 700px) {
  .create-community-types,
  .create-community-cost {
    grid-template-columns: minmax(0, 1fr);
  }

  .create-community-shell {
    padding: var(--space-3) var(--space-2) var(--space-5);
  }
}
</style>
