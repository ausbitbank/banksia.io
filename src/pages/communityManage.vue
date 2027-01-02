<template>
  <q-page class="community-manage-page">
    <div class="community-manage-shell">
      <header class="community-manage-head">
        <div class="community-manage-head__identity">
          <q-avatar size="52px" class="community-manage-avatar">
            <q-img :src="communityAvatar" :alt="communityTitle + ' avatar'" />
          </q-avatar>
          <div>
            <div class="home-eyebrow">Community tools</div>
            <h1 class="page-title">{{ communityTitle }}</h1>
            <div class="community-manage-meta">
              <span>{{ communityName }}</span>
              <q-badge v-if="roleLabel" color="primary" text-color="black">{{ roleLabel }}</q-badge>
              <span v-if="info">{{ typeLabel }}</span>
            </div>
          </div>
        </div>
        <div class="community-manage-head__actions">
          <q-btn flat no-caps icon="arrow_back" label="Community" :to="'/c/' + communityName" />
          <q-btn flat no-caps icon="refresh" label="Refresh" :loading="loading" @click="load(true)" />
        </div>
      </header>

      <q-card v-if="!loggedInUser" flat bordered class="community-manage-state">
        <q-icon name="login" size="2rem" aria-hidden="true" />
        <h2>Sign in to manage this community</h2>
        <p>Community settings, roles and moderation are signed by your Hive posting key.</p>
        <q-btn color="primary" no-caps icon="login" label="Sign in" @click="openLogin" />
      </q-card>

      <div v-else-if="loading && !info" class="community-manage-state" role="status">
        <q-spinner-dots size="32px" color="primary" />
        <p>Loading community tools…</p>
      </div>

      <q-card v-else-if="!canAccess" flat bordered class="community-manage-state">
        <q-icon name="lock" size="2rem" aria-hidden="true" />
        <h2>Moderator access required</h2>
        <p>
          You are {{ roleLabel || 'not on the team' }} in {{ communityTitle }}.
          Only owners, admins and moderators can open these tools.
        </p>
        <q-btn outline no-caps color="primary" icon="forum" label="Back to community" :to="'/c/' + communityName" />
      </q-card>

      <template v-else>
        <q-card flat bordered class="community-manage-tabs-card">
          <q-tabs v-model="tab" dense no-caps align="left" class="community-manage-tabs" active-color="primary" indicator-color="primary">
            <q-tab name="overview" icon="dashboard" label="Overview" />
            <q-tab name="settings" icon="tune" label="Settings" />
            <q-tab name="team" icon="groups" label="Team" />
            <q-tab name="moderation" icon="shield" label="Moderation" />
          </q-tabs>
        </q-card>

        <q-tab-panels v-model="tab" animated class="community-manage-panels">
          <q-tab-panel name="overview">
            <div class="community-manage-grid">
              <q-card flat bordered class="community-manage-stat">
                <span>Subscribers</span><strong>{{ formatNumber(info.subscribers) }}</strong>
              </q-card>
              <q-card flat bordered class="community-manage-stat">
                <span>Posts awaiting payout</span><strong>{{ formatNumber(info.num_pending) }}</strong>
              </q-card>
              <q-card flat bordered class="community-manage-stat">
                <span>Pending payouts</span><strong>{{ formatHbd(info.sum_pending) }}</strong>
              </q-card>
              <q-card flat bordered class="community-manage-stat">
                <span>Your role</span><strong>{{ roleLabel }}</strong>
              </q-card>
            </div>

            <q-card flat bordered class="community-manage-card">
              <q-card-section>
                <div class="home-eyebrow">Quick actions</div>
                <h2 class="community-manage-title">Run the community</h2>
                <div class="community-manage-actions">
                  <q-btn outline no-caps color="primary" icon="tune" label="Edit settings" @click="tab = 'settings'" />
                  <q-btn outline no-caps color="primary" icon="groups" label="Manage roles" @click="tab = 'team'" />
                  <q-btn outline no-caps color="primary" icon="shield" label="Moderation" @click="tab = 'moderation'" />
                  <q-btn outline no-caps color="primary" icon="edit_note" label="New post" :to="{ path: '/compose', query: { community: communityName } }" />
                </div>
              </q-card-section>
            </q-card>

            <q-card flat bordered class="community-manage-card">
              <q-card-section>
                <div class="home-eyebrow">About</div>
                <p class="community-manage-copy">{{ info.about || 'No short description published.' }}</p>
                <div class="community-manage-kv">
                  <span>Type</span><strong>{{ typeLabel }}</strong>
                  <span>Language</span><strong>{{ (info.lang || 'en').toUpperCase() }}</strong>
                  <span>Created</span><strong>{{ info.created_at || '—' }}</strong>
                  <span>NSFW</span><strong>{{ info.is_nsfw ? 'Yes' : 'No' }}</strong>
                </div>
              </q-card-section>
            </q-card>
          </q-tab-panel>

          <q-tab-panel name="settings">
            <q-card flat bordered class="community-manage-card">
              <q-card-section>
                <div class="home-eyebrow">Settings</div>
                <h2 class="community-manage-title">Community properties</h2>
                <p class="community-manage-copy">
                  These fields are stored by Hivemind. Changing the type changes posting and commenting rules for new content.
                </p>
                <q-banner v-if="!canEditSettings" dense rounded class="community-manage-banner">
                  Only admins and the community owner can save settings. You can review them here.
                </q-banner>
              </q-card-section>
              <q-card-section class="community-manage-fields">
                <q-input v-model="form.title" outlined dense label="Title" maxlength="20" counter :error="Boolean(formErrors.title)" :error-message="formErrors.title" />
                <q-input v-model="form.about" outlined dense label="Short description" maxlength="120" counter :error="Boolean(formErrors.about)" :error-message="formErrors.about" />
                <q-select v-model="form.lang" outlined dense label="Language" :options="languageOptions" emit-value map-options />
                <q-select v-model="form.typeId" outlined dense label="Type" :options="typeOptions" emit-value map-options />
                <q-input v-model="form.description" outlined dense type="textarea" autogrow label="Description (Markdown)" maxlength="1000" counter :error="Boolean(formErrors.description)" :error-message="formErrors.description" />
                <q-input v-model="form.flagText" outlined dense type="textarea" autogrow label="Rules / flag text" maxlength="1000" counter :error="Boolean(formErrors.flagText)" :error-message="formErrors.flagText" />
                <q-toggle v-model="form.nsfw" label="Mark this community NSFW" />
                <div class="community-manage-asset-row">
                  <q-input v-model="form.avatarUrl" outlined dense label="Avatar URL" hint="settings.avatar_url" />
                  <image-upload-button
                    :username="loggedInUser"
                    :login-type="loginType"
                    :max-files="1"
                    label="Upload avatar"
                    aria-label="Upload community avatar"
                    success-caption="Avatar URL added to the settings form."
                    @insert="onAvatarUpload"
                  />
                </div>
                <div class="community-manage-asset-row">
                  <q-input v-model="form.coverUrl" outlined dense label="Cover URL" hint="settings.cover_url" />
                  <image-upload-button
                    :username="loggedInUser"
                    :login-type="loginType"
                    :max-files="1"
                    label="Upload cover"
                    aria-label="Upload community cover"
                    success-caption="Cover URL added to the settings form."
                    @insert="onCoverUpload"
                  />
                </div>
                <div class="community-manage-inline-form">
                  <q-input v-model="form.bgColor" outlined dense label="Background colour" hint="#RRGGBB" maxlength="7" />
                  <q-input v-model="form.bgColor2" outlined dense label="Gradient colour" hint="#RRGGBB (optional)" maxlength="7" />
                  <q-select v-model="form.defaultView" outlined dense label="Default view" :options="viewOptions" emit-value map-options />
                </div>
              </q-card-section>
              <q-card-actions align="right" class="community-manage-actions">
                <q-btn flat no-caps label="Reload" :disable="saving" @click="load(true)" />
                <q-btn color="primary" no-caps icon="save" label="Queue settings update" :loading="saving" :disable="!canEditSettings" @click="saveSettings" />
              </q-card-actions>
            </q-card>
          </q-tab-panel>

          <q-tab-panel name="team">
            <q-card flat bordered class="community-manage-card">
              <q-card-section>
                <div class="home-eyebrow">Team</div>
                <h2 class="community-manage-title">Roles and titles</h2>
                <p class="community-manage-copy">
                  You can only assign roles below your own. Muting a user auto-mutes their future posts; set them back to Guest to lift it.
                </p>
              </q-card-section>
              <q-card-section class="community-manage-inline-form">
                <q-input v-model="newRole.account" outlined dense label="Account" prefix="@" :disable="roleBusy" />
                <q-select v-model="newRole.role" outlined dense label="Role" :options="assignableRoleOptions" emit-value map-options :disable="roleBusy" />
                <q-btn color="primary" no-caps icon="person_add" label="Set role" :loading="roleBusy" :disable="!newRole.account.trim()" @click="queueNewRole" />
              </q-card-section>
              <q-card-section class="community-manage-bulk">
                <div class="home-eyebrow">Bulk</div>
                <p class="community-manage-copy">Set the same role for up to 25 accounts. Each account is a separate wallet approval.</p>
                <q-input
                  v-model="bulk.accounts"
                  outlined
                  dense
                  type="textarea"
                  autogrow
                  label="Accounts (one per line or comma separated)"
                  :disable="bulkBusy"
                />
                <div class="community-manage-inline-form">
                  <q-select v-model="bulk.role" outlined dense label="Role" :options="assignableRoleOptions" emit-value map-options :disable="bulkBusy" />
                  <q-btn color="primary" no-caps icon="group_add" label="Queue bulk roles" :loading="bulkBusy" :disable="!bulk.accounts.trim()" @click="queueBulkRoles" />
                </div>
              </q-card-section>
              <q-card-section class="community-manage-bulk">
                <div class="home-eyebrow">Owner-only</div>
                <p class="community-manage-copy">
                  Appointing an admin requires the community account's own posting key. It is checked against
                  @{{ communityName }} and used once; Banksia does not store it. Only paste it on a device you trust.
                </p>
                <div class="community-manage-inline-form">
                  <q-input v-model="ownerAction.account" outlined dense label="New admin account" prefix="@" :disable="ownerAction.busy" />
                  <q-input
                    v-model="ownerAction.key"
                    outlined
                    dense
                    type="password"
                    label="Community posting key"
                    autocomplete="off"
                    :disable="ownerAction.busy"
                  />
                  <q-btn
                    color="primary"
                    no-caps
                    icon="shield"
                    label="Appoint admin"
                    :loading="ownerAction.busy"
                    :disable="!ownerAction.account.trim() || !ownerAction.key.trim()"
                    @click="appointAdmin"
                  />
                </div>
              </q-card-section>
              <q-card-section>
                <div class="community-manage-toolbar">
                  <q-input v-model="roleQuery" outlined dense clearable label="Filter roles" class="community-manage-filter">
                    <template #prepend><q-icon name="search" size="18px" aria-hidden="true" /></template>
                  </q-input>
                  <q-btn flat dense no-caps icon="refresh" label="Reload" :loading="rolesLoading" @click="loadRoles(true)" />
                </div>
                <q-list separator class="community-manage-list">
                  <q-item v-for="row in filteredRoles" :key="row.account">
                    <q-item-section avatar>
                      <q-avatar size="32px"><q-img :src="avatarUrl(row.account)" :alt="'Avatar of @' + row.account" /></q-avatar>
                    </q-item-section>
                    <q-item-section>
                      <q-item-label>@{{ row.account }}</q-item-label>
                      <q-item-label caption>{{ row.title || 'No title' }} · {{ roleText(row.role) }}</q-item-label>
                    </q-item-section>
                    <q-item-section side class="community-manage-row-actions">
                      <q-btn v-if="canChangeRole(row)" flat dense no-caps label="Change" @click="openRoleDialog(row)" />
                      <q-btn v-if="canChangeRole(row)" flat dense no-caps label="Title" @click="openTitleDialog(row)" />
                      <q-btn v-if="row.role === 'muted' && canChangeRole(row)" flat dense no-caps color="positive" label="Restore" @click="queueRole(row.account, 'guest')" />
                    </q-item-section>
                  </q-item>
                  <q-item v-if="!filteredRoles.length">
                    <q-item-section><q-item-label caption>No matching roles.</q-item-label></q-item-section>
                  </q-item>
                </q-list>
              </q-card-section>
            </q-card>
          </q-tab-panel>

          <q-tab-panel name="moderation">
            <q-card flat bordered class="community-manage-card">
              <q-card-section>
                <div class="home-eyebrow">Analytics</div>
                <h2 class="community-manage-title">Moderation activity</h2>
                <p class="community-manage-copy">
                  Based on the last {{ analytics.activity.windowDays }} days of Hivemind notifications
                  and the current muted-feed sample. It is not a complete historical audit.
                </p>
              </q-card-section>
              <q-card-section>
                <div class="community-manage-grid community-manage-grid--analytics">
                  <div class="community-manage-stat"><span>Flags</span><strong>{{ metric('flag_post') }}</strong></div>
                  <div class="community-manage-stat"><span>Mutes</span><strong>{{ metric('mute_post') }}</strong></div>
                  <div class="community-manage-stat"><span>Unmutes</span><strong>{{ metric('unmute_post') }}</strong></div>
                  <div class="community-manage-stat"><span>Pins</span><strong>{{ metric('pin_post') + metric('unpin_post') }}</strong></div>
                  <div class="community-manage-stat"><span>Role / settings</span><strong>{{ metric('set_role') + metric('set_title') + metric('set_props') }}</strong></div>
                  <div class="community-manage-stat"><span>Errors</span><strong>{{ metric('error') }}</strong></div>
                  <div class="community-manage-stat"><span>Active days</span><strong>{{ analytics.activity.daysActive }}</strong></div>
                  <div class="community-manage-stat"><span>Events (7d / 30d)</span><strong>{{ analytics.activity.recent7 }} / {{ analytics.activity.recent30 }}</strong></div>
                </div>
                <div class="community-manage-analytics-columns">
                  <div>
                    <h3 class="community-manage-subtitle">Active moderators</h3>
                    <ul class="community-manage-analytics-list">
                      <li v-for="row in analytics.activity.actors.slice(0, 6)" :key="row.account">
                        <span>@{{ row.account }}</span><strong>{{ row.count }}</strong>
                      </li>
                      <li v-if="!analytics.activity.actors.length">No moderation events in this window.</li>
                    </ul>
                  </div>
                  <div>
                    <h3 class="community-manage-subtitle">Muted authors (sample)</h3>
                    <ul class="community-manage-analytics-list">
                      <li v-for="row in analytics.muted.authors.slice(0, 6)" :key="row.author">
                        <span>@{{ row.author }} <small>{{ row.reasons.join(' · ') }}</small></span><strong>{{ row.count }}</strong>
                      </li>
                      <li v-if="!analytics.muted.authors.length">No muted-post authors in this sample.</li>
                    </ul>
                  </div>
                  <div>
                    <h3 class="community-manage-subtitle">Muted reasons (sample)</h3>
                    <ul class="community-manage-analytics-list">
                      <li v-for="row in analytics.muted.reasons" :key="row.code">
                        <span>{{ row.label }}</span><strong>{{ row.count }}</strong>
                      </li>
                      <li v-if="!analytics.muted.reasons.length">The current sample exposes no reasons.</li>
                    </ul>
                  </div>
                </div>
              </q-card-section>
            </q-card>

            <div class="community-manage-grid community-manage-grid--two">
              <q-card flat bordered class="community-manage-card">
                <q-card-section>
                  <div class="home-eyebrow">Reported posts</div>
                  <h2 class="community-manage-title">Flags from the last 90 days</h2>
                  <p class="community-manage-copy">Hivemind notifications are the only flag queue available. Older or non-team flags may not appear.</p>
                </q-card-section>
                <q-card-section>
                  <q-list separator class="community-manage-list">
                    <q-item v-for="flag in flags" :key="flag.id">
                      <q-item-section>
                        <q-item-label>{{ plain(flag.msg) }}</q-item-label>
                        <q-item-label caption>{{ flag.date }}</q-item-label>
                      </q-item-section>
                      <q-item-section side>
                        <q-btn v-if="postFromNotification(flag)" flat dense no-caps label="Mute" @click="openNoteDialog(postFromNotification(flag), 'mute')" />
                        <q-btn flat dense no-caps label="Open" :to="notificationPath(flag.url)" />
                      </q-item-section>
                    </q-item>
                    <q-item v-if="!flags.length">
                      <q-item-section><q-item-label caption>No recent flag notifications.</q-item-label></q-item-section>
                    </q-item>
                  </q-list>
                </q-card-section>
              </q-card>

              <q-card flat bordered class="community-manage-card">
                <q-card-section>
                  <div class="home-eyebrow">Muted feed</div>
                  <h2 class="community-manage-title">Muted posts</h2>
                  <p class="community-manage-copy">This is the current bridge sample, not a complete moderation history.</p>
                </q-card-section>
                <q-card-section>
                  <q-list separator class="community-manage-list">
                    <q-item v-for="post in mutedPosts" :key="post.author + '/' + post.permlink">
                      <q-item-section>
                        <q-item-label>{{ post.title || post.permlink }}</q-item-label>
                        <q-item-label caption>@{{ post.author }} · {{ post.created }}</q-item-label>
                      </q-item-section>
                      <q-item-section side>
                        <q-btn flat dense no-caps color="positive" label="Unmute" @click="openNoteDialog(post, 'unmute')" />
                        <q-btn flat dense no-caps label="Open" :to="'/@' + post.author + '/' + post.permlink" />
                      </q-item-section>
                    </q-item>
                    <q-item v-if="!mutedPosts.length">
                      <q-item-section><q-item-label caption>No muted posts in the current sample.</q-item-label></q-item-section>
                    </q-item>
                  </q-list>
                </q-card-section>
              </q-card>
            </div>

            <q-card flat bordered class="community-manage-card">
              <q-card-section>
                <div class="home-eyebrow">Pinned</div>
                <h2 class="community-manage-title">Pinned posts</h2>
                <p class="community-manage-copy">Pinned posts come from the current created-feed sample.</p>
              </q-card-section>
              <q-card-section>
                <q-list separator class="community-manage-list">
                  <q-item v-for="post in pinnedPosts" :key="'pin-' + post.author + '/' + post.permlink">
                    <q-item-section>
                      <q-item-label>{{ post.title || post.permlink }}</q-item-label>
                      <q-item-label caption>@{{ post.author }} · {{ post.created }}</q-item-label>
                    </q-item-section>
                    <q-item-section side>
                      <q-btn flat dense no-caps label="Unpin" @click="queueUnpin(post)" />
                      <q-btn flat dense no-caps label="Open" :to="'/@' + post.author + '/' + post.permlink" />
                    </q-item-section>
                  </q-item>
                  <q-item v-if="!pinnedPosts.length">
                    <q-item-section><q-item-label caption>No pinned posts in this sample.</q-item-label></q-item-section>
                  </q-item>
                </q-list>
              </q-card-section>
            </q-card>

            <q-card flat bordered class="community-manage-card">
              <q-card-section>
                <div class="home-eyebrow">Direct action</div>
                <h2 class="community-manage-title">Mute, pin or unpin a post</h2>
                <p class="community-manage-copy">Use the post's author and permlink. Mute and unmute require a note of 1–120 characters.</p>
              </q-card-section>
              <q-card-section class="community-manage-fields">
                <div class="community-manage-inline-form">
                  <q-input v-model="manual.author" outlined dense label="Author" prefix="@" />
                  <q-input v-model="manual.permlink" outlined dense label="Permlink" />
                  <q-btn outline no-caps color="primary" label="Mute" @click="openNoteDialog(manual, 'mute')" />
                  <q-btn outline no-caps color="positive" label="Unmute" @click="openNoteDialog(manual, 'unmute')" />
                  <q-btn outline no-caps color="primary" label="Pin" :disable="!manual.author || !manual.permlink" @click="queuePin(manual)" />
                  <q-btn outline no-caps label="Unpin" :disable="!manual.author || !manual.permlink" @click="queueUnpin(manual)" />
                </div>
              </q-card-section>
            </q-card>
          </q-tab-panel>
        </q-tab-panels>
      </template>
    </div>

    <q-dialog v-model="noteDialog.open">
      <q-card class="community-manage-dialog">
        <q-card-section>
          <div class="home-eyebrow">{{ noteDialog.mode === 'unmute' ? 'Unmute' : 'Mute' }}</div>
          <h2 class="community-manage-title">{{ noteDialog.mode === 'unmute' ? 'Restore this post?' : 'Mute this post?' }}</h2>
          <p class="community-manage-copy">@{{ noteDialog.author }}/{{ noteDialog.permlink }}</p>
          <q-input v-model="noteDialog.note" outlined dense type="textarea" autogrow maxlength="120" counter label="Moderation note" />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" v-close-popup />
          <q-btn color="primary" no-caps :label="noteDialog.mode === 'unmute' ? 'Unmute' : 'Mute'" :disable="!noteDialog.note.trim()" @click="submitNote" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="roleDialog.open">
      <q-card class="community-manage-dialog">
        <q-card-section>
          <div class="home-eyebrow">Set role</div>
          <h2 class="community-manage-title">@{{ roleDialog.account }}</h2>
          <q-select v-model="roleDialog.role" outlined dense label="Role" :options="assignableRoleOptions" emit-value map-options />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" v-close-popup />
          <q-btn color="primary" no-caps label="Queue role change" @click="submitRoleDialog" />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-page>
</template>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { hiveAvatarUrl } from 'src/utils/avatar'
import ImageUploadButton from 'src/components/ImageUploadButton.vue'
import {
  fetchAccount,
  fetchCommunityRoles,
  fetchRankedPosts,
  invalidateCommunityCache
} from 'src/services/chain/chainData'
import { broadcastOperations, isValidWif, toPublicKey } from 'src/services/hive/hiveTx'
import { guardDirectSigning } from 'src/services/security/signingGate'
import { communityAvatarUrl } from 'src/services/community/communityAssets'
import { communityTypeLabel, COMMUNITY_TYPES } from 'src/services/community/communityIdentity'
import {
  canAdminCommunity,
  canAssignCommunityRole,
  canModerateCommunity,
  communityRoleLabel
} from 'src/services/community/communityRoles'
import {
  COMMUNITY_LANGUAGES,
  muteCommunityPostOperation,
  pinCommunityPostOperation,
  setCommunityRoleOperation,
  setCommunityUserTitleOperation,
  unmuteCommunityPostOperation,
  unpinCommunityPostOperation,
  updateCommunityPropsOperation,
  validateCommunityProps
} from 'src/services/community/communityOps'
import {
  mergeCommunitySettings,
  parseCommunitySettings
} from 'src/services/community/communitySettings'
import {
  notificationPath as safeNotificationPath,
  notifyAccountNotifications,
  plainNotificationMessage
} from 'src/services/notifications'
import { moderationAnalyticsReport } from 'src/services/community/communityModerationAnalytics'
import { formatNumber } from 'src/i18n'

const ROLE_ORDER = ['owner', 'admin', 'mod', 'member', 'muted']

export default {
  name: 'CommunityManagePage',
  components: { ImageUploadButton },
  data () {
    return {
      communityName: String(this.$route.params.name || '').trim().toLowerCase(),
      tab: 'overview',
      loading: false,
      info: null,
      roles: [],
      rolesLoading: false,
      roleQuery: '',
      roleBusy: false,
      newRole: { account: '', role: 'member' },
      bulk: { accounts: '', role: 'member' },
      bulkBusy: false,
      ownerAction: { account: '', key: '', busy: false },
      roleDialog: { open: false, account: '', role: 'member' },
      form: {
        title: '',
        about: '',
        lang: 'en',
        typeId: 1,
        description: '',
        flagText: '',
        nsfw: false,
        avatarUrl: '',
        coverUrl: '',
        bgColor: '',
        bgColor2: '',
        defaultView: 'list'
      },
      settingsOriginal: {},
      formErrors: {},
      saving: false,
      mutedPosts: [],
      pinnedPosts: [],
      moderationNotifications: [],
      flags: [],
      manual: { author: '', permlink: '' },
      noteDialog: { open: false, mode: 'mute', author: '', permlink: '', note: '' }
    }
  },
  computed: {
    loggedInUser () {
      return this.$hiveStore.user.username || ''
    },
    loginType () {
      return this.$hiveStore.user.loginType || ''
    },
    role () {
      return String(this.info?.context?.role || '').toLowerCase()
    },
    roleLabel () {
      return communityRoleLabel(this.role)
    },
    canAccess () {
      return canModerateCommunity(this.role)
    },
    canEditSettings () {
      return canAdminCommunity(this.role)
    },
    communityTitle () {
      return this.info?.title || this.communityName
    },
    typeLabel () {
      return communityTypeLabel(this.info?.type_id)
    },
    communityAvatar () {
      return communityAvatarUrl(this.communityName, this.info?.settings)
    },
    languageOptions () {
      return COMMUNITY_LANGUAGES.map(code => ({ label: code.toUpperCase(), value: code }))
    },
    typeOptions () {
      return COMMUNITY_TYPES.map(type => ({ label: type.label, value: type.value }))
    },
    viewOptions () {
      return [
        { label: 'List', value: 'list' },
        { label: 'Blog', value: 'blog' },
        { label: 'Grid', value: 'grid' }
      ]
    },
    assignableRoleOptions () {
      const allowed = {
        owner: ['admin', 'mod', 'member', 'guest', 'muted'],
        admin: ['mod', 'member', 'guest', 'muted'],
        mod: ['member', 'guest', 'muted']
      }
      return (allowed[this.role] || []).map(role => ({ label: communityRoleLabel(role), value: role }))
    },
    analytics () {
      return moderationAnalyticsReport({
        notifications: this.moderationNotifications,
        mutedPosts: this.mutedPosts,
        community: this.info
      })
    },
    filteredRoles () {
      const needle = String(this.roleQuery || '').trim().toLowerCase()
      return this.roles
        .filter(row => !needle || row.account.includes(needle) || String(row.title || '').toLowerCase().includes(needle))
        .slice()
        .sort((a, b) => {
          const order = ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role)
          return order || a.account.localeCompare(b.account)
        })
    }
  },
  watch: {
    loggedInUser () {
      if (this.loggedInUser) {
        this.load(true)
        this.loadRoles(true)
        this.loadModeration(true)
      }
    },
    '$route.params.name' () {
      this.communityName = String(this.$route.params.name || '').trim().toLowerCase()
      this.load(true)
    },
    '$route.query.tab' (value) {
      if (['overview', 'settings', 'team', 'moderation'].includes(String(value || ''))) this.tab = String(value)
    },
    tab (value) {
      this.$router.replace({ name: 'community-manage', params: { name: this.communityName }, query: { ...this.$route.query, tab: value } }).catch(() => {})
      if (value === 'team' && !this.roles.length) this.loadRoles(true)
      if (value === 'moderation' && !this.mutedPosts.length) this.loadModeration(true)
    }
  },
  methods: {
    openLogin () {
      window.dispatchEvent(new CustomEvent('banksia:open-login'))
    },
    roleText (role) {
      return communityRoleLabel(role) || role
    },
    avatarUrl (account) {
      return hiveAvatarUrl(account)
    },
    formatNumber (value) {
      const number = Number(value)
      return Number.isFinite(number) && number > 0 ? formatNumber(number, { maximumFractionDigits: 0 }) : '0'
    },
    formatHbd (value) {
      const number = Number(value)
      return Number.isFinite(number) && number > 0 ? formatNumber(number, { maximumFractionDigits: 1 }) + ' HBD' : '0 HBD'
    },
    plain (value) {
      return plainNotificationMessage(value, 160)
    },
    metric (type) {
      return this.analytics?.activity?.countsByType?.[type] || 0
    },
    postFromNotification (notification) {
      const url = String(notification?.url || '').replace(/^\/?@?/, '')
      const match = url.match(/^([a-z0-9.-]+)\/([a-z0-9-]+)/i)
      return match ? { author: match[1], permlink: match[2] } : null
    },
    notificationPath (url) {
      return safeNotificationPath(url)
    },
    async load (force = false) {
      if (!this.loggedInUser || !this.communityName) return
      this.loading = true
      try {
        const info = await this.$hiveStore.getCommunityInfo(this.communityName, { force })
        if (info) {
          this.info = info
          this.applyInfo(info)
          this.updatePageMeta()
        }
      } catch {
        this.$q.notify({ type: 'negative', message: 'Could not load the community tools.' })
      } finally {
        this.loading = false
      }
    },
    applyInfo (info) {
      const settings = parseCommunitySettings(info.settings)
      this.settingsOriginal = settings
      this.form = {
        title: info.title || '',
        about: info.about || '',
        lang: String(info.lang || 'en').toLowerCase(),
        typeId: Number(info.type_id) || 1,
        description: info.description || '',
        flagText: info.flag_text || '',
        nsfw: Boolean(info.is_nsfw),
        avatarUrl: settings.avatar_url || '',
        coverUrl: settings.cover_url || '',
        bgColor: settings.bg_color || '',
        bgColor2: settings.bg_color2 || '',
        defaultView: ['list', 'blog', 'grid'].includes(settings.default_view) ? settings.default_view : 'list'
      }
      this.formErrors = {}
    },
    async loadRoles (force = false) {
      if (!this.communityName) return
      this.rolesLoading = true
      try {
        const rows = await fetchCommunityRoles(this.communityName, { limit: 1000, force })
        this.roles = (Array.isArray(rows) ? rows : []).map(row => ({
          account: row[0],
          role: String(row[1] || '').toLowerCase(),
          title: row[2] || ''
        })).filter(row => row.account)
      } catch {
        this.$q.notify({ type: 'negative', message: 'Could not load community roles.' })
      } finally {
        this.rolesLoading = false
      }
    },
    async loadModeration (force = false) {
      if (!this.communityName) return
      this.mutedPosts = []
      this.flags = []
      this.moderationNotifications = []
      try {
        const [muted, feed] = await Promise.all([
          fetchRankedPosts({ sort: 'muted', tag: this.communityName, limit: 20 }, { force }),
          fetchRankedPosts({ sort: 'created', tag: this.communityName, limit: 20 }, { force })
        ])
        this.mutedPosts = (Array.isArray(muted) ? muted : []).slice(0, 20)
        this.pinnedPosts = (Array.isArray(feed) ? feed : []).filter(post => post?.stats?.is_pinned).slice(0, 20)
        if (this.loggedInUser) {
          const result = await notifyAccountNotifications(this.loggedInUser, { limit: 100, minScore: 0 })
          this.moderationNotifications = result.items || []
          this.flags = this.moderationNotifications.filter(item => item.type === 'flag_post').slice(0, 20)
        }
      } catch {
        this.$q.notify({ type: 'negative', message: 'Could not load moderation data.' })
      }
    },
    saveSettings () {
      if (!this.canEditSettings) {
        this.$q.notify({ type: 'warning', message: 'Only admins can change community settings.' })
        return
      }
      const settings = mergeCommunitySettings(this.settingsOriginal, {
        avatar_url: this.form.avatarUrl.trim(),
        cover_url: this.form.coverUrl.trim(),
        bg_color: this.form.bgColor.trim(),
        bg_color2: this.form.bgColor2.trim(),
        default_view: this.form.defaultView
      })
      const { errors } = validateCommunityProps({
        title: this.form.title,
        about: this.form.about,
        lang: this.form.lang,
        type_id: this.form.typeId,
        description: this.form.description,
        flag_text: this.form.flagText,
        is_nsfw: this.form.nsfw,
        settings
      })
      if (errors.length) {
        this.formErrors = this.errorsByField(errors)
        this.$q.notify({ type: 'negative', message: errors[0] })
        return
      }
      this.saving = true
      try {
        const operation = updateCommunityPropsOperation(this.loggedInUser, this.communityName, {
          title: this.form.title,
          about: this.form.about,
          lang: this.form.lang,
          type_id: this.form.typeId,
          description: this.form.description,
          flag_text: this.form.flagText,
          is_nsfw: this.form.nsfw,
          settings
        })
        this.$hiveStore.addToQueue([this.loggedInUser, 'posting', operation])
        this.$q.notify({ type: 'positive', message: 'Community settings queued', caption: 'Approve it in your wallet. The page refreshes after the queue broadcasts.' })
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || 'Could not queue the settings update.' })
      } finally {
        this.saving = false
      }
    },
    onAvatarUpload (images) {
      const url = images?.[0]?.url
      if (url) this.form.avatarUrl = url
    },
    onCoverUpload (images) {
      const url = images?.[0]?.url
      if (url) this.form.coverUrl = url
    },
    errorsByField (errors) {
      const out = {}
      for (const message of errors) {
        if (/title/i.test(message)) out.title = out.title || message
        else if (/about/i.test(message)) out.about = out.about || message
        else if (/language/i.test(message)) out.lang = out.lang || message
        else if (/description/i.test(message)) out.description = out.description || message
        else if (/rules/i.test(message)) out.flagText = out.flagText || message
      }
      return out
    },
    canChangeRole (row) {
      if (!row || row.role === 'owner') return false
      return canAssignCommunityRole(this.role, row.role)
    },
    queueRole (account, role) {
      if (!account) return
      try {
        const operation = setCommunityRoleOperation(this.loggedInUser, this.communityName, account, role)
        this.$hiveStore.addToQueue([this.loggedInUser, 'posting', operation])
        this.$q.notify({ type: 'positive', message: 'Role change queued for @' + account, caption: 'Approve it in your wallet.' })
        setTimeout(() => this.loadRoles(true), 4000)
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || 'Could not queue the role change.' })
      }
    },
    queueNewRole () {
      const account = this.newRole.account.trim().replace(/^@/, '').toLowerCase()
      if (!account) return
      this.roleBusy = true
      try {
        this.queueRole(account, this.newRole.role)
        this.newRole.account = ''
      } finally {
        this.roleBusy = false
      }
    },
    queueBulkRoles () {
      const accounts = [...new Set(
        String(this.bulk.accounts || '')
          .split(/[\s,]+/)
          .map(name => name.trim().replace(/^@/, '').toLowerCase())
          .filter(name => /^[a-z][a-z0-9.-]{2,15}$/.test(name))
      )].slice(0, 25)
      if (!accounts.length) {
        this.$q.notify({ type: 'negative', message: 'Enter at least one valid Hive account.' })
        return
      }
      this.bulkBusy = true
      let queued = 0
      try {
        for (const account of accounts) {
          const operation = setCommunityRoleOperation(this.loggedInUser, this.communityName, account, this.bulk.role)
          this.$hiveStore.addToQueue([this.loggedInUser, 'posting', operation])
          queued += 1
        }
        this.bulk.accounts = ''
        this.$q.notify({
          type: 'positive',
          message: queued + ' role change' + (queued === 1 ? '' : 's') + ' queued',
          caption: 'Each account is a separate wallet approval.'
        })
        setTimeout(() => this.loadRoles(true), 5000)
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || 'Could not queue the bulk role changes.' })
      } finally {
        this.bulkBusy = false
      }
    },
    async appointAdmin () {
      const account = String(this.ownerAction.account || '').trim().replace(/^@/, '').toLowerCase()
      const key = String(this.ownerAction.key || '').trim()
      if (!account || !key) return
      this.ownerAction.busy = true
      try {
        if (!(await isValidWif(key))) throw new Error('That is not a valid Hive private key.')
        const community = await fetchAccount(this.communityName, { force: true })
        const publicKey = await toPublicKey(key)
        const matches = (community?.posting?.key_auths || [])
          .some(entry => Array.isArray(entry) && entry[0] === publicKey)
        if (!matches) throw new Error('That key is not the current posting key for @' + this.communityName + '.')
        const operation = setCommunityRoleOperation(this.communityName, this.communityName, account, 'admin')
        const gate = await guardDirectSigning(this, {
          account: this.communityName,
          keyType: 'posting',
          operations: [operation]
        })
        if (!gate.ok) return
        await broadcastOperations([operation], key)
        invalidateCommunityCache(this.communityName)
        this.ownerAction = { account: '', key: '', busy: false }
        this.$q.notify({
          type: 'positive',
          message: '@' + account + ' is now an admin',
          caption: 'The key was used once and is not stored.'
        })
        setTimeout(() => this.loadRoles(true), 4000)
      } catch (error) {
        this.$q.notify({
          type: 'negative',
          message: error?.message || 'Could not appoint the admin.'
        })
      } finally {
        this.ownerAction.busy = false
        this.ownerAction.key = ''
      }
    },
    openRoleDialog (row) {
      this.roleDialog = { open: true, account: row.account, role: row.role === 'guest' ? 'member' : row.role }
    },
    submitRoleDialog () {
      const { account, role } = this.roleDialog
      this.roleDialog.open = false
      this.queueRole(account, role)
    },
    openTitleDialog (row) {
      this.$q.dialog({
        title: 'Set title for @' + row.account,
        message: 'This appears next to the account in the community. Leave it blank to clear the title.',
        prompt: { model: row.title || '', type: 'text' },
        cancel: true
      }).onOk(value => {
        try {
          const operation = setCommunityUserTitleOperation(this.loggedInUser, this.communityName, row.account, value)
          this.$hiveStore.addToQueue([this.loggedInUser, 'posting', operation])
          this.$q.notify({ type: 'positive', message: 'Title change queued', caption: 'Approve it in your wallet.' })
          setTimeout(() => this.loadRoles(true), 4000)
        } catch (error) {
          this.$q.notify({ type: 'negative', message: error?.message || 'Could not queue the title change.' })
        }
      })
    },
    openNoteDialog (post, mode) {
      const author = String(post?.author || '').trim().replace(/^@/, '').toLowerCase()
      const permlink = String(post?.permlink || '').trim().toLowerCase()
      if (!author || !permlink) {
        this.$q.notify({ type: 'negative', message: 'Enter an author and permlink first.' })
        return
      }
      this.noteDialog = { open: true, mode, author, permlink, note: '' }
    },
    submitNote () {
      const { mode, author, permlink, note } = this.noteDialog
      try {
        const operation = mode === 'unmute'
          ? unmuteCommunityPostOperation(this.loggedInUser, this.communityName, author, permlink, note)
          : muteCommunityPostOperation(this.loggedInUser, this.communityName, author, permlink, note)
        this.$hiveStore.addToQueue([this.loggedInUser, 'posting', operation])
        this.noteDialog.open = false
        this.$q.notify({ type: 'positive', message: mode === 'unmute' ? 'Unmute queued' : 'Mute queued', caption: 'Approve it in your wallet.' })
        setTimeout(() => this.loadModeration(true), 4000)
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || 'Could not queue the moderation action.' })
      }
    },
    queuePin (post) {
      try {
        const operation = pinCommunityPostOperation(
          this.loggedInUser,
          this.communityName,
          String(post.author || '').replace(/^@/, '').toLowerCase(),
          String(post.permlink || '').trim().toLowerCase()
        )
        this.$hiveStore.addToQueue([this.loggedInUser, 'posting', operation])
        this.$q.notify({ type: 'positive', message: 'Pin queued', caption: 'Approve it in your wallet.' })
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || 'Could not queue the pin.' })
      }
    },
    queueUnpin (post) {
      try {
        const operation = unpinCommunityPostOperation(
          this.loggedInUser,
          this.communityName,
          String(post.author || '').replace(/^@/, '').toLowerCase(),
          String(post.permlink || '').trim().toLowerCase()
        )
        this.$hiveStore.addToQueue([this.loggedInUser, 'posting', operation])
        this.$q.notify({ type: 'positive', message: 'Unpin queued', caption: 'Approve it in your wallet.' })
      } catch (error) {
        this.$q.notify({ type: 'negative', message: error?.message || 'Could not queue the unpin.' })
      }
    },
    updatePageMeta () {
      setPageMeta({
        title: 'Manage ' + this.communityTitle + ' — Banksia community tools',
        description: 'Edit community settings, roles and moderation for ' + this.communityName + ' on the Hive blockchain.',
        url: '/c/' + this.communityName + '/manage'
      })
    }
  },
  mounted () {
    const requested = String(this.$route.query.tab || '')
    if (['overview', 'settings', 'team', 'moderation'].includes(requested)) this.tab = requested
    this.updatePageMeta()
    this.load(true)
    this.loadRoles()
    this.loadModeration()
  },
  beforeUnmount () {
    // No timers are held directly; deferred reloads are best-effort.
  }
}
</script>

<style scoped>
.community-manage-page {
  padding-bottom: var(--space-6);
}

.community-manage-shell {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  width: 100%;
  max-width: 1120px;
  margin: 0 auto;
  padding: var(--space-4);
}

.community-manage-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.community-manage-head__identity {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
}

.community-manage-avatar {
  flex: none;
  border: 1px solid var(--border-subtle);
}

.community-manage-meta {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.community-manage-head__actions,
.community-manage-actions,
.community-manage-inline-form,
.community-manage-toolbar {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.community-manage-tabs-card,
.community-manage-card,
.community-manage-stat,
.community-manage-state {
  min-width: 0;
}

.community-manage-tabs {
  border-bottom: 1px solid var(--border-subtle);
}

.community-manage-panels {
  background: transparent;
}

.community-manage-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr));
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}

.community-manage-grid--two {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 360px), 1fr));
}

.community-manage-grid--analytics {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 140px), 1fr));
  margin-bottom: var(--space-3);
}

.community-manage-analytics-columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
  gap: var(--space-3);
}

.community-manage-subtitle {
  margin: 0 0 0.3rem;
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.community-manage-analytics-list {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  margin: 0;
  padding: 0;
  list-style: none;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.community-manage-analytics-list li {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.25rem 0;
  border-bottom: 1px solid var(--border-subtle);
}

.community-manage-analytics-list li:last-child {
  border-bottom: 0;
}

.community-manage-analytics-list small {
  display: block;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.community-manage-analytics-list strong {
  color: var(--c-text);
  font-variant-numeric: tabular-nums;
}

.community-manage-stat {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  padding: 0.65rem 0.75rem;
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.community-manage-stat span,
.community-manage-kv span {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.community-manage-stat strong {
  color: var(--c-text);
  font-size: var(--fs-lg);
  font-variant-numeric: tabular-nums;
}

.community-manage-card {
  margin-bottom: var(--space-3);
}

.community-manage-title {
  margin: 0.1rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-md);
  font-weight: 600;
}

.community-manage-copy {
  margin: 0.35rem 0 0;
  max-width: 70ch;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.community-manage-fields {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.community-manage-inline-form .q-field {
  flex: 1 1 180px;
}

.community-manage-asset-row {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.community-manage-asset-row .q-field {
  flex: 1 1 260px;
}

.community-manage-bulk {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  border-top: 1px solid var(--border-subtle);
}

.community-manage-banner {
  margin-top: 0.6rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 35%, transparent);
  background: color-mix(in srgb, var(--c-warning) 8%, transparent);
  color: var(--c-warning-soft);
  font-size: var(--fs-xs);
}

.community-manage-filter {
  flex: 1 1 240px;
}

.community-manage-list {
  max-height: 420px;
  overflow-y: auto;
}

.community-manage-row-actions {
  display: flex;
  align-items: center;
  gap: 0.15rem;
  flex-wrap: wrap;
}

.community-manage-kv {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 0.3rem 0.8rem;
  margin-top: 0.6rem;
  font-size: var(--fs-xs);
}

.community-manage-kv strong {
  color: var(--c-text);
  font-weight: 500;
  overflow-wrap: anywhere;
}

.community-manage-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-6) var(--space-4);
  text-align: center;
  color: var(--c-text-muted);
}

.community-manage-state h2 {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-md);
}

.community-manage-state p {
  max-width: 60ch;
  margin: 0;
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.community-manage-dialog {
  width: min(520px, 94vw);
}

@media (max-width: 700px) {
  .community-manage-shell {
    padding: var(--space-3) var(--space-2) var(--space-5);
  }

  .community-manage-head {
    align-items: flex-start;
  }
}
</style>
