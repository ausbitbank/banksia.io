<template>
  <q-page class="compose-page" :class="{ 'compose-page--fullscreen': fullscreenEditor }">
    <header class="compose-header">
      <div class="compose-header__intro">
        <div class="home-eyebrow">{{ isEditing ? 'Editing a published post' : 'New post' }}</div>
        <h1 class="page-title">{{ isEditing ? 'Edit post' : 'Write a post' }}</h1>
        <p class="page-intro">
          <template v-if="isEditing">
            Update the post, then queue the edit for your posting key.
          </template>
          <template v-else>
            Start with the words. Publish when you are ready.
          </template>
        </p>
      </div>
      <div class="compose-header__actions">
        <span class="compose-save" :class="'compose-save--' + saveState" role="status" aria-live="polite">
          <q-icon :name="saveState === 'error' ? 'error' : saveState === 'saved' ? 'cloud_done' : 'cloud_upload'" size="16px" aria-hidden="true" />
          {{ saveLabel }}
        </span>
        <q-btn flat no-caps icon="description" :label="'Drafts (' + filteredDrafts.length + ')'" @click="openSidePanel('drafts')" />
        <q-btn flat no-caps icon="note_add" label="New draft" @click="startNewDraft" />
        <q-btn outline no-caps color="primary" icon="save" label="Save" :disable="!draft" @click="saveNow()" />
      </div>
    </header>

    <div v-if="!loggedInUser" class="compose-notice" role="status">
      <q-icon name="lock" size="18px" aria-hidden="true" />
      <span>Drafts are saved on this device. Log in from the header to publish with your posting key.</span>
    </div>

    <div v-if="dueReminders.length" class="compose-reminder" role="status">
      <q-icon name="alarm" size="18px" aria-hidden="true" />
      <div class="compose-reminder__body">
        <strong>{{ dueReminders.length === 1 ? 'Draft reminder' : dueReminders.length + ' draft reminders' }}</strong>
        <span>
          {{ dueReminders.length === 1 ? draftDisplayTitle(dueReminders[0]) : 'Several drafts are due for a reminder.' }}
        </span>
      </div>
      <div class="compose-reminder__actions">
        <q-btn flat dense no-caps color="primary" label="Open" @click="openReminder(dueReminders[0])" />
        <q-btn flat dense no-caps label="Dismiss" @click="dismissReminders" />
      </div>
    </div>

    <div class="compose-grid" v-if="draft">
      <section class="compose-main home-card home-panel" aria-labelledby="compose-editor-title">
        <div class="home-panel__head compose-main__head">
          <h2 id="compose-editor-title" class="sr-only">Editor</h2>
          <div class="home-panel__actions compose-main__actions">
            <q-btn flat dense round icon="dashboard_customize" aria-label="Post templates" title="Templates" @click="openTemplates" />
            <q-btn flat dense round icon="history" aria-label="Draft history" title="Draft history" @click="openDraftHistory" />
            <q-btn flat dense round icon="tune" aria-label="Editor settings" title="Editor settings" @click="settingsOpen = true" />
            <q-btn
              flat
              dense
              round
              :icon="fullscreenEditor ? 'fullscreen_exit' : 'fullscreen'"
              :aria-label="fullscreenEditor ? 'Exit fullscreen editor' : 'Fullscreen editor'"
              :title="fullscreenEditor ? 'Exit fullscreen' : 'Fullscreen'"
              @click="toggleFullscreen"
            />
            <q-btn-toggle
              v-model="mode"
              no-caps
              unelevated
              toggle-color="primary"
              :options="modeOptions"
              aria-label="Editor mode"
            />
          </div>
        </div>

        <div class="compose-vault__edit-notice" v-if="vaultEditNotice" role="status">
          <q-icon :name="vaultEditPrefillState === 'failed' ? 'lock' : 'lock_open'" size="16px" aria-hidden="true" />
          <span>{{ vaultEditNotice }}</span>
          <q-btn
            v-if="vaultEditPrefillState === 'locked' && !vaultUnlocked"
            flat
            dense
            no-caps
            color="primary"
            label="Unlock"
            @click="focusVaultUnlock"
          />
          <q-btn
            v-if="vaultEditPrefillState === 'failed'"
            flat
            dense
            no-caps
            color="primary"
            label="Write replacement"
            @click="focusVaultReplacement"
          />
        </div>

        <div class="compose-editor">
          <q-input
            v-if="!isEditingComment"
            v-model="draft.title"
            class="compose-title"
            label="Title"
            maxlength="255"
            counter
            outlined
            dense
            aria-label="Post title"
            placeholder="A clear, specific title"
          />
          <div v-else class="compose-comment-notice">
            <q-icon name="reply" size="16px" aria-hidden="true" />
            <span>Editing a comment. Comments have no title or category.</span>
          </div>

          <details v-if="!isEditingComment && !isEditing" class="compose-permlink-disclosure">
            <summary>
              <q-icon name="link" size="15px" aria-hidden="true" />
              <span class="compose-permlink-disclosure__url">@{{ loggedInUser || 'you' }}/{{ resolvedPermlink }}</span>
              <span class="compose-permlink-disclosure__action">{{ draft.permlink ? 'Custom URL' : 'Edit URL' }}</span>
              <q-icon class="compose-permlink-disclosure__chevron" name="expand_more" size="16px" aria-hidden="true" />
            </summary>
            <q-input
              v-model="permlinkInput"
              class="compose-permlink"
              outlined
              dense
              label="Post URL slug (optional)"
              aria-label="Post URL slug (optional)"
              maxlength="255"
              :prefix="'@' + (loggedInUser || 'you') + '/'"
              :placeholder="draft.permlink ? '' : resolvedPermlink"
              :hint="permlinkHint"
            >
              <template #append>
                <q-btn
                  v-if="draft.permlink"
                  flat
                  dense
                  round
                  icon="undo"
                  aria-label="Use the automatic slug"
                  title="Use the automatic slug"
                  @click="clearPermlink"
                />
              </template>
            </q-input>
          </details>
          <div v-else-if="isEditing && !isEditingComment" class="compose-permlink-locked">
            <q-icon name="link" size="15px" aria-hidden="true" />
            <span class="compose-permlink-locked__url">@{{ draft.editing.author }}/{{ draft.editing.permlink }}</span>
            <span class="compose-hint">The URL is fixed after publishing.</span>
          </div>

          <dictation-panel />

        <grammar-fix-popover
          :lint="grammarFix"
          :left="grammarFixPosition.left"
          :top="grammarFixPosition.top"
          @apply="applyGrammarSuggestion"
          @dismiss="closeGrammarFix"
        />

          <div
            class="compose-editor-panes"
            :class="{
              'compose-editor-panes--split': mode === 'split',
              'compose-editor-panes--top-down': mode === 'split' && topDownPreview
            }"
          >
            <div v-if="mode !== 'preview'" class="compose-write">
              <div v-if="isHtmlMode && mode !== 'visual'" class="compose-source-mode">
                <q-icon name="code" size="16px" aria-hidden="true" />
                <span>HTML source. The Markdown toolbar is hidden; the preview renders the result.</span>
              </div>
              <div v-if="isHtmlMode && mode === 'visual'" class="compose-source-mode">
                <q-icon name="code" size="16px" aria-hidden="true" />
                <span>HTML source, edited visually. Switch back to Write to edit the raw source.</span>
              </div>
              <markdown-toolbar v-if="!isHtmlMode || mode === 'visual'" :gallery-images="galleryCandidates" :convert-hive-links="convertHiveLinks" @action="applyAction" @upload="openImageUpload()">
                <template #end>
                  <template v-if="mode !== 'visual'">
                    <dictation-button
                      :disabled="isHtmlMode"
                      @before-start="prepareDictationInsert"
                    />
                    <grammar-check
                      :text="draft ? draft.body : ''"
                      :disabled="isHtmlMode"
                      @apply="applyGrammarFix"
                      @select="selectGrammarRange"
                      @lints="grammarLints = $event"
                    />
                    <q-btn
                      flat
                      dense
                      round
                      size="sm"
                      icon="toc"
                      aria-label="Heading outline"
                      :title="headings.length ? 'Jump to a heading' : 'No headings yet'"
                      :disable="!headings.length"
                      @click="openOutline"
                    />
                  </template>
                  <template v-else>
                    <q-btn
                      flat
                      dense
                      round
                      size="sm"
                      icon="undo"
                      aria-label="Undo"
                      title="Undo"
                      @click="visualEditorAction('undo')"
                    />
                    <q-btn
                      flat
                      dense
                      round
                      size="sm"
                      icon="redo"
                      aria-label="Redo"
                      title="Redo"
                      @click="visualEditorAction('redo')"
                    />
                  </template>
                  <q-btn
                    flat
                    dense
                    round
                    size="sm"
                    icon="mood"
                    aria-label="Insert emoji"
                    title="Insert emoji"
                    @click="openEmojiPicker"
                  />
                  <q-btn
                    flat
                    dense
                    round
                    size="sm"
                    icon="content_paste"
                    aria-label="Insert snippet"
                    title="Insert snippet"
                    @click="openSnippets"
                  />
                  <span class="compose-toolbar__count" :title="guidance.words + ' words'">{{ guidance.words }} words</span>
                </template>
              </markdown-toolbar>
              <visual-editor
                v-if="mode === 'visual'"
                ref="visualEditor"
                :model-value="draft.body"
                :content-type="isHtmlMode ? 'html' : 'markdown'"
                :draft-key="draft.id"
                :convert-hive-links="convertHiveLinks"
                @update:model-value="onVisualEditorUpdate"
                @upload="openImageUpload('body', $event)"
                @error="onVisualEditorError"
                @hive-links-converted="notifyHiveLinkConversion"
              />
              <div v-else class="compose-editor-wrap" @dragover.prevent="onEditorDragOver" @dragleave="onEditorDragLeave" @drop="onEditorDrop">
                <div
                  v-if="!isHtmlMode && (grammarSegments.length || dictationGhost)"
                  ref="grammarLayer"
                  class="compose-highlight-layer"
                  aria-hidden="true"
                >
                  <div class="compose-highlight-inner">
                    <template v-for="(segment, index) in grammarSegments" :key="index">
                      <span
                        v-if="segment.lint"
                        class="compose-highlight"
                        :class="[
                          'compose-highlight--' + highlightKind(segment.lint),
                          { 'is-active': grammarFix && grammarFix.start === segment.lint.start }
                        ]"
                        :data-lint-start="segment.lint.start"
                      >{{ segment.text }}</span>
                      <template v-else>{{ segment.text }}</template>
                    </template>
                    <span v-if="dictationGhost" class="compose-dictation-ghost">{{ dictationGhost }}</span>
                  </div>
                </div>
                <textarea
                  ref="body"
                  v-model="draft.body"
                  class="compose-textarea"
                  :class="{ 'compose-textarea--drag': dragActive }"
                  rows="18"
                  :aria-label="isHtmlMode ? 'Post body in HTML' : 'Post body in Markdown'"
                  :placeholder="dictationGhost ? '' : (isHtmlMode ? 'Write HTML. The preview renders the sanitised result.' : 'Write in Markdown. Paste or drop images to upload them.')"
                  @keydown="onEditorKeydown"
                  @paste="onEditorPaste"
                  @focus="editorTouched = true"
                  @select="onEditorSelect"
                  @click="onEditorSelect"
                  @keyup="onEditorSelect"
                  @scroll="syncGrammarScroll"
                />
                <div v-if="dragActive" class="compose-drop-hint" aria-hidden="true">
                  <q-icon name="cloud_upload" size="22px" />
                  <span>Drop images to upload</span>
                </div>
              </div>
            </div>

            <div v-if="mode === 'split' || mode === 'preview'" class="compose-preview">
              <div v-if="!autoUpdatePreview" class="compose-preview__notice">
                <span>{{ previewIsStale ? 'Preview is out of date.' : 'Preview updates when you refresh.' }}</span>
                <q-btn flat dense no-caps icon="refresh" label="Refresh preview" @click="refreshPreview" />
              </div>
              <h3 class="compose-preview__title">{{ draft.title.trim() || 'Untitled post' }}</h3>
              <render v-if="previewBody.trim()" :input="previewBody" :embeds="previewEmbeds" class="postbody" />
              <div v-else class="compose-preview__empty">
                <q-icon name="preview_off" size="22px" aria-hidden="true" />
                <span>Nothing to preview yet. Start the post in Write mode.</span>
              </div>
            </div>
          </div>
        </div>

        <footer class="compose-editor__footer">
          <span class="compose-guidance" :class="'compose-guidance--' + guidance.level">
            <q-icon :name="guidanceIcon" size="15px" aria-hidden="true" />
            {{ guidance.message }}
          </span>
          <span class="compose-meta">
            {{ guidance.words }} words · {{ guidance.characters }} chars · {{ guidance.bytes }}/{{ guidance.maxBytes }} bytes
            <template v-if="guidance.minutes"> · ~{{ guidance.minutes }} min read</template>
          </span>
        </footer>
      </section>

      <aside ref="side" class="compose-side" aria-label="Publishing options">
        <div class="compose-side__tabs">
          <q-btn-toggle
            :model-value="sideTab"
            no-caps
            unelevated
            toggle-color="primary"
            :options="sideTabOptions"
            aria-label="Publishing panel"
            @update:model-value="setSidePanel"
          />
        </div>

        <div v-show="sideTab === 'publish'" class="compose-side__pane" role="group" aria-label="Publish">
          <section class="compose-panel home-card home-panel" aria-labelledby="compose-publish-title">
            <div class="home-panel__head">
              <div>
                <div class="home-eyebrow">Publish</div>
                <h2 id="compose-publish-title" class="home-panel__title">Ready to publish</h2>
              </div>
              <span class="compose-pill" :class="canPublish ? 'compose-pill--ok' : 'compose-pill--error'">
                {{ checklistErrors.length ? checklistErrors.length + ' to fix' : 'Ready' }}
              </span>
            </div>
            <div class="home-panel__body">
              <q-btn
                class="compose-publish"
                unelevated
                no-caps
                color="primary"
                icon="send"
                :label="!loggedInUser ? 'Log in to publish' : isEditing ? 'Review edit' : 'Review and publish'"
                :disable="Boolean(loggedInUser) && !canPublish"
                @click="publish"
              />
              <p class="compose-hint compose-publish__hint">
                <template v-if="isEditing">
                  Saving adds an edit to the signing queue. Nothing changes until you approve it in your wallet.
                </template>
                <template v-else>
                  Your post is added to the signing queue. Nothing is published until you approve it in your wallet.
                </template>
              </p>

              <div class="compose-checklist__status" role="status" aria-live="polite">
                <span>{{ checklistPassed.length }} of {{ checklist.length }} checks ready</span>
                <span v-if="checklistIssues.length" class="compose-checklist__status-issues">
                  {{ checklistIssues.length }} need{{ checklistIssues.length === 1 ? 's' : '' }} attention
                </span>
              </div>

              <ul v-if="checklistIssues.length" class="compose-checklist">
                <li v-for="item in checklistIssues" :key="item.id" class="compose-checklist__item" :class="'is-' + item.status">
                  <q-icon :name="checklistIcon(item.status)" size="17px" aria-hidden="true" />
                  <div class="compose-checklist__body">
                    <div class="compose-checklist__label">{{ item.label }}</div>
                    <div class="compose-checklist__detail">{{ item.detail }}</div>
                    <q-btn
                      v-if="item.id === 'images' && item.status === 'warn' && missingBodyAltCount"
                      flat
                      dense
                      no-caps
                      color="primary"
                      icon="edit"
                      class="compose-checklist__fix"
                      label="Fix alt text"
                      @click="fixAltText"
                    />
                    <q-btn
                      v-if="item.status === 'warn' && item.dismissKey"
                      flat
                      dense
                      no-caps
                      class="compose-checklist__dismiss"
                      label="Don't warn again"
                      :aria-label="'Hide the ' + item.label + ' warning'"
                      @click="dismissChecklistItem(item)"
                    />
                  </div>
                </li>
              </ul>
              <p v-else class="compose-checklist__clear">
                <q-icon name="check_circle" size="16px" aria-hidden="true" />
                <span>Everything checks out.</span>
              </p>

              <details v-if="checklistPassed.length" class="compose-checklist__passed">
                <summary>{{ checklistPassed.length }} check{{ checklistPassed.length === 1 ? '' : 's' }} passed</summary>
                <ul class="compose-checklist compose-checklist--passed">
                  <li v-for="item in checklistPassed" :key="item.id" class="compose-checklist__item is-ok">
                    <q-icon :name="checklistIcon(item.status)" size="15px" aria-hidden="true" />
                    <div class="compose-checklist__body">
                      <div class="compose-checklist__label">{{ item.label }}</div>
                      <div class="compose-checklist__detail">{{ item.detail }}</div>
                    </div>
                  </li>
                </ul>
              </details>

              <div v-if="dismissedWarningCount" class="compose-checklist__restore">
                <span>{{ dismissedWarningCount }} hidden warning{{ dismissedWarningCount === 1 ? '' : 's' }}</span>
                <q-btn flat dense no-caps label="Restore warnings" @click="restoreChecklistWarnings" />
              </div>
              <details v-if="bodyImages.length" ref="altEditor" class="compose-alt-editor">
                <summary>
                  <span>Image alt text ({{ bodyImages.length }})</span>
                  <span v-if="missingBodyAltCount" class="compose-alt-editor__missing">{{ missingBodyAltCount }} missing</span>
                  <span v-else class="compose-alt-editor__ok">All described</span>
                </summary>
                <p class="compose-hint">
                  Alt text is saved in the post body and included in drafts, uploads and previews.
                </p>
                <div v-for="image in bodyImages" :key="image.url" class="compose-alt-editor__row">
                  <img :src="image.url" alt="" loading="lazy" class="compose-alt-editor__thumb" />
                  <q-input
                    :model-value="bodyAltValue(image)"
                    outlined
                    dense
                    label="Alt text"
                    :aria-label="'Alt text for ' + image.url"
                    :data-alt-url="image.url"
                    :hint="isMissingAlt(bodyAltValue(image)) ? 'Describe this image for screen readers.' : ''"
                    @update:model-value="setBodyImageAlt(image.url, $event)"
                    @blur="finishBodyImageAlt(image.url)"
                  />
                </div>
              </details>
              <div v-if="activeReceipt" class="compose-receipt" :class="'is-' + activeReceipt.status" role="status">
                <div class="compose-receipt__head">
                  <q-icon :name="receiptStatusIcon(activeReceipt.status)" size="18px" aria-hidden="true" />
                  <strong>Publish receipt</strong>
                  <span class="compose-receipt__status">{{ receiptStatusLabel(activeReceipt) }}</span>
                </div>
                <p v-if="activeReceipt.error" class="compose-receipt__error" role="alert">{{ activeReceipt.error }}</p>
                <p class="compose-receipt__meta">{{ receiptSummary(activeReceipt) }}</p>
                <p v-if="receiptCompanionLabel(activeReceipt)" class="compose-hint">{{ receiptCompanionLabel(activeReceipt) }}</p>
                <div class="compose-receipt__actions">
                  <q-btn v-if="activeReceipt.status === 'queued' || activeReceipt.status === 'sending' || receiptCanRetryInQueue(activeReceipt)" flat dense no-caps color="primary" icon="playlist_add_check" label="Open signing queue" @click="openSigningQueue" />
                  <q-btn v-if="receiptCanRequeue(activeReceipt)" flat dense no-caps color="primary" icon="replay" label="Re-queue" @click="requeueReceipt(activeReceipt)" />
                  <q-btn v-if="receiptCanRestore(activeReceipt)" flat dense no-caps color="primary" icon="restore" label="Restore draft" @click="restoreReceiptDraft(activeReceipt)" />
                  <q-btn flat dense no-caps label="Dismiss receipt" @click="dismissReceipt(activeReceipt)" />
                </div>
              </div>
              <div class="compose-reminder-action">
                <q-btn
                  outline
                  no-caps
                  color="primary"
                  icon="alarm"
                  :label="draft.scheduledAt ? 'Reminder set' : 'Schedule reminder'"
                  class="compose-reminder-action__btn"
                  @click="openReminderDialog"
                />
                <span v-if="draft.scheduledAt" class="compose-hint">{{ scheduledLabel }} · local only</span>
              </div>
              <q-btn
                v-if="isEditing"
                flat
                no-caps
                color="primary"
                icon="content_copy"
                label="Duplicate as new"
                title="Create a new draft with this content so payout settings can be applied"
                @click="duplicateAsNew"
              />
            </div>
          </section>

        <section v-if="!isEditingComment" class="compose-panel home-card home-panel" aria-labelledby="compose-vault-title">
          <div class="home-panel__head">
            <div>
              <div class="home-eyebrow">Paid posts</div>
              <h2 id="compose-vault-title" class="home-panel__title">Members-only content</h2>
            </div>
            <q-toggle
              :model-value="vaultEnabled"
              color="primary"
              :aria-label="vaultEnabled ? 'Disable members-only content' : 'Add a members-only part'"
              @update:model-value="setVaultEnabled"
            />
          </div>
          <div class="home-panel__body">
            <p v-if="!loggedInUser" class="compose-hint">Log in to add a members-only part.</p>
            <p v-else-if="!vaultAccountReady" class="compose-hint" role="status">Loading your membership settings…</p>
            <div v-else-if="!vaultConfigured" class="compose-vault__setup">
              <p class="compose-hint">You have not set up memberships for this blog yet.</p>
              <q-btn outline no-caps color="primary" icon="settings" label="Set up memberships" to="/customise/blog" />
              <span v-if="vaultSettingsInfo.error" class="compose-hint"> {{ vaultSettingsInfo.error }}</span>
            </div>
            <template v-else>
              <p class="compose-vault__lead">
                Write a public intro, then add the part only paying members can read.
              </p>

              <div v-if="vaultEnabled" class="compose-vault__split" aria-hidden="true">
                <div class="compose-vault__split-part">
                  <span class="compose-vault__split-label">Free preview</span>
                  <span class="compose-vault__split-count">{{ vaultPublicWordCount }} words</span>
                </div>
                <div class="compose-vault__split-part compose-vault__split-part--paid">
                  <span class="compose-vault__split-label">Paid part</span>
                  <span class="compose-vault__split-count">{{ vaultPremiumWordCount }} words</span>
                </div>
              </div>

              <p v-if="vaultEnabled && vaultLockHint" class="compose-hint" role="status">{{ vaultLockHint }}</p>
              <p v-else-if="!vaultEnabled" class="compose-hint">
                Turn this on to add a paid part. The free preview stays public.
              </p>

              <div v-if="vaultEnabled" class="compose-vault__lock-actions">
                <q-btn
                  outline
                  no-caps
                  color="primary"
                  icon="lock"
                  :label="vaultMode === 'post' ? 'Add a free preview' : 'Start paid part here'"
                  @click="insertVaultLock"
                />
                <span class="compose-hint">
                  {{ vaultMode === 'post'
                    ? 'This switches to a free preview plus paid part at the cursor.'
                    : 'Move the lock line to change where the free preview ends.' }}
                </span>
              </div>

              <template v-if="vaultEnabled">
                <div class="compose-vault__status" role="status" aria-live="polite">
                  <q-icon :name="vaultUnlocked ? 'lock_open' : 'lock'" size="16px" aria-hidden="true" />
                  <span>{{ vaultUnlocked ? 'Ready to encrypt paid content.' : 'Enter your content passphrase to publish the paid part.' }}</span>
                </div>
                <p v-if="vaultEditPrefillHint" class="compose-hint" role="status">{{ vaultEditPrefillHint }}</p>
                <div v-if="!vaultUnlocked" class="compose-vault__unlock">
                  <q-input
                    v-model="vaultPassphrase"
                    ref="vaultPassphraseInput"
                    type="password"
                    label="Content passphrase"
                    dense
                    outlined
                    autocomplete="current-password"
                    hint="Only needed once per session on this device."
                    @keyup.enter="unlockVaultFromComposer"
                  />
                  <q-btn
                    unelevated
                    no-caps
                    color="primary"
                    label="Unlock"
                    :loading="vaultUnlocking"
                    @click="unlockVaultFromComposer"
                  />
                  <q-btn
                    v-if="vaultPasskeySlots.length"
                    outline
                    no-caps
                    color="secondary"
                    label="Use passkey"
                    :loading="vaultUnlocking"
                    @click="unlockVaultWithPasskeyFromComposer"
                  />
                </div>
                <p v-if="vaultSizeHint" class="compose-vault__size" :class="'is-' + vaultSize.tone">
                  <q-icon :name="vaultSize.tone === 'ok' ? 'check_circle' : 'warning'" size="15px" aria-hidden="true" />
                  <span>{{ vaultSizeHint }}</span>
                </p>
                <p v-if="vaultMediaWarning" class="compose-vault__warning" role="status">
                  Images in paid text keep public URLs. Use text only, or host the image where a public link is acceptable.
                </p>

                <details v-if="vaultCanAddTierSection" class="compose-vault__sections">
                  <summary>Add a bonus section for a higher tier</summary>
                  <p class="compose-hint">
                    Optional extras for Superfans or VIPs. Higher tiers still see the main paid part.
                  </p>
                  <div v-for="(section, index) in vaultSectionDrafts" :key="section.id" class="compose-vault__section">
                    <div class="compose-vault__section-head">
                      <q-select
                        :model-value="section.tier"
                        :options="vaultBonusTierOptions"
                        label="Who sees this?"
                        dense
                        outlined
                        emit-value
                        map-options
                        :disable="!vaultEnabled"
                        @update:model-value="patchVaultSection(index, { tier: $event })"
                      />
                      <q-btn flat dense round icon="close" aria-label="Remove bonus section" @click="removeVaultSection(index)" />
                    </div>
                    <q-input
                      :model-value="section.title"
                      label="Heading (optional)"
                      placeholder="e.g. For Superfans: the full shoot diary"
                      dense
                      outlined
                      maxlength="80"
                      :disable="!vaultEnabled"
                      @blur="patchVaultSection(index, { title: $event.target.value })"
                    />
                    <q-input
                      :model-value="section.body"
                      :label="'Bonus for ' + vaultTierLabel(section.tier)"
                      :placeholder="'What extra do ' + vaultTierLabel(section.tier) + 's get here?'"
                      type="textarea"
                      autogrow
                      outlined
                      :disable="!vaultEnabled"
                      @blur="patchVaultSection(index, { body: $event.target.value })"
                    />
                  </div>
                  <q-btn
                    outline
                    no-caps
                    color="primary"
                    icon="add"
                    label="Add bonus section"
                    :disable="!vaultEnabled"
                    @click="addVaultTierSection"
                  />
                </details>
                <p v-else class="compose-hint">
                  Want a Superfan bonus section?
                  <router-link to="/customise/blog">Add a higher tier in blog settings</router-link>.
                </p>

                <q-btn
                  class="compose-vault__preview-btn"
                  outline
                  no-caps
                  color="primary"
                  icon="visibility"
                  label="Preview what members see"
                  :disable="!vaultHasPremiumContent"
                  @click="previewVaultContent"
                />
              </template>

              <details class="compose-vault__advanced">
                <summary>Advanced post options</summary>
                <q-select
                  :model-value="vaultMode"
                  :options="vaultModeOptions"
                  label="Post format"
                  dense
                  outlined
                  emit-value
                  map-options
                  :disable="!vaultEnabled"
                  @update:model-value="setVaultMode"
                />
                <p class="compose-hint">
                  Free preview + paid part keeps everything above the lock line public.
                  Whole post paid encrypts the whole body.
                </p>
                <p class="compose-hint">Encrypted size: {{ vaultSize.message }}</p>
              </details>
            </template>
          </div>
        </section>

        <product-fields
          v-if="!isEditingComment"
          v-model="productFields"
          :title="draft.title"
          :description="draft.body"
          :cover-image="coverImage"
        />
        <poll-fields
          v-if="!isEditingComment"
          v-model="pollFields"
          :read-only="pollReadOnly"
        />
        </div>

        <div v-show="sideTab === 'settings'" class="compose-side__pane" role="group" aria-label="Post settings">
        <section v-if="!isEditingComment" class="compose-panel home-card home-panel" aria-labelledby="compose-community-title">
          <div class="home-panel__head">
            <div>
              <div class="home-eyebrow">Destination</div>
              <h2 id="compose-community-title" class="home-panel__title">Community and tags</h2>
            </div>
          </div>
          <div class="home-panel__body compose-fields">
            <q-select
              ref="communitySelect"
              :model-value="draft.community"
              :options="communityOptionsShown"
              :loading="communityLoading"
              use-input
              fill-input
              hide-selected
              emit-value
              map-options
              outlined
              dense
              label="Community or category"
              aria-label="Community or category"
              hint="Search by title or name. Your subscribed communities appear first and become the parent category."
              @filter="onCommunityFilter"
              @popup-show="onCommunityPopupShow"
              @update:model-value="setCommunity"
              @new-value="addCommunity"
            >
              <template #option="scope">
                <q-item v-bind="scope.itemProps">
                  <q-item-section avatar>
                    <q-avatar v-if="scope.opt.avatar" size="30px">
                      <img :src="scope.opt.avatar" alt="" loading="lazy" />
                    </q-avatar>
                    <q-avatar v-else size="30px" color="grey-9" text-color="white" icon="tag" />
                  </q-item-section>
                  <q-item-section>
                    <q-item-label>{{ scope.opt.title }}</q-item-label>
                    <q-item-label caption>
                      <template v-if="scope.opt.isBlog">Personal blog</template>
                      <template v-else>
                        #{{ scope.opt.value }}
                        <template v-if="scope.opt.subscribers">
                          · {{ formatCommunitySubscribers(scope.opt.subscribers) }} subscribers
                        </template>
                      </template>
                    </q-item-label>
                  </q-item-section>
                  <q-item-section v-if="scope.opt.subscribed" side>
                    <span class="compose-community-pick__tag">Subscribed</span>
                  </q-item-section>
                  <q-item-section v-else-if="scope.opt.recent" side>
                    <q-badge color="grey-8" text-color="white" label="Recent" />
                  </q-item-section>
                </q-item>
              </template>
              <template #selected>
                <div class="compose-community-selected">
                  <img
                    v-if="selectedCommunity && selectedCommunity.avatar"
                    :src="selectedCommunity.avatar"
                    alt=""
                    class="compose-community-selected__avatar"
                  />
                  <span>{{ selectedCommunity ? selectedCommunity.title : 'My blog' }}</span>
                  <span v-if="draft.community" class="compose-community-selected__name">#{{ draft.community }}</span>
                </div>
              </template>
            </q-select>

            <div v-if="selectedCommunity" class="compose-community-card">
              <img
                v-if="selectedCommunity.avatar"
                :src="selectedCommunity.avatar"
                alt=""
                class="compose-community-card__avatar"
                loading="lazy"
              />
              <div class="compose-community-card__body">
                <div class="compose-community-card__head">
                  <span class="compose-community-card__title">{{ selectedCommunity.title }}</span>
                  <span v-if="!selectedCommunity.isBlog" class="compose-community-card__name">#{{ selectedCommunity.value }}</span>
                </div>
                <div class="compose-community-card__meta">
                  <span v-if="selectedCommunity.isBlog">Personal blog · no community</span>
                  <span v-else-if="selectedCommunity.subscribers">
                    {{ formatCommunitySubscribers(selectedCommunity.subscribers) }} subscribers
                  </span>
                  <span v-else>Community</span>
                  <span v-if="selectedCommunity.subscribed" class="compose-community-card__tag">Subscribed</span>
                  <span v-else-if="selectedCommunity.recent" class="compose-community-card__tag">Recent</span>
                </div>
                <p v-if="selectedCommunity.about" class="compose-community-card__about">{{ selectedCommunity.about }}</p>
              </div>
              <router-link
                v-if="selectedCommunity.rulesLink"
                :to="selectedCommunity.rulesLink"
                class="compose-community-card__rules"
              >
                <q-icon name="policy" size="15px" aria-hidden="true" />
                Rules
              </router-link>
            </div>
            <div v-if="communityWarning" class="compose-warning" role="status">
              <q-icon name="info" size="16px" aria-hidden="true" />
              <span>
                {{ communityWarning }}
                <router-link v-if="selectedCommunity && selectedCommunity.rulesLink" :to="selectedCommunity.rulesLink">
                  Read the rules
                </router-link>
              </span>
            </div>

            <div v-if="postingToCommunity && !isEditing" class="compose-toggle-row">
              <q-toggle
                v-model="draft.alsoReblog"
                label="Also reblog to my blog"
                aria-label="Also reblog to my blog"
                dense
              />
              <span class="compose-hint">
                After signing, the post stays in #{{ draft.community }} and is reblogged to your blog and followers' feeds.
              </span>
            </div>

            <q-select
              :model-value="draft.tags"
              :options="tagSuggestions"
              multiple
              use-input
              use-chips
              outlined
              dense
              label="Tags"
              aria-label="Post tags"
              :hint="tagCountLabel + ' tags. The first 5 are primary discovery tags.'"
              @update:model-value="setTags"
              @new-value="addTag"
            />
            <div v-if="draft.tags.length > 1" class="compose-topic-order">
              <q-btn flat dense no-caps icon="swap_vert" label="Order topics" @click="topicsOrderOpen = true" />
              <span class="compose-hint">The first 5 are the primary discovery tags.</span>
            </div>
            <div v-if="draft.crossPost" class="compose-source">
              <q-icon name="repeat" size="16px" aria-hidden="true" />
              <div class="compose-source__body">
                <div class="compose-source__label">Cross-post source</div>
                <router-link :to="postLink(draft.crossPost)" class="compose-source__link">
                  @{{ draft.crossPost.author }}/{{ draft.crossPost.permlink }}
                </router-link>
              </div>
              <q-btn flat dense round size="sm" icon="close" aria-label="Remove cross-post source" title="Remove cross-post" @click="clearCrossPost" />
            </div>
          </div>
        </section>

        <section class="compose-panel home-card home-panel" aria-labelledby="compose-details-title">
          <div class="home-panel__head">
            <div>
              <div class="home-eyebrow">Presentation</div>
              <h2 id="compose-details-title" class="home-panel__title">Post details</h2>
            </div>
            <span class="compose-pill" :class="descriptionCount > descriptionMax ? 'compose-pill--error' : 'compose-pill--muted'">
              {{ descriptionCount }}/{{ descriptionMax }}
            </span>
          </div>
          <div class="home-panel__body compose-fields">
            <div class="compose-cover">
              <div class="compose-cover__preview" :class="{ 'is-empty': !coverImage }">
                <img v-if="coverImage" :src="coverImage" alt="Current cover image" />
                <div v-else class="compose-cover__empty">
                  <q-icon name="image_not_supported" size="18px" aria-hidden="true" />
                  <span>No cover image</span>
                </div>
              </div>
              <div class="compose-cover__body">
                <div class="compose-cover__label">Cover image</div>
                <div class="compose-cover__meta">
                  {{ coverIsCustom ? 'Custom cover selected' : (coverImage ? 'Using the first body image' : 'Add an image or choose one') }}
                </div>
                <div class="compose-inline-actions">
                  <q-btn outline dense no-caps color="primary" icon="photo_library" label="Choose" @click="openCoverPicker" />
                  <q-btn v-if="coverIsCustom" flat dense no-caps icon="undo" label="Reset" @click="clearCover" />
                </div>
              </div>
            </div>

            <q-input
              v-model="draft.description"
              outlined
              dense
              label="Short description"
              aria-label="Short description"
              :maxlength="descriptionMax"
              counter
              hint="Used for cards and link previews. Aim for 120 characters."
            >
              <template #append>
                <q-btn flat dense round icon="auto_fix_high" aria-label="Fill description from the opening paragraph" title="Fill from the opening paragraph" @click="fillDescription" />
              </template>
            </q-input>

            <q-input
              v-model="draft.authorDisplay"
              outlined
              dense
              label="Display author (optional)"
              aria-label="Display author (optional)"
              maxlength="80"
              hint="Shown as the byline while @account remains the on-chain author."
            />

            <q-select
              v-model="draft.language"
              :options="languageOptions"
              emit-value
              map-options
              outlined
              dense
              label="Post language"
              aria-label="Post language"
              hint="Stored in json_metadata.language for readers, screen readers and search engines. Auto uses your tags and the text."
            />

            <q-expansion-item
              icon="smart_toy"
              label="AI usage disclosure"
              :caption="aiToolSummary"
              dense-toggle
              class="compose-disclosure"
            >
              <q-option-group
                v-model="draft.aiDisclosure"
                :options="aiDisclosureOptions"
                color="primary"
                dense
                class="compose-ai-modes"
              />
              <div v-if="draft.aiDisclosure === 'ai'" class="compose-ai-grid">
                <q-checkbox
                  v-for="option in aiToolOptions"
                  :key="option.key"
                  v-model="draft.aiTools[option.key]"
                  :label="option.label"
                  :aria-label="option.label"
                  dense
                />
              </div>
              <p v-if="draft.aiDisclosure === 'human'" class="compose-hint">
                Recorded as <code>json_metadata.ai_authorship: "human"</code>. Other Hive frontends currently ignore this key, so add <code>#noai</code> to your tags if you want readers there to see the claim.
              </p>
              <p v-else-if="draft.aiDisclosure === 'ai'" class="compose-hint">
                Optional. Stored in <code>json_metadata.ai_tools</code> so readers and communities can see how AI helped.
              </p>
              <p v-else class="compose-hint">
                Optional. Leave undeclared if you do not want to state whether AI was used.
              </p>
            </q-expansion-item>

            <q-input
              v-model="countdownLocal"
              type="datetime-local"
              outlined
              dense
              label="Countdown end (optional)"
              aria-label="Countdown end (optional)"
              :error="Boolean(countdownError)"
              :error-message="countdownError"
            >
              <template #append>
                <q-btn v-if="draft.countdown" flat dense round icon="close" aria-label="Clear countdown" title="Clear countdown" @click="clearCountdown" />
              </template>
            </q-input>

            <div class="compose-toggle-row">
              <q-toggle v-model="draft.portfolio" label="Show in portfolio" aria-label="Show in portfolio" dense />
              <span class="compose-hint">Flags the cover image for a profile portfolio.</span>
            </div>
            <div class="compose-toggle-row">
              <q-toggle v-model="draft.collection" label="Collection of posts" aria-label="Collection of posts" dense />
              <span class="compose-hint">
                Adds the <code>collection</code> flag and <code>#{{ collectionTag }}</code> tag. Only use for a real collection.
              </span>
            </div>
          </div>
        </section>

        <section class="compose-panel home-card home-panel" aria-labelledby="compose-crosspost-title">
          <div class="home-panel__head">
            <div>
              <div class="home-eyebrow">Attribution (optional)</div>
              <h2 id="compose-crosspost-title" class="home-panel__title">Cross-post source</h2>
            </div>
          </div>
          <div class="home-panel__body compose-fields">
            <p class="compose-hint compose-hint--top">
              Records the original author and permlink in <code>json_metadata</code> so this post
              shows a “Cross-post of” credit. It does not copy media, rewards or the original’s payout settings.
            </p>
            <q-input
              v-model.trim="crossPostInput"
              outlined
              dense
              label="Hive post URL or @author/permlink"
              aria-label="Hive post URL or @author/permlink"
              :error="Boolean(crossPostError)"
              :error-message="crossPostError"
              @keyup.enter="loadCrossPost"
            />
            <div class="compose-inline-actions">
              <q-btn
                outline
                no-caps
                color="primary"
                icon="link"
                label="Record source"
                :loading="loadingSource"
                @click="loadCrossPost"
              />
              <q-btn
                v-if="crossPostLoaded"
                flat
                dense
                no-caps
                icon="download"
                label="Copy original text"
                title="Fill the title and body from the original when they are empty"
                @click="applyCrossPostContent"
              />
            </div>
            <div v-if="crossPostTitle" class="compose-source__label compose-source__label--wrap">{{ crossPostTitle }}</div>
          </div>
        </section>

        <section v-if="!isEditingComment" class="compose-panel home-card home-panel" aria-labelledby="compose-rewards-title">
          <div class="home-panel__head">
            <div>
              <div class="home-eyebrow">Rewards</div>
              <h2 id="compose-rewards-title" class="home-panel__title">Beneficiaries and payout</h2>
            </div>
            <span class="compose-pill" :class="!allowRewards ? 'compose-pill--muted' : beneTotal > 100 ? 'compose-pill--error' : 'compose-pill--muted'">
              {{ !allowRewards ? 'Rewards declined' : 'Author ' + Math.max(0, 100 - beneTotal) + '%' }}
            </span>
          </div>
          <div class="home-panel__body compose-fields">
            <div class="compose-toggle-row">
              <q-toggle v-model="allowRewards" label="Allow rewards" aria-label="Allow rewards" dense />
              <span class="compose-hint">Turn this off to decline the Hive reward pool for this post.</span>
            </div>

            <div v-if="!allowRewards" class="compose-rewards-off">
              <q-icon name="money_off" size="17px" aria-hidden="true" />
              <span>Rewards declined. The post will use <code>0.000 HBD</code> as its maximum accepted payout.</span>
            </div>

            <template v-if="allowRewards">
              <div v-if="draft.beneficiaries.length" class="compose-bene-list">
                <div v-for="(bene, index) in draft.beneficiaries" :key="bene.account + '-' + index" class="compose-bene-row">
                  <q-input
                    v-model.trim="bene.account"
                    outlined
                    dense
                    label="Account"
                    :aria-label="'Beneficiary account ' + (index + 1)"
                  />
                  <q-input
                    :model-value="bene.weight / 100"
                    type="number"
                    min="0"
                    max="100"
                    suffix="%"
                    outlined
                    dense
                    :aria-label="'Beneficiary share for ' + (bene.account || 'row ' + (index + 1))"
                    @update:model-value="value => setBeneficiaryPercent(index, value)"
                    @blur="clampBeneficiary(index)"
                  />
                  <q-btn flat dense round icon="delete_outline" color="red-4" :aria-label="'Remove beneficiary ' + bene.account" @click="removeBeneficiary(index)" />
                </div>
              </div>
              <div v-else class="compose-empty-line">
                <q-icon name="person_off" size="17px" aria-hidden="true" />
                <span>No beneficiaries. You receive 100% of post rewards.</span>
              </div>

              <div class="compose-bene-add">
                <q-select
                  v-model.trim="newBeneAccount"
                  :options="beneficiaryOptions"
                  :loading="beneficiarySearching"
                  use-input
                  fill-input
                  hide-selected
                  outlined
                  dense
                  label="Account"
                  aria-label="New beneficiary account"
                  maxlength="16"
                  new-value-mode="add-unique"
                  @filter="onBeneficiaryFilter"
                  @new-value="onNewBeneficiaryValue"
                  @keyup.enter="addBeneficiary"
                />
                <q-input v-model.number="newBenePercent" type="number" min="0" max="100" suffix="%" outlined dense label="Share" aria-label="New beneficiary share" @keyup.enter="addBeneficiary" />
                <q-btn unelevated no-caps color="primary" icon="add" label="Add" :disable="!canAddBeneficiary" @click="addBeneficiary" />
              </div>
              <div class="compose-bene-actions">
                <q-btn flat dense no-caps icon="group" label="Use defaults" @click="applyDefaultBeneficiaries" />
                <q-btn v-if="draft.beneficiaries.length" flat dense no-caps color="red-4" icon="person_remove" label="Remove all" @click="removeAllBeneficiaries" />
                <q-btn v-if="draft.beneficiaries.length" flat dense no-caps icon="bookmark_add" label="Save as defaults" @click="saveBeneficiariesAsDefaults" />
              </div>
              <div v-if="beneTotal > 100" class="compose-warning" role="alert">
                <q-icon name="warning" size="16px" aria-hidden="true" />
                <span>Beneficiary shares cannot total more than 100%.</span>
              </div>
              <div v-else-if="draft.beneficiaries.length" class="compose-total">
                {{ beneTotal }}% shared · {{ Math.max(0, 100 - beneTotal) }}% to you
              </div>

              <q-select
                v-model.number="draft.rewards.percentHbd"
                :options="payoutSplitOptions"
                emit-value
                map-options
                outlined
                dense
                label="Reward split"
                aria-label="Reward split between HBD and Hive Power"
              />

              <q-expansion-item
                icon="tune"
                label="Advanced reward settings"
                dense-toggle
                class="compose-disclosure"
              >
                <div class="compose-fields">
                  <q-input
                    v-model.trim="draft.rewards.maxAcceptedPayout"
                    outlined
                    dense
                    label="Maximum accepted payout"
                    aria-label="Maximum accepted payout in HBD"
                    hint="HBD cap. Leave at the default unless the post should stop earning sooner."
                  />
                  <div class="compose-toggles">
                    <q-toggle v-model="draft.rewards.allowVotes" label="Allow votes" dense />
                    <q-toggle v-model="draft.rewards.allowCurationRewards" label="Curation rewards" dense />
                  </div>
                </div>
              </q-expansion-item>
            </template>
          </div>
        </section>
        </div>

        <div v-show="sideTab === 'drafts'" class="compose-side__pane" role="group" aria-label="Drafts">
        <section class="compose-panel home-card home-panel" aria-labelledby="compose-drafts-title">
          <div class="home-panel__head">
            <div>
              <div class="home-eyebrow">Local drafts</div>
              <h2 id="compose-drafts-title" class="home-panel__title">
                {{ draftView === 'archived' ? 'Archived' : 'Drafts' }} ({{ filteredDrafts.length }})
              </h2>
            </div>
            <div class="home-panel__actions">
              <q-btn flat dense round icon="add" aria-label="Create a new draft" title="New draft" @click="startNewDraft" />
            </div>
          </div>
          <div class="home-panel__body compose-drafts">
            <div class="compose-draft-view">
              <q-btn-toggle
                v-model="draftView"
                no-caps
                unelevated
                toggle-color="primary"
                :options="draftViewOptions"
                aria-label="Draft view"
              />
              <span class="compose-hint">{{ archivedDraftCount }} archived</span>
            </div>
            <div class="compose-draft-filters">
              <q-input
                v-model="draftSearch"
                dense
                outlined
                clearable
                label="Search drafts"
                aria-label="Search drafts"
              >
                <template #prepend>
                  <q-icon name="search" aria-hidden="true" />
                </template>
              </q-input>
              <q-select
                v-model="draftSort"
                :options="draftSortOptions"
                emit-value
                map-options
                dense
                outlined
                label="Sort"
                aria-label="Sort drafts"
              />
            </div>
            <div v-if="filteredDrafts.length" class="compose-draft-list">
              <div
                v-for="item in filteredDrafts"
                :key="item.id"
                class="compose-draft"
                :class="{ 'compose-draft--active': item.id === draft.id }"
              >
                <button type="button" class="compose-draft__open" @click="selectDraft(item.id)">
                  <span class="compose-draft__title">{{ draftDisplayTitle(item) }}</span>
                  <span class="compose-draft__meta">
                    <q-icon v-if="isPinnedDraft(item.id)" name="push_pin" size="11px" aria-hidden="true" />
                    <q-icon v-if="item.scheduledAt" name="alarm" size="11px" aria-hidden="true" />
                    {{ draftTime(item.updatedAt) }} · {{ wordCount(item.body) }} words
                  </span>
                </button>
                <q-btn
                  flat
                  dense
                  round
                  size="sm"
                  icon="push_pin"
                  :color="isPinnedDraft(item.id) ? 'primary' : undefined"
                  :aria-label="(isPinnedDraft(item.id) ? 'Unpin' : 'Pin') + ' draft ' + draftDisplayTitle(item)"
                  :title="isPinnedDraft(item.id) ? 'Unpin draft' : 'Pin draft'"
                  @click="toggleDraftPin(item)"
                />
                <q-btn
                  flat
                  dense
                  round
                  size="sm"
                  :icon="draftView === 'archived' ? 'unarchive' : 'archive'"
                  :aria-label="(draftView === 'archived' ? 'Restore' : 'Archive') + ' draft ' + draftDisplayTitle(item)"
                  :title="draftView === 'archived' ? 'Restore draft' : 'Archive draft'"
                  @click="draftView === 'archived' ? unarchiveDraft(item) : archiveDraft(item)"
                />
                <q-btn
                  flat
                  dense
                  round
                  size="sm"
                  icon="edit"
                  :aria-label="'Rename draft ' + draftDisplayTitle(item)"
                  title="Rename draft"
                  @click="requestRename(item)"
                />
                <q-btn
                  flat
                  dense
                  round
                  size="sm"
                  icon="content_copy"
                  :aria-label="'Duplicate draft ' + draftDisplayTitle(item)"
                  title="Duplicate draft"
                  @click="duplicateDraft(item)"
                />
                <q-btn
                  flat
                  dense
                  round
                  size="sm"
                  icon="delete_outline"
                  color="red-4"
                  :aria-label="'Discard draft ' + draftDisplayTitle(item)"
                  title="Discard draft"
                  @click="requestDiscard(item)"
                />
              </div>
            </div>
            <div v-else-if="draftSearch" class="compose-empty-line">
              <q-icon name="search_off" size="17px" aria-hidden="true" />
              <span>No drafts match “{{ draftSearch }}”.</span>
            </div>
            <div v-else class="compose-empty-line">
              <q-icon name="description" size="17px" aria-hidden="true" />
              <span>No saved drafts yet. Autosave starts when you write.</span>
            </div>

            <div class="compose-drafts__actions">
              <q-btn flat dense no-caps icon="download" label="Export draft" :disable="!draftHasContent(draft)" @click="exportCurrent" />
              <q-btn flat dense no-caps icon="archive" label="Export all" :disable="!visibleDrafts.length" @click="exportAll" />
              <q-btn flat dense no-caps icon="upload_file" label="Import" @click="triggerImport" />
              <q-btn flat dense no-caps color="red-4" icon="delete_sweep" label="Clear all" :disable="!visibleDrafts.length" @click="clearAllDrafts" />
              <input ref="importInput" type="file" accept="application/json,.json" class="compose-file-input" aria-label="Import drafts JSON file" @change="onImportFile" />
            </div>
            <p class="compose-hint">
              Local storage: {{ storageUsageLabel }} · {{ visibleDrafts.length }} drafts.
              Export a JSON backup before clearing site data.
            </p>
          </div>
        </section>
        </div>

        <div v-show="sideTab === 'clips'" class="compose-side__pane" role="group" aria-label="Clips">
          <section class="compose-panel home-card home-panel" aria-labelledby="compose-clips-title">
            <div class="home-panel__head">
              <div>
                <div class="home-eyebrow">Clip studio</div>
                <h2 id="compose-clips-title" class="home-panel__title">Clips</h2>
              </div>
              <span class="compose-pill compose-pill--muted">{{ clipStudio.length + recentUploads.length }}</span>
            </div>
            <div class="home-panel__body compose-clips">
              <p class="compose-hint">Short headings, quotes, stats and takeaways from the body, plus recent uploads. Copy a clip, insert an image, or set the short description.</p>
              <div v-if="!clipStudio.length && !recentUploads.length" class="compose-empty-line">
                <q-icon name="auto_awesome" size="17px" aria-hidden="true" />
                <span>Add headings, quotes, numbers or paragraphs, or upload an image, to extract clips.</span>
              </div>
              <ul v-if="clipStudio.length" class="compose-clips__list">
                <li v-for="clip in clipStudio" :key="clip.id" class="compose-clip">
                  <div class="compose-clip__head">
                    <span class="compose-clip__kind" :class="`compose-clip__kind--${clip.kind}`">{{ clip.kind }}</span>
                    <span class="compose-clip__offset">offset {{ clip.offset }}</span>
                  </div>
                  <p class="compose-clip__text">{{ clip.text }}</p>
                  <div class="compose-clip__actions">
                    <q-btn
                      flat
                      dense
                      no-caps
                      icon="content_copy"
                      label="Copy"
                      :aria-label="'Copy clip ' + clip.id"
                      @click="copyClip(clip)"
                    />
                    <q-btn
                      flat
                      dense
                      no-caps
                      color="primary"
                      label="Use as description"
                      :aria-label="'Use clip ' + clip.id + ' as the short description'"
                      @click="applyClipAsExcerpt(clip)"
                    />
                  </div>
                </li>
              </ul>
              <div v-if="recentUploads.length" class="compose-clips__uploads">
                <div class="compose-clips__section-head">
                  <span>Recent uploads</span>
                  <div class="compose-clips__section-actions">
                    <span class="compose-clip__offset">{{ recentUploads.length }}</span>
                    <q-btn flat dense no-caps icon="delete_sweep" label="Clear" aria-label="Clear recent uploads" @click="clearUploads" />
                  </div>
                </div>
                <ul class="compose-clips__upload-list">
                  <li v-for="entry in recentUploads" :key="entry.url" class="compose-upload-clip">
                    <img
                      class="compose-upload-clip__thumb"
                      :src="entry.url"
                      :alt="entry.alt || entry.name || 'Uploaded image'"
                      loading="lazy"
                    />
                    <div class="compose-upload-clip__body">
                      <span class="compose-upload-clip__name">{{ entry.name || entry.alt || 'Uploaded image' }}</span>
                      <span class="compose-upload-clip__meta">{{ uploadRecentMeta(entry) }}</span>
                    </div>
                    <div class="compose-clip__actions compose-upload-clip__actions">
                      <q-btn
                        flat
                        dense
                        no-caps
                        icon="content_copy"
                        label="Copy Markdown"
                        :aria-label="'Copy Markdown for ' + (entry.name || entry.alt || 'uploaded image')"
                        @click="copyUploadClip(entry)"
                      />
                      <q-btn
                        flat
                        dense
                        round
                        icon="link"
                        :aria-label="'Copy URL for ' + (entry.name || entry.alt || 'uploaded image')"
                        title="Copy image URL"
                        @click="copyUploadUrl(entry)"
                      />
                      <q-btn
                        flat
                        dense
                        no-caps
                        color="primary"
                        icon="add_photo_alternate"
                        label="Insert"
                        :aria-label="'Insert ' + (entry.name || entry.alt || 'uploaded image') + ' into the post'"
                        @click="insertUploadClip(entry)"
                      />
                    </div>
                  </li>
                </ul>
              </div>
            </div>
          </section>
        </div>
      </aside>
    </div>

    <q-dialog v-model="uploadDialogOpen" :persistent="uploadBusy">
      <q-card class="compose-media-dialog">
        <q-card-section class="compose-media-dialog__head">
          <div>
            <div class="home-eyebrow">{{ uploadTarget === 'cover' ? 'Cover image' : 'Post media' }}</div>
            <h2 class="home-panel__title">{{ uploadTarget === 'cover' ? 'Upload a cover image' : 'Upload images' }}</h2>
          </div>
          <q-btn
            flat
            dense
            round
            icon="close"
            aria-label="Close upload dialog"
            title="Close"
            :disable="uploadBusy"
            @click="uploadDialogOpen = false"
          />
        </q-card-section>
        <q-separator />
        <q-card-section class="compose-media-dialog__body">
          <div v-if="!canUpload" class="compose-warning" role="alert">
            <q-icon name="lock" size="16px" aria-hidden="true" />
            <span>Log in with Keychain, SmartLock or HiveAuth to upload images.</span>
          </div>

          <q-file
            :model-value="uploadFiles"
            :multiple="uploadTarget !== 'cover'"
            outlined
            dense
            accept="image/jpeg,image/png,image/gif,image/webp,image/svg+xml,image/avif,image/bmp"
            label="Choose images"
            aria-label="Choose images to upload"
            :disable="uploadBusy"
            @update:model-value="setUploadFiles"
          >
            <template #prepend>
              <q-icon name="cloud_upload" aria-hidden="true" />
            </template>
          </q-file>

          <div v-if="uploadFiles.length" class="compose-upload-alts">
            <div
              v-for="(file, index) in uploadFiles"
              :key="uploadFileKey(file, index)"
              class="compose-upload-alt-row"
            >
              <div class="compose-upload-alt-row__name" :title="file.name">{{ file.name }}</div>
              <q-input
                :model-value="uploadAlts[index]"
                outlined
                dense
                label="Alt text"
                :aria-label="'Alt text for ' + file.name"
                :data-upload-alt-index="index"
                hint="Describe the image for screen readers."
                @update:model-value="setUploadAlt(index, $event)"
                @keyup.enter="uploadSelectedImages"
              />
            </div>
          </div>

          <p class="compose-hint">{{ uploadLimitLabel }}</p>
          <q-toggle :model-value="optimizeImages" label="Optimize images" aria-label="Optimize images" dense @update:model-value="setOptimizeImages" />
          <p class="compose-hint compose-upload-optimize-hint">
            Auto-orients, resizes to fit 2048px, re-encodes without location/EXIF metadata and shows the size change.
            Animated, unsupported or larger results keep the original file.
          </p>
          <q-toggle v-model="centerImages" label="Center uploaded images" aria-label="Center uploaded images" dense />
          <div v-if="uploadItems.length" class="compose-upload-queue">
            <div
              v-for="item in uploadItems"
              :key="item.id"
              class="compose-upload-item"
              :class="'is-' + item.status"
            >
              <div class="compose-upload-item__row">
                <q-icon :name="uploadStatusIcon(item)" size="18px" aria-hidden="true" />
                <div class="compose-upload-item__body">
                  <div class="compose-upload-item__name" :title="item.name">{{ item.name }}</div>
                  <div class="compose-upload-item__meta">
                    <span v-if="item.originalSize || item.size">{{ uploadSizeLabel(item.originalSize || item.size) }}</span>
                    <span>{{ uploadStatusLabel(item) }}</span>
                  </div>
                  <div v-if="item.alt" class="compose-upload-item__alt">Alt: {{ item.alt }}</div>
                  <div v-if="uploadPrepLabel(item)" class="compose-upload-item__prep">{{ uploadPrepLabel(item) }}</div>
                  <q-linear-progress
                    v-if="item.status === 'signing' || item.status === 'uploading'"
                    :value="item.progress / 100"
                    :indeterminate="item.status === 'signing'"
                    size="5px"
                    color="primary"
                    class="compose-upload-item__progress"
                    :aria-label="'Upload progress for ' + item.name"
                  />
                </div>
                <q-btn
                  v-if="canRetryUpload(item)"
                  flat
                  dense
                  no-caps
                  icon="refresh"
                  label="Retry"
                  @click="retryUploadItem(item)"
                />
                <q-btn
                  v-if="item.status === 'queued'"
                  flat
                  dense
                  round
                  icon="close"
                  :aria-label="'Remove ' + item.name + ' from the upload queue'"
                  title="Remove"
                  @click="removeUploadItem(item)"
                />
              </div>
              <div v-if="item.error" class="compose-upload-error" role="alert">
                <q-icon name="error_outline" size="16px" aria-hidden="true" />
                <span>{{ item.error }}</span>
              </div>
            </div>
          </div>
          <div v-if="uploadSummaryLabel" class="compose-upload-status" role="status">{{ uploadSummaryLabel }}</div>
          <div v-if="uploadError" class="compose-upload-error" role="alert">
            <q-icon name="error_outline" size="16px" aria-hidden="true" />
            <span>{{ uploadError }}</span>
          </div>

          <div class="compose-upload-actions">
            <q-btn
              flat
              no-caps
              :label="uploadBusy ? 'Cancel upload' : 'Cancel'"
              @click="uploadBusy ? cancelUploadRun() : (uploadDialogOpen = false)"
            />
            <q-btn
              v-if="uploadSummary.failed || uploadSummary.cancelled"
              flat
              no-caps
              icon="refresh"
              label="Retry failed"
              :disable="uploadBusy"
              @click="retryFailedUploads"
            />
            <q-btn
              unelevated
              no-caps
              color="primary"
              icon="cloud_upload"
              label="Upload"
              :loading="uploadBusy"
              :disable="!canUpload || !uploadFiles.length || uploadBusy"
              @click="uploadSelectedImages"
            />
          </div>
        </q-card-section>
      </q-card>
    </q-dialog>

    <q-dialog v-model="coverDialogOpen">
      <q-card class="compose-media-dialog">
        <q-card-section class="compose-media-dialog__head">
          <div>
            <div class="home-eyebrow">Presentation</div>
            <h2 class="home-panel__title">Choose a cover image</h2>
          </div>
          <q-btn flat dense round icon="close" aria-label="Close cover dialog" title="Close" @click="coverDialogOpen = false" />
        </q-card-section>
        <q-separator />
        <q-card-section class="compose-media-dialog__body">
          <p class="compose-hint compose-hint--top">
            The first body image is used by default. Choose another image for cards, link previews and the portfolio.
          </p>
          <div v-if="coverCandidates.length" class="compose-media-grid">
            <button
              v-for="candidate in coverCandidates"
              :key="candidate.url"
              type="button"
              class="compose-media-tile"
              :class="{ 'is-selected': coverImage === candidate.url }"
              @click="setCover(candidate)"
            >
              <img :src="candidate.url" :alt="candidate.alt || 'Cover candidate'" loading="lazy" />
              <span>{{ coverImage === candidate.url ? 'Current cover' : 'Use as cover' }}</span>
            </button>
          </div>
          <div v-else class="compose-empty-line">
            <q-icon name="image_not_supported" size="17px" aria-hidden="true" />
            <span>No images yet. Upload one first.</span>
          </div>
          <div class="compose-inline-actions">
            <q-btn outline no-caps color="primary" icon="cloud_upload" label="Upload cover" @click="openCoverUpload" />
            <q-btn v-if="coverIsCustom" flat no-caps icon="undo" label="Use first body image" @click="resetCover" />
          </div>
        </q-card-section>
      </q-card>
    </q-dialog>

    <q-dialog v-model="settingsOpen">
      <q-card class="compose-settings">
        <q-card-section class="compose-media-dialog__head">
          <div>
            <div class="home-eyebrow">Editor</div>
            <h2 class="home-panel__title">Editor settings</h2>
          </div>
          <q-btn flat dense round icon="close" aria-label="Close editor settings" title="Close" @click="settingsOpen = false" />
        </q-card-section>
        <q-separator />
        <q-card-section class="compose-settings__body">
          <div class="compose-setting-row">
            <div>
              <div class="compose-setting__label">Autosave drafts</div>
              <div class="compose-setting__hint">Save locally as you type. When this is off, use Save, and leaving the page asks first. The current draft is saved once when you turn autosave off.</div>
            </div>
            <q-toggle v-model="autosaveEnabled" aria-label="Autosave drafts" dense />
          </div>
          <div class="compose-setting-row">
            <div>
              <div class="compose-setting__label">Source mode</div>
              <div class="compose-setting__hint">Markdown is the default. HTML edits the raw source directly.</div>
            </div>
            <q-btn-toggle
              v-model="sourceMode"
              no-caps
              unelevated
              toggle-color="primary"
              :options="sourceOptions"
              aria-label="Editor source mode"
            />
          </div>
          <div class="compose-setting-row">
            <div>
              <div class="compose-setting__label">Convert Hive links</div>
              <div class="compose-setting__hint">Pasted links from Hive blog frontends such as peakd.com, ecency.com and hive.blog become frontend-agnostic relative paths like /@author/permlink.</div>
            </div>
            <q-toggle v-model="convertHiveLinks" aria-label="Convert Hive links" dense />
          </div>
          <div class="compose-setting-row">
            <div>
              <div class="compose-setting__label">Optimize images</div>
              <div class="compose-setting__hint">Resize and re-encode JPEG, PNG, WebP and BMP uploads up to 2048px and strip EXIF data. Animated, unsupported or larger results keep the original file.</div>
            </div>
            <q-toggle :model-value="optimizeImages" aria-label="Optimize images" dense @update:model-value="setOptimizeImages" />
          </div>
          <div class="compose-setting-row">
            <div>
              <div class="compose-setting__label">Auto-update preview</div>
              <div class="compose-setting__hint">Render the preview as you type. Turn it off for very long posts.</div>
            </div>
            <q-toggle v-model="autoUpdatePreview" aria-label="Auto-update preview" dense />
          </div>
          <div class="compose-setting-row">
            <div>
              <div class="compose-setting__label">Preview embeds</div>
              <div class="compose-setting__hint">Show click-to-load video and audio players in the preview.</div>
            </div>
            <q-toggle v-model="previewEmbeds" aria-label="Preview embeds" dense />
          </div>
          <div class="compose-setting-row">
            <div>
              <div class="compose-setting__label">Top-down preview</div>
              <div class="compose-setting__hint">In Split view, put the preview above the editor.</div>
            </div>
            <q-toggle v-model="topDownPreview" aria-label="Top-down preview" dense />
          </div>
          <div class="compose-setting-row">
            <div>
              <div class="compose-setting__label">Center uploaded images</div>
              <div class="compose-setting__hint">Wrap newly inserted images in a centered block.</div>
            </div>
            <q-toggle v-model="centerImages" aria-label="Center uploaded images" dense />
          </div>
          <div class="compose-setting-row">
            <div>
              <div class="compose-setting__label">Fullscreen editor</div>
              <div class="compose-setting__hint">Hide the publishing sidebar while you write.</div>
            </div>
            <q-toggle v-model="fullscreenEditor" aria-label="Fullscreen editor" dense />
          </div>
          <div class="compose-settings__actions">
            <q-btn flat no-caps icon="content_paste" label="Snippets" @click="settingsOpen = false; openSnippets()" />
            <q-btn flat no-caps icon="dashboard_customize" label="Templates" @click="settingsOpen = false; openTemplates()" />
            <q-btn flat no-caps icon="content_copy" label="Copy Markdown" @click="copyDraft" />
            <q-btn flat no-caps icon="refresh" label="Refresh preview" @click="refreshPreview" />
            <q-btn flat no-caps icon="help_outline" label="Markdown help" @click="openEditorHelp" />
          </div>
        </q-card-section>
      </q-card>
    </q-dialog>

    <q-dialog v-model="helpOpen">
      <q-card class="compose-settings compose-help">
        <q-card-section class="compose-media-dialog__head">
          <div>
            <div class="home-eyebrow">Reference</div>
            <h2 class="home-panel__title">Markdown help</h2>
          </div>
          <q-btn flat dense round icon="close" aria-label="Close markdown help" title="Close" @click="helpOpen = false" />
        </q-card-section>
        <q-separator />
        <q-card-section class="compose-help__body">
          <dl class="compose-help__list">
            <div><dt><code>**bold**</code></dt><dd>Bold text</dd></div>
            <div><dt><code>*italic*</code></dt><dd>Italic text</dd></div>
            <div><dt><code>~~struck~~</code></dt><dd>Strikethrough</dd></div>
            <div><dt><code># Heading</code></dt><dd>Heading levels 1 to 3 use one to three hashes</dd></div>
            <div><dt><code>- item</code></dt><dd>Bullet list; use <code>1.</code> for numbered lists</dd></div>
            <div><dt><code>- [ ] task</code></dt><dd>Task list item</dd></div>
            <div><dt><code>[label](url)</code></dt><dd>Link</dd></div>
            <div><dt><code>![alt](url)</code></dt><dd>Image with alternative text</dd></div>
            <div><dt><code>&gt; quote</code></dt><dd>Block quote</dd></div>
            <div><dt><code>`code`</code></dt><dd>Inline code; use three backticks for a block</dd></div>
            <div><dt><code>---</code></dt><dd>Divider</dd></div>
            <div><dt><code>&lt;center&gt;…&lt;/center&gt;</code></dt><dd>Centered image or short block</dd></div>
          </dl>
          <p class="compose-hint">
            Keyboard: Ctrl/⌘ B bold, I italic, U underline, K link, Shift+X strikethrough,
            Alt+1/2/3 headings, Tab indent, Shift+Tab outdent, Ctrl+Enter publish.
          </p>
        </q-card-section>
      </q-card>
    </q-dialog>

    <q-dialog v-model="topicsOrderOpen">
      <q-card class="compose-topics-order">
        <q-card-section class="compose-media-dialog__head">
          <div>
            <div class="home-eyebrow">Discovery</div>
            <h2 class="home-panel__title">Topic order</h2>
          </div>
          <q-btn flat dense round icon="close" aria-label="Close topic order" title="Close" @click="topicsOrderOpen = false" />
        </q-card-section>
        <q-separator />
        <q-card-section class="compose-topics-order__body">
          <p class="compose-hint compose-hint--top">
            The first five topics are the primary discovery tags. Drag a row or use the arrows to reorder.
          </p>
          <div class="compose-topics-order__list">
            <div
              v-for="(tag, index) in draft.tags"
              :key="tag"
              class="compose-topics-order__row"
              :class="{
                'is-dragging': dragTagIndex === index,
                'is-drop-target': dragTagOver === index && dragTagIndex !== null && dragTagIndex !== index
              }"
              draggable="true"
              @dragstart="startTagDrag(index, $event)"
              @dragover.prevent="overTagDrag(index)"
              @drop.prevent="dropTag(index)"
              @dragend="endTagDrag"
            >
              <q-icon name="drag_indicator" size="16px" class="compose-topics-order__grip" aria-hidden="true" />
              <span class="compose-topics-order__index">{{ index + 1 }}</span>
              <span class="compose-topics-order__tag">#{{ tag }}</span>
              <span v-if="index < 5" class="compose-pill compose-pill--ok">Primary</span>
              <q-space />
              <q-btn flat dense round size="sm" icon="arrow_upward" :disable="index === 0" :aria-label="'Move ' + tag + ' up'" title="Move up" @click="moveTag(index, -1)" />
              <q-btn flat dense round size="sm" icon="arrow_downward" :disable="index === draft.tags.length - 1" :aria-label="'Move ' + tag + ' down'" title="Move down" @click="moveTag(index, 1)" />
            </div>
          </div>
        </q-card-section>
      </q-card>
    </q-dialog>

    <q-dialog v-model="outlineOpen">
      <q-card class="compose-outline">
        <q-card-section class="compose-media-dialog__head">
          <div>
            <div class="home-eyebrow">Editor</div>
            <h2 class="home-panel__title">Heading outline</h2>
          </div>
          <q-btn flat dense round icon="close" aria-label="Close heading outline" title="Close" @click="outlineOpen = false" />
        </q-card-section>
        <q-separator />
        <q-card-section class="compose-outline__body">
          <p class="compose-hint compose-hint--top">Jump to a heading in the post body.</p>
          <div class="compose-outline__list">
            <button
              v-for="heading in headings"
              :key="heading.index"
              type="button"
              class="compose-outline__item"
              :style="{ paddingLeft: (0.55 + (heading.level - 1) * 0.7) + 'rem' }"
              @click="jumpToHeading(heading)"
            >
              <span class="compose-outline__level">H{{ heading.level }}</span>
              <span class="compose-outline__text">{{ heading.text }}</span>
            </button>
          </div>
        </q-card-section>
      </q-card>
    </q-dialog>

    <q-dialog v-model="emojiOpen">
      <q-card class="compose-emoji">
        <q-card-section class="compose-media-dialog__head">
          <div>
            <div class="home-eyebrow">Editor</div>
            <h2 class="home-panel__title">Insert emoji</h2>
          </div>
          <q-btn flat dense round icon="close" aria-label="Close emoji picker" title="Close" @click="emojiOpen = false" />
        </q-card-section>
        <q-separator />
        <q-card-section class="compose-emoji__body">
          <div v-if="emojiLoading" class="compose-emoji__loading">
            <q-spinner size="22px" aria-label="Loading emoji" />
          </div>
          <template v-else>
            <div v-for="group in emojiGroups" :key="group.id" class="compose-emoji__group">
              <div class="compose-emoji__label">{{ group.label }}</div>
              <div class="compose-emoji__grid">
                <button
                  v-for="item in group.emoji"
                  :key="item.char"
                  type="button"
                  class="compose-emoji__btn"
                  :aria-label="'Insert ' + item.label"
                  :title="item.label"
                  @click="insertEmoji(item.char)"
                >{{ item.char }}</button>
              </div>
            </div>
          </template>
        </q-card-section>
      </q-card>
    </q-dialog>

    <q-dialog v-model="reminderDialogOpen">
      <q-card class="compose-reminder-dialog">
        <q-card-section class="compose-media-dialog__head">
          <div>
            <div class="home-eyebrow">Local reminder</div>
            <h2 class="home-panel__title">Schedule reminder</h2>
          </div>
          <q-btn flat dense round icon="close" aria-label="Close reminder dialog" title="Close" @click="reminderDialogOpen = false" />
        </q-card-section>
        <q-separator />
        <q-card-section class="compose-reminder-dialog__body">
          <q-input
            v-model="reminderValue"
            type="datetime-local"
            outlined
            dense
            label="Remind me at"
            aria-label="Remind me at"
            hint="A local reminder only. This does not schedule or publish the post."
          />
          <p class="compose-hint">
            When the time passes, the composer shows a reminder banner with an Open action.
          </p>
          <div class="compose-reminder-dialog__actions">
            <q-btn flat no-caps label="Cancel" @click="reminderDialogOpen = false" />
            <q-btn v-if="draft.scheduledAt" flat no-caps color="red-4" label="Clear reminder" @click="clearReminderDialog" />
            <q-btn unelevated no-caps color="primary" icon="alarm_add" label="Save reminder" @click="saveReminder" />
          </div>
        </q-card-section>
      </q-card>
    </q-dialog>

    <q-dialog v-model="historyOpen">
      <q-card class="compose-history">
        <q-card-section class="compose-media-dialog__head">
          <div>
            <div class="home-eyebrow">Recovery</div>
            <h2 class="home-panel__title">Draft history</h2>
          </div>
          <q-btn flat dense round icon="close" aria-label="Close draft history" title="Close" @click="historyOpen = false" />
        </q-card-section>
        <q-separator />
        <q-card-section class="compose-history__body">
          <p class="compose-hint compose-hint--top">
            Snapshots are kept when the draft changes and on explicit saves. The last two versions are retained per draft.
          </p>
          <div class="compose-history__actions">
            <q-btn flat no-caps icon="save" label="Save version now" @click="saveVersionNow" />
            <q-btn v-if="draftHistory.length" flat no-caps color="red-4" icon="delete_sweep" label="Clear history" @click="clearCurrentDraftHistory" />
          </div>
          <div v-if="draftHistory.length" class="compose-history__list">
            <div v-for="snapshot in draftHistory" :key="snapshot.id" class="compose-history__item">
              <div class="compose-snippet__body">
                <div class="compose-snippet__name">{{ draftDisplayTitle(snapshot) }}</div>
                <div class="compose-snippet__preview">{{ snapshot.body }}</div>
                <div class="compose-history__time">{{ formatHistoryTime(snapshot.capturedAt) }}</div>
              </div>
              <q-btn flat dense no-caps color="primary" label="Restore" @click="restoreHistory(snapshot)" />
            </div>
          </div>
          <div v-else class="compose-empty-line">
            <q-icon name="history" size="17px" aria-hidden="true" />
            <span>No saved versions yet. Save a version now, or keep editing; one will appear after the next change.</span>
          </div>
        </q-card-section>
      </q-card>
    </q-dialog>

    <q-dialog v-model="snippetsOpen">
      <q-card class="compose-snippets">
        <q-card-section class="compose-media-dialog__head">
          <div>
            <div class="home-eyebrow">Reusable text</div>
            <h2 class="home-panel__title">{{ snippetId ? 'Edit snippet' : 'Snippets' }}</h2>
          </div>
          <q-btn flat dense round icon="close" aria-label="Close snippets" title="Close" @click="snippetsOpen = false" />
        </q-card-section>
        <q-separator />
        <q-card-section class="compose-snippets__body">
          <div class="compose-snippets__form">
            <q-input
              v-model="snippetName"
              outlined
              dense
              label="Snippet name"
              aria-label="Snippet name"
              :maxlength="snippetNameMax"
            />
            <q-input
              v-model="snippetBody"
              type="textarea"
              outlined
              dense
              rows="4"
              label="Snippet text"
              aria-label="Snippet text"
            />
            <div v-if="snippetError" class="compose-upload-error" role="alert">
              <q-icon name="error_outline" size="16px" aria-hidden="true" />
              <span>{{ snippetError }}</span>
            </div>
            <div class="compose-snippets__form-actions">
              <q-btn v-if="snippetId" flat no-caps label="Cancel edit" @click="resetSnippetForm" />
              <q-btn unelevated no-caps color="primary" :icon="snippetId ? 'save' : 'add'" :label="snippetId ? 'Save changes' : 'Save snippet'" @click="saveSnippet" />
            </div>
            <div class="compose-snippets__io">
              <q-btn flat dense no-caps icon="download" label="Export snippets" @click="exportSnippets" />
              <q-btn flat dense no-caps icon="upload_file" label="Import snippets" @click="triggerSnippetImport" />
              <input ref="snippetImportInput" type="file" accept="application/json,.json" class="compose-file-input" aria-label="Import snippets JSON file" @change="onSnippetImportFile" />
            </div>
          </div>

          <div class="compose-snippets__list">
            <div v-if="!snippets.length" class="compose-empty-line">
              <q-icon name="content_paste" size="17px" aria-hidden="true" />
              <span>No snippets yet. Save a signature, a series footer or a reusable intro.</span>
            </div>
            <div v-for="snippet in snippets" :key="snippet.id" class="compose-snippet">
              <div class="compose-snippet__body">
                <div class="compose-snippet__name">{{ snippet.name }}</div>
                <div class="compose-snippet__preview">{{ snippet.body }}</div>
              </div>
              <div class="compose-snippet__actions">
                <q-btn flat dense no-caps color="primary" label="Insert" @click="insertSnippet(snippet)" />
                <q-btn flat dense round icon="edit" :aria-label="'Edit snippet ' + snippet.name" title="Edit snippet" @click="editSnippet(snippet)" />
                <q-btn flat dense round icon="delete_outline" color="red-4" :aria-label="'Delete snippet ' + snippet.name" title="Delete snippet" @click="deleteSnippet(snippet)" />
              </div>
            </div>
          </div>
        </q-card-section>
      </q-card>
    </q-dialog>

    <q-dialog v-model="templatesOpen">
      <q-card class="compose-templates">
        <q-card-section class="compose-media-dialog__head">
          <div>
            <div class="home-eyebrow">Reusable posts</div>
            <h2 class="home-panel__title">Post templates</h2>
          </div>
          <q-btn flat dense round icon="close" aria-label="Close templates" title="Close" @click="templatesOpen = false" />
        </q-card-section>
        <q-separator />
        <q-card-section class="compose-templates__body">
          <div class="compose-template-save">
            <div class="compose-setting__label">Save this draft as a template</div>
            <q-input v-model="templateName" outlined dense label="Template name" aria-label="Template name" :maxlength="templateNameMax" />
            <q-input v-model="templateSummary" outlined dense label="Short summary (optional)" aria-label="Short summary (optional)" :maxlength="200" />
            <div v-if="templateError" class="compose-upload-error" role="alert">
              <q-icon name="error_outline" size="16px" aria-hidden="true" />
              <span>{{ templateError }}</span>
            </div>
            <q-btn unelevated no-caps color="primary" icon="bookmark_add" label="Save current draft" @click="saveCurrentAsTemplate" />
            <div class="compose-snippets__io">
              <q-btn flat dense no-caps icon="download" label="Export templates" @click="exportTemplates" />
              <q-btn flat dense no-caps icon="upload_file" label="Import templates" @click="triggerTemplateImport" />
              <input ref="templateImportInput" type="file" accept="application/json,.json" class="compose-file-input" aria-label="Import templates JSON file" @change="onTemplateImportFile" />
            </div>
          </div>

          <div v-if="templates.length" class="compose-template-group">
            <div class="compose-template-group__title">Your templates</div>
            <div v-for="template in templates" :key="template.id" class="compose-template">
              <div class="compose-snippet__body">
                <div class="compose-snippet__name">{{ template.name }}</div>
                <div class="compose-snippet__preview">{{ template.summary || template.draft.title || 'Saved template' }}</div>
              </div>
              <div class="compose-snippet__actions">
                <q-btn flat dense no-caps color="primary" label="Apply" @click="applyTemplate(template)" />
                <q-btn flat dense round icon="delete_outline" color="red-4" :aria-label="'Delete template ' + template.name" title="Delete template" @click="deleteTemplate(template)" />
              </div>
            </div>
          </div>

          <div class="compose-template-group">
            <div class="compose-template-group__title">Starter templates</div>
            <div v-for="template in starterTemplates" :key="template.id" class="compose-template">
              <div class="compose-snippet__body">
                <div class="compose-snippet__name">{{ template.name }}</div>
                <div class="compose-snippet__preview">{{ template.summary }}</div>
              </div>
              <div class="compose-snippet__actions">
                <q-btn flat dense no-caps color="primary" label="Apply" @click="applyTemplate(template)" />
              </div>
            </div>
          </div>
        </q-card-section>
      </q-card>
    </q-dialog>

    <q-dialog v-model="publishedOpen">
      <q-card class="compose-published">
        <q-card-section class="compose-media-dialog__head">
          <div>
            <div class="home-eyebrow">Action queue</div>
            <h2 class="home-panel__title">{{ publishedInfo?.editing ? 'Edit queued' : 'Post queued' }}</h2>
          </div>
          <q-btn flat dense round icon="close" aria-label="Close queued post panel" title="Close" @click="publishedOpen = false" />
        </q-card-section>
        <q-separator />
        <q-card-section class="compose-published__body">
          <p class="compose-published__text">
            <template v-if="publishedReceipt?.status === 'sent'">
              The action was sent. The link works once the network indexes the block.
            </template>
            <template v-else-if="publishedReceipt?.status === 'failed'">
              The action failed in the signing queue. Nothing was published.
            </template>
            <template v-else-if="publishedReceipt?.status === 'cancelled'">
              Signing was cancelled or the action left the queue. Nothing was published.
            </template>
            <template v-else-if="publishedReceipt?.status === 'sending'">
              The action is being broadcast now. Nothing is published until the send confirms.
            </template>
            <template v-else>
              The action is in the signing queue. Nothing is published until you sign it with your posting key.
            </template>
          </p>
          <div v-if="publishedReceipt" class="compose-receipt" :class="'is-' + publishedReceipt.status" role="status">
            <div class="compose-receipt__head">
              <q-icon :name="receiptStatusIcon(publishedReceipt.status)" size="18px" aria-hidden="true" />
              <strong>Publish receipt</strong>
              <span class="compose-receipt__status">{{ receiptStatusLabel(publishedReceipt) }}</span>
            </div>
            <p v-if="publishedReceipt.error" class="compose-receipt__error" role="alert">{{ publishedReceipt.error }}</p>
            <p class="compose-receipt__meta">{{ receiptSummary(publishedReceipt) }}</p>
            <p v-if="receiptCompanionLabel(publishedReceipt)" class="compose-hint">{{ receiptCompanionLabel(publishedReceipt) }}</p>
            <div class="compose-receipt__actions">
              <q-btn v-if="receiptCanRequeue(publishedReceipt)" flat dense no-caps color="primary" icon="replay" label="Re-queue" @click="requeueReceipt(publishedReceipt)" />
              <q-btn v-if="receiptCanRetryInQueue(publishedReceipt)" flat dense no-caps color="primary" icon="playlist_add_check" label="Retry in signing queue" @click="openSigningQueue" />
              <q-btn v-if="receiptCanRestore(publishedReceipt)" flat dense no-caps color="primary" icon="restore" label="Restore draft" @click="restoreReceiptDraft(publishedReceipt)" />
              <q-btn flat dense no-caps label="Dismiss receipt" @click="dismissReceipt(publishedReceipt)" />
            </div>
          </div>
          <p v-if="publishedInfo" class="compose-published__link">
            <a :href="publishedInfo.url" target="_blank" rel="noopener noreferrer">{{ publishedInfo.url }}</a>
          </p>
          <p v-if="publishedInfo?.alsoReblog" class="compose-hint">
            The same signed transaction also reblogs the post to your blog.
          </p>
          <p v-if="publishedInfo?.companions" class="compose-hint">
            The members-only payload travels in {{ publishedInfo.companions }} companion comment{{ publishedInfo.companions === 1 ? '' : 's' }} queued after the post.
          </p>
          <p class="compose-hint">
            The link starts working after the queued action is signed and broadcast. The local draft stays saved until the receipt confirms it was sent.
          </p>
          <div class="compose-published__actions">
            <q-btn flat no-caps icon="content_copy" label="Copy link" @click="copyPublishedLink" />
            <q-btn flat no-caps icon="edit_note" label="Write another" @click="publishedOpen = false; startNewDraft()" />
            <q-btn unelevated no-caps color="primary" icon="playlist_add_check" label="Open signing queue" @click="openSigningQueue" />
          </div>
        </q-card-section>
      </q-card>
    </q-dialog>

    <q-dialog v-model="reviewOpen">
      <q-card class="compose-review">
        <q-card-section class="compose-media-dialog__head">
          <div>
            <div class="home-eyebrow">Review</div>
            <h2 class="home-panel__title">{{ isEditing ? 'Ready to save this edit?' : 'Ready to publish?' }}</h2>
          </div>
          <q-btn flat dense round icon="close" aria-label="Close review dialog" title="Close" @click="reviewOpen = false" />
        </q-card-section>
        <q-separator />
        <q-card-section class="compose-review__body">
          <dl class="compose-review__list">
            <div v-for="row in reviewSummary" :key="row.label" class="compose-review__row">
              <dt>{{ row.label }}</dt>
              <dd>{{ row.value }}</dd>
            </div>
          </dl>
          <p class="compose-hint">
            Your {{ isEditing ? 'edit' : 'post' }} goes into the signing queue. Nothing is
            published until you approve it in your wallet.
          </p>
          <details v-if="isEditing && editDiff" class="compose-review__diff" :open="editDiff.changed">
            <summary>
              <span>Changes since published</span>
              <span class="compose-review__diff-summary">{{ editDiffSummary }}</span>
            </summary>
            <p v-if="!editDiff.changed" class="compose-hint">
              The title and body match the published version.
            </p>
            <template v-else>
              <template v-if="editDiff.titleChanged">
                <div class="compose-review__diff-label">Title</div>
                <div class="rev-diff__lines">
                  <div
                    v-for="(line, index) in editDiff.title.lines"
                    :key="'title-' + index"
                    class="rev-diff__line"
                    :class="'rev-diff__line--' + line.op"
                  >
                    <span class="rev-diff__mark" aria-hidden="true">{{ line.op === 'add' ? '+' : line.op === 'remove' ? '−' : ' ' }}</span>
                    <code class="rev-diff__text">{{ line.text || ' ' }}</code>
                  </div>
                </div>
              </template>
              <div v-if="editDiff.body.lines.length" class="compose-review__diff-label">Body</div>
              <div v-if="editDiff.body.lines.length" class="rev-diff__lines">
                <template v-for="(line, index) in editDiff.body.lines" :key="'body-' + index">
                  <div v-if="line.op === 'gap'" class="rev-diff__gap">… {{ line.count }} unchanged line{{ line.count === 1 ? '' : 's' }} skipped …</div>
                  <div v-else class="rev-diff__line" :class="'rev-diff__line--' + line.op">
                    <span class="rev-diff__mark" aria-hidden="true">{{ line.op === 'add' ? '+' : line.op === 'remove' ? '−' : ' ' }}</span>
                    <code class="rev-diff__text">{{ line.text || ' ' }}</code>
                  </div>
                </template>
              </div>
            </template>
          </details>
          <q-expansion-item
            icon="data_object"
            label="Raw json_metadata"
            :caption="vaultDraft.enabled ? 'Header metadata; the encrypted payload is added when you queue' : 'Exactly what the queue item will carry'"
            dense-toggle
            class="compose-review__metadata"
          >
            <pre class="compose-review__json" tabindex="0">{{ metadataPreview }}</pre>
            <div class="compose-review__metadata-actions">
              <span class="compose-hint">
                Keys written by another client are preserved on edit.
              </span>
              <q-btn flat dense no-caps icon="content_copy" label="Copy JSON" @click="copyMetadataPreview" />
            </div>
          </q-expansion-item>
        </q-card-section>
        <q-card-actions align="right" class="compose-review__actions">
          <q-btn flat no-caps label="Back" @click="reviewOpen = false" />
          <q-btn
            unelevated
            no-caps
            color="primary"
            icon="send"
            :label="isEditing ? 'Add edit to queue' : 'Add to signing queue'"
            @click="confirmPublish"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="sharePrefillOpen" persistent>
      <q-card class="compose-review compose-share-prefill">
        <q-card-section class="compose-media-dialog__head">
          <div>
            <div class="home-eyebrow">Shared content</div>
            <h2 class="home-panel__title">Review shared prefill</h2>
          </div>
          <q-btn flat dense round icon="close" aria-label="Discard shared prefill" title="Discard" @click="discardSharePrefill" />
        </q-card-section>
        <q-separator />
        <q-card-section class="compose-review__body">
          <p class="compose-hint">
            Shared content becomes a local draft for review. It is never published or queued automatically.
          </p>
          <ul v-if="sharePrefill?.errors?.length" class="compose-share-prefill__errors" role="alert">
            <li v-for="(message, index) in sharePrefill.errors" :key="index">{{ message }}</li>
          </ul>
          <div v-for="(item, index) in sharePrefill?.items || []" :key="index" class="compose-share-prefill__item">
            <div class="compose-share-prefill__source">{{ item.sourceLabel || item.fileName || 'Shared content' }}</div>
            <div class="compose-share-prefill__field">
              <span>Title</span>
              <strong>{{ item.title || 'Untitled draft' }}</strong>
            </div>
            <div class="compose-share-prefill__field">
              <span>Body</span>
              <pre class="compose-share-prefill__body" tabindex="0">{{ item.body || '(empty body)' }}</pre>
            </div>
          </div>
        </q-card-section>
        <q-card-actions align="right" class="compose-review__actions">
          <q-btn flat no-caps label="Discard" @click="discardSharePrefill" />
          <q-btn
            unelevated
            no-caps
            color="primary"
            icon="note_add"
            :label="(sharePrefill?.items?.length || 0) === 1 ? 'Create draft' : 'Create ' + (sharePrefill?.items?.length || 0) + ' drafts'"
            :disable="!sharePrefill?.items?.length"
            @click="acceptSharePrefill"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="vaultPreviewOpen">
      <q-card class="compose-review compose-vault-preview">
        <q-card-section class="compose-media-dialog__head">
          <div>
            <div class="home-eyebrow">Paid post</div>
            <h2 class="home-panel__title">What members will see</h2>
          </div>
          <q-btn flat dense round icon="close" aria-label="Close members-only preview" title="Close" @click="vaultPreviewOpen = false" />
        </q-card-section>
        <q-separator />
        <q-card-section class="compose-review__body">
          <p class="compose-hint">
            This preview is generated locally with your unlocked content key.
            Nothing has been published.
          </p>
          <div v-if="vaultPreviewBody.trim()" class="postbody compose-vault-preview__body">
            <render :input="vaultPreviewBody" />
          </div>
          <p v-else class="compose-hint">No paid text to preview yet.</p>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Close" @click="vaultPreviewOpen = false" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="leavePromptOpen" persistent @before-hide="cancelLeavePrompt">
      <q-card class="compose-confirm">
        <q-card-section>
          <div class="home-eyebrow">Draft</div>
          <h2 class="home-panel__title">Unsaved changes</h2>
          <p class="compose-confirm__text">
            <template v-if="draft">“{{ draftDisplayTitle(draft) }}”</template>
            <template v-else>This draft</template>
            has changes that are not saved in this browser.
          </p>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Stay" @click="resolveLeave('stay')" />
          <q-btn flat no-caps color="negative" label="Leave without saving" @click="resolveLeave('discard')" />
          <q-btn flat no-caps color="primary" icon="save" label="Save and leave" @click="resolveLeave('save')" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="renameOpen">
      <q-card class="compose-confirm">
        <q-card-section>
          <div class="home-eyebrow">Draft</div>
          <h2 class="home-panel__title">Rename draft</h2>
          <p class="compose-confirm__text">
            The title is stored with the local draft and becomes the post title when you publish or queue it.
          </p>
          <q-input
            v-model="renameTitle"
            outlined
            dense
            autofocus
            label="Draft title"
            aria-label="Draft title"
            :maxlength="255"
            @keyup.enter="confirmRename"
          />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" @click="renameOpen = false" />
          <q-btn flat no-caps color="primary" icon="save" label="Save title" @click="confirmRename" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="discardOpen">
      <q-card class="compose-confirm">
        <q-card-section>
          <div class="home-eyebrow">Draft</div>
          <h2 class="home-panel__title">Discard this draft?</h2>
          <p class="compose-confirm__text">
            <template v-if="discardTarget">“{{ draftDisplayTitle(discardTarget) }}”</template>
            <template v-else>This draft</template>
            will be removed from this browser. Export a copy first if you may need it.
          </p>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" @click="discardOpen = false" />
          <q-btn unelevated no-caps color="negative" icon="delete_forever" label="Discard" @click="confirmDiscard" />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-page>
</template>

<style scoped>
.compose-page {
  width: min(1240px, 100%);
  margin: 0 auto;
  padding: var(--space-4) var(--space-3) var(--space-6);
}

.compose-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
  margin-bottom: var(--space-4);
}

.compose-header__intro .page-intro {
  margin: var(--space-2) 0 0;
}

.compose-header__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.compose-save {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.2rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}

.compose-save--saved {
  color: var(--c-positive);
}

.compose-save--dirty {
  color: var(--c-warning);
}

.compose-save--error {
  color: var(--c-negative);
}

.compose-notice {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: var(--space-4);
  padding: 0.6rem 0.85rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 35%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-warning) 8%, transparent);
  color: var(--c-warning-soft);
  font-size: var(--fs-xs);
}

.compose-reminder {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  flex-wrap: wrap;
  margin-bottom: var(--space-4);
  padding: 0.55rem 0.85rem;
  border: 1px solid color-mix(in srgb, var(--c-link) 35%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-link) 8%, transparent);
  color: var(--c-link-hover);
  font-size: var(--fs-xs);
}

.compose-reminder__body {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  flex: 1;
  min-width: 180px;
}

.compose-reminder__body strong {
  color: var(--c-text);
  font-size: var(--fs-xs);
}

.compose-reminder__body span {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}

.compose-reminder__actions {
  display: flex;
  align-items: center;
  gap: 0.15rem;
}

.compose-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 350px;
  gap: var(--space-4);
  align-items: start;
}

.compose-main,
.compose-panel {
  min-width: 0;
}

.compose-main {
  position: sticky;
  top: calc(var(--space-4) + 50px);
}

.compose-main__heading {
  min-width: 0;
}

.compose-main__heading .home-panel__title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* White on the light primary blue fails WCAG AA at button-label size. */
.compose-main :deep(.q-btn-group .bg-primary.text-white),
.compose-main :deep(.q-btn-group .bg-primary.text-white .q-btn__content),
.compose-main :deep(.q-btn-group .bg-primary.text-white .block) {
  background: var(--c-mode-toggle-bg) !important;
  color: var(--c-mode-toggle-text) !important;
}

.compose-editor {
  padding: 0.8rem 1rem 0.6rem;
}

.compose-main__head {
  justify-content: flex-end;
  padding-top: 0.5rem;
  padding-bottom: 0.5rem;
}

.compose-main__actions {
  margin-left: auto;
}

.compose-title :deep(.q-field__control) {
  min-height: 52px;
}

.compose-title :deep(.q-field__native) {
  padding: 0.15rem 0;
  font-size: var(--fs-2xl);
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.01em;
}

.compose-title :deep(.q-field__label) {
  font-size: var(--fs-sm);
}

/* A title reads as writing, not as a form field: a single hairline rule. */
.compose-title :deep(.q-field__control:before) {
  border: 0;
  border-bottom: 1px solid var(--border-subtle);
  border-radius: 0;
}

.compose-title :deep(.q-field__control:hover:before) {
  border-bottom-color: var(--border-strong);
}

.compose-title :deep(.q-field__control:after) {
  border: 0;
  border-bottom: 2px solid var(--c-link);
  border-radius: 0;
  opacity: 0;
}

.compose-title :deep(.q-field--focused .q-field__control:after) {
  opacity: 1;
}

.compose-permlink-disclosure {
  margin-top: 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.compose-permlink-disclosure summary {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.35rem 0.55rem;
  color: var(--c-text-faint);
  cursor: pointer;
  font-size: var(--fs-2xs);
  list-style: none;
}

.compose-permlink-disclosure summary::-webkit-details-marker {
  display: none;
}

.compose-permlink-disclosure summary:hover,
.compose-permlink-disclosure summary:focus-visible {
  color: var(--c-text-subtle);
}

.compose-permlink-disclosure__url {
  min-width: 0;
  overflow: hidden;
  font-family: var(--font-mono);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.compose-permlink-disclosure__action {
  margin-left: auto;
  color: var(--c-link);
  white-space: nowrap;
}

.compose-permlink-disclosure__chevron {
  transition: transform 0.15s ease;
}

.compose-permlink-disclosure[open] .compose-permlink-disclosure__chevron {
  transform: rotate(180deg);
}

.compose-permlink-disclosure .compose-permlink {
  margin: 0 0.55rem 0.55rem;
}

.compose-permlink {
  margin-top: 0.35rem;
}

.compose-permlink :deep(.q-field__prefix) {
  color: var(--c-text-faint);
}

.compose-permlink-locked {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
  margin-top: 0.35rem;
  padding: 0.4rem 0.6rem;
  border: 1px dashed color-mix(in srgb, var(--c-link) 26%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-link) 4%, transparent);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.compose-permlink-locked .compose-hint {
  margin: 0;
}

.compose-permlink-locked__url {
  font-family: var(--font-mono);
  word-break: break-all;
}

.compose-comment-notice {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.45rem 0.6rem;
  border: 1px solid color-mix(in srgb, var(--c-link) 28%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-link) 6%, transparent);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.compose-vault__edit-notice {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin: 0 0 0.65rem;
  padding: 0.5rem 0.7rem;
  border: 1px solid color-mix(in srgb, var(--c-link) 28%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-link) 6%, transparent);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.compose-vault__edit-notice span {
  flex: 1 1 14rem;
}

.compose-write {
  margin-top: 0.65rem;
}

.compose-editor-panes--split {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 0.75rem;
}

.compose-editor-panes--split .compose-write,
.compose-editor-panes--split .compose-preview {
  min-width: 0;
}

.compose-editor-panes--split .compose-textarea,
.compose-editor-panes--split .compose-preview {
  min-height: 520px;
}

.compose-editor-panes--top-down {
  display: flex;
  flex-direction: column;
}

.compose-editor-panes--top-down .compose-preview {
  order: -1;
}

.compose-source-mode {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  margin-top: 0.65rem;
  padding: 0.45rem 0.6rem;
  border: 1px solid color-mix(in srgb, var(--c-link) 28%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-link) 6%, transparent);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.compose-preview__notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-bottom: 0.55rem;
  padding: 0.3rem 0.45rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 28%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-warning) 6%, transparent);
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
}

.compose-editor-wrap {
  position: relative;
  border-radius: 0 0 var(--radius-sm) var(--radius-sm);
  background: var(--c-drawer);
}

.compose-highlight-layer {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden auto;
  border-radius: 0 0 var(--radius-sm) var(--radius-sm);
  pointer-events: none;
}

.compose-highlight-inner {
  box-sizing: border-box;
  padding: 0.8rem 0.9rem;
  border: 1px solid transparent;
  border-top: 0;
  color: transparent;
  font: inherit;
  font-size: var(--fs-base);
  line-height: 1.65;
  tab-size: 2;
  white-space: pre-wrap;
  overflow-wrap: break-word;
}

.compose-highlight {
  border-radius: 2px;
  background: color-mix(in srgb, var(--c-warning) 22%, transparent);
  box-shadow: inset 0 -2px 0 color-mix(in srgb, var(--c-warning) 70%, transparent);
}

.compose-highlight--spelling {
  background: color-mix(in srgb, var(--c-negative) 16%, transparent);
  box-shadow: inset 0 -2px 0 color-mix(in srgb, var(--c-negative) 65%, transparent);
}

.compose-highlight.is-active {
  background: color-mix(in srgb, var(--c-warning) 34%, transparent);
  box-shadow: inset 0 -2px 0 var(--c-warning);
}

.compose-dictation-ghost {
  color: color-mix(in srgb, var(--c-link) 65%, transparent);
}

.compose-drop-hint {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  border: 2px dashed color-mix(in srgb, var(--c-link) 70%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-bg-deep) 88%, transparent);
  color: var(--c-link-hover);
  font-size: var(--fs-sm);
  font-weight: 600;
  pointer-events: none;
}

.compose-textarea--drag {
  border-color: color-mix(in srgb, var(--c-link) 70%, transparent);
}

.compose-toolbar__count {
  flex: none;
  padding: 0 0.35rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.compose-textarea {
  position: relative;
  z-index: 1;
  display: block;
  width: 100%;
  min-height: 430px;
  max-height: 62vh;
  resize: vertical;
  padding: 0.8rem 0.9rem;
  border: 1px solid var(--border-subtle);
  border-top: 0;
  border-radius: 0 0 var(--radius-sm) var(--radius-sm);
  background: transparent;
  color: var(--c-text);
  font: inherit;
  font-size: var(--fs-base);
  line-height: 1.65;
  tab-size: 2;
}

.compose-textarea:focus {
  outline: 2px solid color-mix(in srgb, var(--c-link) 60%, transparent);
  outline-offset: -1px;
}

.compose-preview {
  min-height: 430px;
  margin-top: 0.65rem;
  padding: 0.9rem 1rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
  overflow-wrap: anywhere;
}

.compose-preview__title {
  margin: 0 0 0.6rem;
  font-size: var(--fs-lg);
  line-height: 1.3;
}

.compose-preview__empty {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
}

.compose-editor__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 1rem;
  flex-wrap: wrap;
  padding: 0.55rem 1rem 0.7rem;
  border-top: 1px solid var(--border-subtle);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.compose-guidance {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}

.compose-guidance--good {
  color: var(--c-positive);
}

.compose-guidance--short,
.compose-guidance--long {
  color: var(--c-warning);
}

.compose-guidance--too-long {
  color: var(--c-negative);
}

.compose-meta {
  font-variant-numeric: tabular-nums;
}

.compose-side {
  position: sticky;
  top: calc(var(--space-4) + 50px);
  align-self: start;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  max-height: calc(100vh - var(--space-4) - 60px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-right: 2px;
  min-width: 0;
  scrollbar-gutter: stable;
  scrollbar-width: thin;
}

.compose-side__tabs {
  position: sticky;
  top: 0;
  z-index: 3;
  flex: none;
  padding: 0.2rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: var(--c-drawer);
}

.compose-side__tabs :deep(.q-btn-group) {
  width: 100%;
}

.compose-side__tabs :deep(.q-btn) {
  flex: 1;
  min-height: 38px;
}

.compose-side__tabs :deep(.q-btn-group .bg-primary.text-white),
.compose-side__tabs :deep(.q-btn-group .bg-primary.text-white .q-btn__content),
.compose-side__tabs :deep(.q-btn-group .bg-primary.text-white .block) {
  background: var(--c-mode-toggle-bg) !important;
  color: var(--c-mode-toggle-text) !important;
}

.compose-side__pane {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.compose-panel .home-panel__body {
  padding: 0.75rem 0.9rem 0.85rem;
}

.compose-pill {
  padding: 0.1rem 0.45rem;
  border-radius: var(--radius-pill);
  font-size: var(--fs-2xs);
  font-weight: 600;
  white-space: nowrap;
}

.compose-pill--ok {
  background: color-mix(in srgb, var(--c-positive) 14%, transparent);
  color: var(--c-positive);
}

.compose-pill--error {
  background: color-mix(in srgb, var(--c-negative) 14%, transparent);
  color: var(--c-negative);
}

.compose-pill--muted {
  background: color-mix(in srgb, var(--c-text) 6%, transparent);
  color: var(--c-text-muted);
}

.compose-checklist {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0 0 0.8rem;
  padding: 0;
  list-style: none;
}

.compose-checklist__item {
  display: flex;
  align-items: flex-start;
  gap: 0.45rem;
  color: var(--c-text-subtle);
}

.compose-checklist__item.is-ok .q-icon {
  color: var(--c-positive);
}

.compose-checklist__item.is-warn .q-icon {
  color: var(--c-warning);
}

.compose-checklist__item.is-error .q-icon {
  color: var(--c-negative);
}

.compose-checklist__body {
  min-width: 0;
}

.compose-checklist__label {
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  font-weight: 600;
  line-height: 1.35;
}

.compose-checklist__detail {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.compose-checklist__dismiss {
  min-height: 20px;
  margin: 0.15rem 0 0 -0.35rem;
  padding: 0 0.35rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.compose-checklist__dismiss:hover,
.compose-checklist__dismiss:focus-visible {
  color: var(--c-link-hover);
}

.compose-checklist__restore {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  margin: -0.35rem 0 0.7rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.compose-publish {
  width: 100%;
}

.compose-publish__hint {
  margin: 0.45rem 0 0;
  text-align: center;
}

.compose-checklist__status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin: 0.85rem 0 0.4rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
}

.compose-checklist__status-issues {
  color: var(--c-warning);
  font-weight: 600;
}

.compose-checklist__clear {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0.6rem 0 0.8rem;
  color: var(--c-positive);
  font-size: var(--fs-xs);
}

.compose-checklist__passed {
  margin-top: 0.35rem;
}

.compose-checklist__passed summary {
  color: var(--c-link);
  cursor: pointer;
  font-size: var(--fs-xs);
  font-weight: 600;
}

.compose-checklist__passed[open] summary {
  margin-bottom: 0.45rem;
}

.compose-checklist--passed {
  gap: 0.35rem;
  margin: 0 0 0.7rem;
}

.compose-checklist--passed .compose-checklist__label {
  font-weight: 500;
}

.compose-reminder-action {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  margin-bottom: 0.55rem;
}

.compose-reminder-action__btn {
  width: 100%;
}

.compose-reminder-action .compose-hint {
  margin: 0;
}

.compose-hint {
  margin: 0.55rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.compose-hint--top {
  margin: 0 0 0.1rem;
}

.compose-vault__mode {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  margin-bottom: 0.35rem;
}

.compose-vault__mode .q-btn {
  width: 100%;
}

.compose-vault__lead {
  margin: 0 0 0.6rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.compose-vault__setup {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.55rem;
}

.compose-vault__split {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.45rem;
  margin: 0.5rem 0 0.2rem;
}

.compose-vault__split-part {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  padding: 0.5rem 0.6rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-md);
  background: var(--c-surface-2);
}

.compose-vault__split-part--paid {
  border-color: color-mix(in srgb, var(--c-primary) 34%, var(--c-border));
  background: color-mix(in srgb, var(--c-primary) 7%, var(--c-surface-2));
}

.compose-vault__split-label {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.compose-vault__split-count {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.compose-vault__lock-actions {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.35rem;
  margin-top: 0.55rem;
}

.compose-vault__status {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin-top: 0.5rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.compose-vault__unlock {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin-top: 0.45rem;
}

.compose-vault__size {
  display: flex;
  align-items: flex-start;
  gap: 0.3rem;
  margin-top: 0.55rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.compose-vault__size.is-ok .q-icon {
  color: var(--c-positive);
}

.compose-vault__size.is-warn .q-icon {
  color: var(--c-warning);
}

.compose-vault__size.is-error {
  color: var(--c-negative);
}

.compose-vault__size.is-error .q-icon {
  color: var(--c-negative);
}

.compose-vault__warning {
  margin: 0.55rem 0 0;
  padding: 0.45rem 0.55rem;
  border-left: 3px solid var(--c-warning);
  background: color-mix(in srgb, var(--c-warning) 8%, transparent);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.compose-vault__sections {
  margin-top: 0.8rem;
  padding-top: 0.75rem;
  border-top: 1px solid var(--c-border-subtle);
}

.compose-vault__sections summary,
.compose-vault__advanced summary {
  cursor: pointer;
  color: var(--c-link);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.compose-vault__sections[open] summary,
.compose-vault__advanced[open] summary {
  margin-bottom: 0.55rem;
}

.compose-vault__advanced {
  margin-top: 0.85rem;
  padding-top: 0.7rem;
  border-top: 1px solid var(--c-border-subtle);
}

.compose-vault__advanced .q-select {
  max-width: 22rem;
}

.compose-vault__sections-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.compose-vault__section {
  margin-top: 0.7rem;
  padding: 0.7rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
  background: var(--c-surface-2);
}

.compose-vault__section-head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.5rem;
}

.compose-vault__section-head .q-select {
  flex: 1;
}

.compose-vault__section .q-field + .q-field {
  margin-top: 0.5rem;
}

.compose-vault__preview-btn {
  width: 100%;
  margin-top: 0.6rem;
}

.compose-vault-preview__body {
  max-height: 55vh;
  overflow: auto;
  padding: 0.2rem 0;
}

.compose-fields {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.compose-community-selected {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
}

.compose-community-selected__avatar {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  object-fit: cover;
}

.compose-community-selected__name {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.compose-community-card {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  padding: 0.5rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.compose-community-card__avatar {
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  object-fit: cover;
  background: var(--c-drawer);
}

.compose-community-card__body {
  flex: 1;
  min-width: 0;
}

.compose-community-card__head {
  display: flex;
  align-items: baseline;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.compose-community-card__title {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.compose-community-card__name {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.compose-community-card__meta {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.compose-community-pick__tag {
  padding: 0.05rem 0.42rem;
  border-radius: 999px;
  background: var(--c-primary);
  color: var(--c-on-primary);
  font-size: var(--fs-2xs);
  font-weight: 600;
  white-space: nowrap;
}

.compose-community-card__tag {
  padding: 0 0.3rem;
  border: 1px solid color-mix(in srgb, var(--c-link) 35%, transparent);
  border-radius: 999px;
  color: var(--c-link-hover);
  font-size: var(--fs-2xs);
}

.compose-community-card__about {
  display: -webkit-box;
  margin: 0.15rem 0 0;
  overflow: hidden;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.compose-community-card__rules {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  flex: none;
  color: var(--c-link-hover);
  font-size: var(--fs-2xs);
  text-decoration: none;
}

.compose-community-card__rules:hover,
.compose-community-card__rules:focus-visible {
  text-decoration: underline;
}

.compose-warning a {
  color: var(--c-link-hover);
}

.compose-cover {
  display: flex;
  gap: 0.6rem;
  align-items: flex-start;
  padding: 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.compose-cover__preview {
  flex: none;
  width: 92px;
  height: 68px;
  overflow: hidden;
  border-radius: 4px;
  background: var(--c-drawer);
}

.compose-cover__preview img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.compose-cover__preview.is-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px dashed var(--border-subtle);
}

.compose-cover__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.15rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-align: center;
}

.compose-cover__body {
  flex: 1;
  min-width: 0;
}

.compose-cover__label {
  color: var(--c-text-soft);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.compose-cover__meta {
  margin: 0.1rem 0 0.35rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.compose-toggle-row {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.compose-toggle-row .compose-hint {
  flex: 1;
  min-width: 120px;
  margin: 0.2rem 0 0;
}

.compose-rewards-off {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  padding: 0.5rem 0.6rem;
  border: 1px solid color-mix(in srgb, var(--c-warning) 30%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-warning) 7%, transparent);
  color: var(--c-warning-soft);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.compose-disclosure {
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.compose-disclosure :deep(.q-item) {
  padding: 0.35rem 0.5rem;
}

.compose-ai-modes {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  padding: 0.25rem 0.55rem 0.1rem;
}

.compose-ai-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.15rem 0.5rem;
  padding: 0.25rem 0.55rem 0.1rem;
}

.compose-media-dialog {
  width: 560px;
  max-width: 94vw;
  max-height: 88vh;
  overflow: auto;
  background: var(--c-surface-1);
}

.compose-review {
  width: 600px;
  max-width: 94vw;
  max-height: 88vh;
  overflow: auto;
  background: var(--c-surface-1);
}

.compose-review__body {
  padding: 0.9rem 1rem 0.6rem;
}

.compose-review__list {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin: 0;
}

.compose-review__row {
  display: grid;
  grid-template-columns: 110px minmax(0, 1fr);
  gap: 0.6rem;
  padding-bottom: 0.35rem;
  border-bottom: 1px solid color-mix(in srgb, var(--c-text) 5%, transparent);
}

.compose-review__row dt {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.compose-review__row dd {
  margin: 0;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.compose-review__actions {
  padding: 0.6rem 0.9rem 0.8rem;
  border-top: 1px solid var(--border-subtle);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.compose-review__metadata {
  margin-top: 0.4rem;
  border-top: 1px solid var(--border-subtle);
}

.compose-review__json {
  margin: 0.4rem 0 0;
  max-height: 260px;
  overflow: auto;
  padding: 0.65rem 0.75rem;
  border: 1px solid var(--c-code-border);
  border-radius: var(--radius-sm);
  background: var(--c-code-bg);
  color: var(--c-text-soft);
  font-family: var(--font-mono, monospace);
  font-size: var(--fs-2xs);
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.compose-review__metadata-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-top: 0.25rem;
}

.compose-settings {
  width: 560px;
  max-width: 94vw;
  max-height: 88vh;
  overflow: auto;
  background: var(--c-surface-1);
}

.compose-settings__body {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding: 0.9rem 1rem 1rem;
}

.compose-setting-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.9rem;
  padding-bottom: 0.55rem;
  border-bottom: 1px solid color-mix(in srgb, var(--c-text) 5%, transparent);
}

.compose-setting__label {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.compose-setting__hint {
  margin-top: 0.1rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.compose-settings__actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex-wrap: wrap;
  padding-top: 0.35rem;
}

.compose-help__body {
  padding: 0.9rem 1rem 1rem;
}

.compose-help__list {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  margin: 0 0 0.7rem;
}

.compose-help__list > div {
  display: grid;
  grid-template-columns: 170px minmax(0, 1fr);
  gap: 0.6rem;
  padding-bottom: 0.3rem;
  border-bottom: 1px solid color-mix(in srgb, var(--c-text) 5%, transparent);
}

.compose-help__list dt {
  color: var(--c-link-hover);
  font-size: var(--fs-2xs);
}

.compose-help__list dt code {
  color: var(--c-link-hover);
}

.compose-help__list dd {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.compose-page--fullscreen .compose-side {
  display: none;
}

.compose-page--fullscreen .compose-grid {
  grid-template-columns: minmax(0, 1fr);
}

.compose-page--fullscreen .compose-main {
  position: static;
}

.compose-snippets,
.compose-templates,
.compose-published {
  width: 620px;
  max-width: 94vw;
  max-height: 88vh;
  overflow: auto;
  background: var(--c-surface-1);
}

.compose-snippets__body,
.compose-templates__body,
.compose-published__body {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.9rem 1rem 1rem;
}

.compose-snippets__form,
.compose-template-save {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding-bottom: 0.7rem;
  border-bottom: 1px solid var(--border-subtle);
}

.compose-snippets__form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.3rem;
}

.compose-snippets__io {
  display: flex;
  align-items: center;
  gap: 0.15rem;
  flex-wrap: wrap;
}

.compose-history {
  width: 620px;
  max-width: 94vw;
  max-height: 88vh;
  overflow: auto;
  background: var(--c-surface-1);
}

.compose-reminder-dialog {
  width: 460px;
  max-width: 94vw;
  background: var(--c-surface-1);
}

.compose-topics-order {
  width: 480px;
  max-width: 94vw;
  background: var(--c-surface-1);
}

.compose-topics-order__body {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 0.9rem 1rem 1rem;
}

.compose-topics-order__list {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.compose-topics-order__row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.3rem 0.4rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.compose-topics-order__index {
  width: 1.2rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-align: right;
}

.compose-topics-order__tag {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.compose-topics-order__grip {
  color: var(--c-text-faint);
  cursor: grab;
}

.compose-topics-order__row.is-dragging {
  opacity: 0.45;
}

.compose-topics-order__row.is-drop-target {
  border-color: var(--c-link);
  background: color-mix(in srgb, var(--c-link) 9%, transparent);
}

.compose-outline {
  width: 460px;
  max-width: 94vw;
  max-height: 80vh;
  overflow: auto;
  background: var(--c-surface-1);
}

.compose-outline__body {
  padding: 0.9rem 1rem 1rem;
}

.compose-outline__list {
  display: flex;
  flex-direction: column;
  gap: 0.12rem;
}

.compose-outline__item {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  width: 100%;
  padding: 0.4rem 0.55rem;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--c-text-soft);
  font: inherit;
  font-size: var(--fs-xs);
  text-align: left;
  cursor: pointer;
}

.compose-outline__item:hover,
.compose-outline__item:focus-visible {
  background: color-mix(in srgb, var(--c-text) 6%, transparent);
  color: var(--c-text);
}

.compose-outline__level {
  flex: none;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 700;
}

.compose-outline__text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.compose-emoji {
  width: 520px;
  max-width: 94vw;
  max-height: 80vh;
  overflow: auto;
  background: var(--c-surface-1);
}

.compose-emoji__body {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  padding: 0.9rem 1rem 1rem;
}

.compose-emoji__loading {
  display: flex;
  justify-content: center;
  padding: 1.2rem 0;
}

.compose-emoji__label {
  margin-bottom: 0.25rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.compose-emoji__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(36px, 1fr));
  gap: 0.2rem;
}

.compose-emoji__btn {
  aspect-ratio: 1;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
  font-size: var(--fs-md);
  line-height: 1;
  cursor: pointer;
}

.compose-emoji__btn:hover,
.compose-emoji__btn:focus-visible {
  border-color: var(--border-subtle);
  background: color-mix(in srgb, var(--c-text) 8%, transparent);
}

.compose-reminder-dialog__body {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 0.9rem 1rem 1rem;
}

.compose-reminder-dialog__actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.3rem;
  flex-wrap: wrap;
  padding-top: 0.2rem;
  border-top: 1px solid var(--border-subtle);
}

.compose-history__body {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 0.9rem 1rem 1rem;
}

.compose-history__actions {
  display: flex;
  align-items: center;
  gap: 0.2rem;
  flex-wrap: wrap;
}

.compose-history__list {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.compose-history__item {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.45rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.compose-history__time {
  margin-top: 0.15rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.compose-snippets__list,
.compose-template-group {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.compose-snippet,
.compose-template {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.45rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.compose-snippet__body {
  flex: 1;
  min-width: 0;
}

.compose-snippet__name {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.compose-snippet__preview {
  display: -webkit-box;
  overflow: hidden;
  margin-top: 0.1rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
  white-space: pre-wrap;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.compose-snippet__actions {
  display: flex;
  align-items: center;
  gap: 0.1rem;
  flex: none;
}

.compose-template-group__title {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.compose-published__text {
  margin: 0;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.compose-published__link {
  margin: 0;
  padding: 0.5rem 0.6rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  overflow-wrap: anywhere;
  font-size: var(--fs-2xs);
}

.compose-published__link a {
  color: var(--c-link-hover);
}

.compose-published__actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.3rem;
  flex-wrap: wrap;
}

.compose-media-dialog__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  padding: 0.8rem 1rem 0.7rem;
}

.compose-media-dialog__body {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 0.9rem 1rem 1rem;
}

.compose-upload-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.4rem;
}

.compose-upload-status {
  color: var(--c-link);
  font-size: var(--fs-2xs);
}

.compose-upload-error {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  color: var(--c-negative);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.compose-upload-queue {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.compose-upload-item {
  padding: 0.4rem 0.5rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.compose-upload-item.is-done {
  border-color: color-mix(in srgb, var(--c-positive) 40%, transparent);
}

.compose-upload-item.is-error {
  border-color: color-mix(in srgb, var(--c-negative) 50%, transparent);
}

.compose-upload-item.is-cancelled {
  opacity: 0.82;
}

.compose-upload-item__row {
  display: flex;
  align-items: flex-start;
  gap: 0.45rem;
}

.compose-upload-item__row > .q-icon {
  margin-top: 0.1rem;
  color: var(--c-text-subtle);
}

.compose-upload-item.is-done .compose-upload-item__row > .q-icon {
  color: var(--c-positive);
}

.compose-upload-item.is-error .compose-upload-item__row > .q-icon {
  color: var(--c-negative);
}

.compose-upload-item__body {
  flex: 1;
  min-width: 0;
}

.compose-upload-item__name {
  overflow: hidden;
  color: var(--c-text);
  font-size: var(--fs-2xs);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.compose-upload-item__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.15rem 0.45rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.compose-upload-item__progress {
  width: 100%;
  margin-top: 0.3rem;
  border-radius: 3px;
  overflow: hidden;
}

.compose-media-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
  gap: 0.45rem;
  margin-top: 0.45rem;
}

.compose-media-tile {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.25rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  color: var(--c-text-subtle);
  cursor: pointer;
  font: inherit;
  font-size: var(--fs-2xs);
  text-align: left;
}

.compose-media-tile img {
  width: 100%;
  height: 72px;
  object-fit: cover;
  border-radius: 3px;
}

.compose-media-tile:hover,
.compose-media-tile:focus-visible {
  border-color: color-mix(in srgb, var(--c-link) 55%, transparent);
  color: var(--c-text);
}

.compose-media-tile:focus-visible {
  outline: 2px solid var(--c-link);
  outline-offset: 2px;
}

.compose-media-tile.is-selected {
  border-color: var(--c-link);
  background: color-mix(in srgb, var(--c-link) 10%, transparent);
  color: var(--c-text);
}

.compose-source {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.45rem 0.55rem;
  border: 1px solid color-mix(in srgb, var(--c-link) 28%, transparent);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-link) 6%, transparent);
}

.compose-source__body {
  flex: 1;
  min-width: 0;
}

.compose-source__label {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.compose-source__label--wrap {
  overflow-wrap: anywhere;
}

.compose-source__link {
  display: block;
  overflow: hidden;
  color: var(--c-link-hover);
  font-size: var(--fs-2xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.compose-inline-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.compose-bene-list {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.compose-bene-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 84px auto;
  gap: 0.35rem;
  align-items: center;
}

.compose-bene-row :deep(.q-field__control) {
  min-height: 34px;
}

.compose-bene-add {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 84px auto;
  gap: 0.35rem;
  align-items: center;
}

.compose-bene-actions {
  display: flex;
  align-items: center;
  gap: 0.1rem;
  flex-wrap: wrap;
}

.compose-topic-order {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex-wrap: wrap;
}

.compose-topic-order .compose-hint {
  margin: 0;
}

.compose-empty-line {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.5rem 0.55rem;
  border: 1px dashed var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.compose-warning,
.compose-total {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  font-size: var(--fs-2xs);
}

.compose-warning {
  color: var(--c-warning);
}

.compose-total {
  color: var(--c-positive);
}

.compose-toggles {
  display: flex;
  align-items: center;
  gap: 0.5rem 1rem;
  flex-wrap: wrap;
}

.compose-clips {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.compose-clips .compose-hint {
  margin: 0;
}

.compose-clips__list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.compose-clip {
  padding: var(--space-3);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-surface-2) 55%, transparent);
}

.compose-clip__head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  font-size: var(--fs-sm);
}

.compose-clip__offset {
  font-family: var(--font-mono);
  font-size: var(--fs-2xs);
  color: var(--c-text-soft);
}

.compose-clip__kind {
  padding: 0.1rem 0.45rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-pill);
  font-size: var(--fs-2xs);
  font-weight: 600;
  color: var(--c-text-soft);
}

.compose-clip__kind--heading {
  color: var(--c-primary);
  border-color: color-mix(in srgb, var(--c-primary) 35%, var(--c-border));
}

.compose-clip__kind--stat {
  color: var(--c-warning);
  border-color: color-mix(in srgb, var(--c-warning) 35%, var(--c-border));
}

.compose-clip__kind--takeaway {
  color: var(--c-positive);
  border-color: color-mix(in srgb, var(--c-positive) 35%, var(--c-border));
}

.compose-clip__text {
  margin: var(--space-2) 0 0;
  font-size: var(--fs-sm);
  line-height: var(--line-body);
  color: var(--c-text);
  overflow-wrap: anywhere;
}

.compose-clip__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-1);
}

.compose-clips__uploads {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding-top: var(--space-3);
  border-top: 1px solid var(--c-border);
}

.compose-clips__section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.compose-clips__section-actions {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.compose-clips__upload-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  max-height: 280px;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
}

.compose-upload-clip {
  display: grid;
  grid-template-columns: 48px minmax(0, 1fr);
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-surface-2) 55%, transparent);
}

.compose-upload-clip__thumb {
  width: 48px;
  height: 48px;
  object-fit: cover;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
}

.compose-upload-clip__body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.compose-upload-clip__name {
  overflow: hidden;
  color: var(--c-text);
  font-size: var(--fs-2xs);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.compose-upload-clip__meta {
  color: var(--c-text-soft);
  font-size: var(--fs-2xs);
}

.compose-upload-clip__actions {
  grid-column: 1 / -1;
}

.compose-drafts {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.compose-draft-view {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.compose-draft-view .compose-hint {
  margin: 0;
}

.compose-draft-filters {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 128px;
  gap: 0.35rem;
  align-items: center;
}

.compose-draft-filters :deep(.q-field__control) {
  min-height: 34px;
}

.compose-draft-list {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  max-height: 280px;
  overflow-y: auto;
}

.compose-draft {
  display: flex;
  align-items: center;
  gap: 0.2rem;
  padding: 0.2rem 0.25rem 0.2rem 0.45rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.compose-draft--active {
  border-color: color-mix(in srgb, var(--c-link) 50%, transparent);
  background: color-mix(in srgb, var(--c-link) 8%, transparent);
}

.compose-draft__open {
  flex: 1;
  min-width: 0;
  padding: 0.3rem 0;
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;
  font: inherit;
  text-align: left;
}

.compose-draft__open:focus-visible {
  outline: 2px solid var(--c-link);
  outline-offset: 2px;
  border-radius: 3px;
}

.compose-draft__title {
  display: block;
  overflow: hidden;
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.compose-draft__meta {
  display: block;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.compose-drafts__actions {
  display: flex;
  align-items: center;
  gap: 0.15rem;
  flex-wrap: wrap;
  padding-top: 0.2rem;
  border-top: 1px solid var(--border-subtle);
}

.compose-file-input {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.compose-confirm {
  width: 430px;
  max-width: 94vw;
  background: var(--c-surface-1);
}

.compose-confirm__text {
  margin: 0.5rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

@media (max-width: 1023px) {
  .compose-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .compose-main {
    position: static;
  }

  .compose-side {
    position: static;
    max-height: none;
    overflow: visible;
    padding-right: 0;
  }

  .compose-side__tabs {
    top: calc(var(--space-2) + 48px);
  }

  .compose-editor-panes--split {
    grid-template-columns: minmax(0, 1fr);
  }

  .compose-editor-panes--split .compose-textarea,
  .compose-editor-panes--split .compose-preview {
    min-height: 430px;
  }
}

@media (max-width: 599px) {
  .compose-page {
    padding: var(--space-3) var(--space-2) var(--space-5);
  }

  .compose-header {
    align-items: flex-start;
  }

  .compose-header__actions {
    width: 100%;
  }

  .compose-editor {
    padding: 0.7rem 0.75rem 0.55rem;
  }

  .compose-panel .home-panel__body {
    padding: 0.7rem 0.75rem 0.8rem;
  }

  .compose-textarea {
    min-height: 340px;
    max-height: none;
  }

  .compose-title :deep(.q-field__native) {
    font-size: var(--fs-xl);
  }

  .compose-permlink-disclosure__action {
    display: none;
  }

  .compose-preview {
    min-height: 340px;
  }

  .compose-bene-row,
  .compose-bene-add {
    grid-template-columns: minmax(0, 1fr) 76px;
  }

  .compose-bene-row .q-btn,
  .compose-bene-add .q-btn {
    grid-column: 2;
    justify-self: end;
  }

  .compose-setting-row {
    flex-direction: column;
    align-items: stretch;
  }

  .compose-draft-filters {
    grid-template-columns: minmax(0, 1fr);
  }

  .compose-help__list > div {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.1rem;
  }
}

.compose-upload-alts {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  margin: 0.65rem 0;
}

.compose-upload-alt-row__name,
.compose-upload-item__alt,
.compose-upload-item__prep {
  overflow-wrap: anywhere;
  font-size: var(--fs-2xs);
  color: var(--c-text-subtle);
}

.compose-upload-alt-row__name {
  margin-bottom: 0.2rem;
  font-weight: 600;
}

.compose-upload-item__prep {
  color: var(--c-link-hover);
}

.compose-upload-optimize-hint {
  margin-top: -0.2rem;
  margin-bottom: 0.4rem;
}

.compose-alt-editor {
  margin-top: 0.8rem;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.compose-alt-editor summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  cursor: pointer;
  font-size: var(--fs-xs);
  font-weight: 600;
}

.compose-alt-editor__missing {
  color: var(--c-warning);
  font-size: var(--fs-2xs);
}

.compose-alt-editor__ok {
  color: var(--c-positive);
  font-size: var(--fs-2xs);
}

.compose-alt-editor__row {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr);
  align-items: start;
  gap: 0.5rem;
  margin-top: 0.5rem;
}

.compose-alt-editor__thumb {
  width: 44px;
  height: 44px;
  object-fit: cover;
  border-radius: var(--radius-xs);
  border: 1px solid var(--border-subtle);
  background: var(--c-surface-2);
}

.compose-checklist__fix {
  margin-top: 0.15rem;
}

.compose-receipt {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  margin: 0.65rem 0;
  padding: 0.6rem 0.7rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
  font-size: var(--fs-xs);
}

.compose-receipt.is-sent {
  border-color: color-mix(in srgb, var(--c-positive) 40%, transparent);
}

.compose-receipt.is-failed,
.compose-receipt.is-cancelled {
  border-color: color-mix(in srgb, var(--c-negative) 40%, transparent);
}

.compose-receipt__head {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.compose-receipt__status {
  margin-left: auto;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.compose-receipt.is-sent .compose-receipt__head .q-icon,
.compose-receipt.is-sent .compose-receipt__status {
  color: var(--c-positive);
}

.compose-receipt.is-failed .compose-receipt__head .q-icon,
.compose-receipt.is-failed .compose-receipt__status { color: var(--c-negative); }

.compose-receipt.is-cancelled .compose-receipt__head .q-icon,
.compose-receipt.is-cancelled .compose-receipt__status { color: var(--c-warning); }

.compose-receipt__meta,
.compose-receipt__error {
  margin: 0;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.compose-receipt__meta {
  color: var(--c-text-subtle);
}

.compose-receipt__error {
  color: var(--c-negative);
}

.compose-receipt__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.15rem 0.4rem;
  margin-top: 0.15rem;
}

.compose-review__diff {
  margin: 0.7rem 0 0.4rem;
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.compose-review__diff summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  cursor: pointer;
  font-size: var(--fs-xs);
  font-weight: 600;
}

.compose-review__diff-summary {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 500;
}

.compose-review__diff-label {
  margin: 0.55rem 0 0.25rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.rev-diff__lines {
  display: flex;
  flex-direction: column;
  max-height: 240px;
  overflow: auto;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-xs);
  background: var(--c-surface-1);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.rev-diff__line {
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr);
  padding: 0 0.4rem;
}

.rev-diff__line--add {
  background: color-mix(in srgb, var(--c-positive) 14%, transparent);
  color: var(--c-positive);
}

.rev-diff__line--remove {
  background: color-mix(in srgb, var(--c-negative) 14%, transparent);
  color: var(--c-negative);
}

.rev-diff__mark {
  user-select: none;
  opacity: 0.75;
}

.rev-diff__text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font: inherit;
}

.rev-diff__gap {
  padding: 0.2rem 0.5rem;
  border-top: 1px dashed var(--border-subtle);
  border-bottom: 1px dashed var(--border-subtle);
  color: var(--c-text-faint);
  font-style: italic;
}

.compose-share-prefill {
  width: 640px;
}

.compose-share-prefill__errors {
  margin: 0.4rem 0 0.7rem;
  padding-left: 1.1rem;
  color: var(--c-warning);
  font-size: var(--fs-xs);
}

.compose-share-prefill__item {
  margin-top: 0.65rem;
  padding: 0.65rem 0.7rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
}

.compose-share-prefill__source {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.compose-share-prefill__field {
  display: grid;
  gap: 0.15rem;
  margin-top: 0.5rem;
  font-size: var(--fs-xs);
}

.compose-share-prefill__field > span {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.compose-share-prefill__body {
  margin: 0;
  max-height: 220px;
  overflow: auto;
  padding: 0.5rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-xs);
  background: var(--c-surface-1);
  color: var(--c-text-soft);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--fs-2xs);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>

<script>
import { LocalStorage, copyToClipboard, exportFile } from 'quasar'
import { defineAsyncComponent } from 'vue'
import ProductFields from 'src/components/ProductFields.vue'
import PollFields from 'src/components/PollFields.vue'
import dayjs from 'src/utils/dayjs'
import { signImageUploadChallenge } from 'src/services/imageSigning'
import { promptSmartlockUnlock } from 'src/services/smartlockUnlockPrompt'
import { dictationController, dictationState } from 'src/services/dictation/controller'
import { insertDictationSegment, resolveDictationAnchor } from 'src/services/dictation/insert'
import { grammarController } from 'src/services/grammar/controller'
import { buildHighlightSegments, highlightKind } from 'src/services/grammar/highlight'
import { applyMarkdownAction, byteLength, continueMarkdownList, markdownHeadings, shortcutMarkdownAction, wordCount } from 'src/utils/markdownEditor'
import { convertHiveLinksInText, hiveRelativePath, markdownLinkDestinationRange } from 'src/utils/hiveLinks'
import { altFromFileName, deriveDescription, extractBodyImages, imageFilesFromTransfer, markdownImage } from 'src/utils/media'
import { detectEmbed } from 'src/services/embeds'
import { fetchAccount, fetchAccountNameSearch, fetchCommunityInfoBatch } from 'src/services/chain/chainData'
import {
  buildCommunityPickerOptions,
  communityParticipationWarning,
  communitySubscriptionWarning,
  filterCommunityOptions,
  normalizeSubscriptionRows
} from 'src/services/community/communityPicker'
import { isCommunityName } from 'src/services/community/communityIdentity'
import { readRecentValues, rememberRecentValue } from 'src/services/composerPrefs'
import { suggestClipStudio, suggestTopics } from 'src/services/composerSuggestions'
import {
  AI_DISCLOSURE_HUMAN,
  AI_TOOL_KEYS,
  COLLECTION_TAG,
  DESCRIPTION_MAX,
  MAX_BENEFICIARIES,
  MAX_TAGS,
  appendDraftHistory,
  createDraft,
  defaultAiTools,
  defaultRewards,
  draftDisplayTitle,
  draftExportFileName,
  draftHasContent,
  draftLengthGuidance,
  duplicateDraftAsNew,
  mergeImportedDrafts,
  normalizeBeneficiaries,
  normalizeCoverImage,
  normalizeDescription,
  normalizeDraft,
  normalizeTag,
  normalizeTags,
  parseDraftExport,
  pickInitialDraft,
  readDraftHistory,
  readDrafts,
  readPinnedDraftIds,
  removeDraftById,
  removeDraftHistory,
  restoreDraftSnapshot,
  sameDraftContent,
  sanitizePostPermlink,
  serializeDraftExport,
  togglePinnedDraftId,
  upsertDraft,
  visibleDraftsFor,
  writePinnedDraftIds,
  writeDrafts
} from 'src/services/drafts'
import {
  appendUploadHistory,
  buildImageChecksumSigningPayload,
  buildImageSigningPayload,
  clearUploadHistory,
  createUploadQueue,
  formatUploadAge,
  formatUploadBytes,
  imageHostErrorMessage,
  isUploadAborted,
  MAX_IMAGE_BYTES,
  readImageBytes,
  readUploadHistory,
  RECOMMENDED_IMAGE_BYTES,
  uploadImage,
  uploadQueueSummary,
  validateImageFile
} from 'src/services/imageHost'
import {
  createSnippet,
  MAX_SNIPPET_NAME,
  mergeSnippets,
  parseSnippetExport,
  readSnippets,
  removeSnippetById,
  serializeSnippetExport,
  upsertSnippet,
  writeSnippets
} from 'src/services/snippets'
import {
  applyTemplateToDraft,
  MAX_TEMPLATE_NAME,
  mergeTemplates,
  parseTemplateExport,
  readTemplates,
  removeTemplateById,
  serializeTemplateExport,
  STARTER_TEMPLATES,
  templateFromDraft,
  upsertTemplate,
  writeTemplates
} from 'src/services/templates'
import {
  dismissWarning,
  readDismissedWarnings,
  restoreDismissedWarnings
} from 'src/services/checklistPrefs'
import {
  probeImageHealth
} from 'src/services/imageHealth'
import { prepareImageForUpload } from 'src/services/imagePrep'
import { isMissingAlt, missingAltImages, updateImageAlt } from 'src/services/altText'
import {
  canPruneReceiptDraft,
  correlatePublishReceipt,
  createPublishReceipt,
  readPublishReceipts,
  receiptCanRequeue as isReceiptRequeueable,
  receiptCanRestore as isReceiptRestorable,
  receiptCanRetryInQueue as isReceiptRetryable,
  receiptStatusLabel as formatReceiptStatus,
  removePublishReceipt,
  restoreDraftFromReceipt,
  savePublishReceipt,
  writeOwnerPublishReceipts
} from 'src/services/publishReceipt'
import {
  queryHasShare,
  readSharedFiles,
  shareCandidateDraftInput,
  sharePrefillFromFiles,
  sharePrefillFromQuery,
  mergeSharePrefill
} from 'src/services/shareImport'
import { computeRevisionDiff } from 'src/services/hive/revisions'
import {
  AI_TOOL_LABELS,
  buildPostMetadata,
  checklistErrors as collectChecklistErrors,
  createPostPermlink,
  parseHivePostUrl,
  postQueueItem,
  premiumCompanionQueueItems,
  publishChecklist,
  readCrossPostMetadata,
  resolveCategory,
  resolvedTags,
  stripManagedMetadata
} from 'src/services/publish'
import {
  PRODUCT_CONTENT_TYPE,
  PRODUCT_METADATA_KEYS,
  defaultProductFields,
  normalizeProductFields,
  productPreview,
  readProductFieldsFromMetadata,
  validateProductFields
} from 'src/services/productDraft'
import {
  POLL_CONTENT_TYPE,
  POLL_METADATA_KEYS,
  defaultPollFields,
  normalizePollFields,
  readPollFieldsFromMetadata,
  validatePollFields
} from 'src/services/polls'
import { isOnline } from 'src/services/connectivity'
import {
  decryptVaultForEditStatus,
  describeVaultSize,
  hasVaultMarker,
  joinVaultEditBody,
  measureVaultPayload,
  normalizeVaultDraft,
  premiumMediaWarning,
  prepareVaultPublish,
  vaultDraftSplit,
  vaultMarkerIndex,
  vaultMatchesBulletin,
  vaultMetadataForEdit
} from 'src/services/vault/vaultCompose'
import { insertVaultMarker, joinVaultBody, MAX_BODY_BYTES, removeVaultMarker, VAULT_MARKER } from 'src/services/vault/vaultPayload'
import {
  currentVaultKid,
  getCreatorVault,
  isCreatorVaultUnlocked,
  setCreatorVaultSession,
  unlockCreatorVault
} from 'src/services/vault/vaultSession'
import { readVaultSettings, vaultPlanList } from 'src/services/vault/vaultSettings'
import { SUPPORTED_LOCALES, formatDate, formatNumber } from 'src/i18n'
import { normalizeLanguageTag } from 'src/utils/contentLanguage'
import { setPageMeta } from 'src/utils/pageMeta'
import { openLogin } from 'src/utils/openLogin'

// Vault unlocking, bulletins and relay syncing are only needed once a writer
// actually unlocks or publishes a members-only draft. Keeping them out of the
// initial route graph saves the whole unlock/bulletin/relay subgraph on every
// ordinary compose visit.
let vaultToolsPromise = null

function loadVaultTools () {
  if (!vaultToolsPromise) {
    vaultToolsPromise = Promise.all([
      import('src/services/vault/vaultUnlock'),
      import('src/services/vault/vaultKeys'),
      import('src/services/vault/vaultRelay'),
      import('src/services/vault/vaultRelayProvider'),
      import('src/services/vault/vaultRelaySync'),
      import('src/services/vault/vaultCreatorPasskey')
    ]).then(([unlock, keys, relay, provider, relaySync, creatorPasskey]) => ({
      loadVaultParts: unlock.loadVaultParts,
      resolveBulletin: unlock.resolveBulletin,
      verifyBulletin: unlock.verifyBulletin,
      rotatePeriod: keys.rotatePeriod,
      prepareVaultPeriods: keys.prepareVaultPeriods,
      saveCreatorVault: keys.saveCreatorVault,
      vaultNeedsPeriodRotation: keys.vaultNeedsPeriodRotation,
      relayCertificateFromAccount: relay.relayCertificateFromAccount,
      parseRelayAccountStatus: provider.parseRelayAccountStatus,
      readRelayState: relaySync.readRelayState,
      relayNeedsBundle: relaySync.relayNeedsBundle,
      normalizePortalUrl: relaySync.normalizePortalUrl,
      syncRelayBundle: relaySync.syncRelayBundle,
      writeRelayState: relaySync.writeRelayState,
      unlockCreatorVaultWithPasskey: creatorPasskey.unlockCreatorVaultWithPasskey,
      readCreatorPasskey: creatorPasskey.readCreatorPasskey,
      publicCreatorPasskeySlots: creatorPasskey.publicCreatorPasskeySlots
    })).catch((error) => {
      // Let a later action retry instead of caching a permanent failure.
      vaultToolsPromise = null
      const wrapped = new Error('Could not load the members-only vault tools. Check your connection and try again.')
      wrapped.cause = error
      throw wrapped
    })
  }
  return vaultToolsPromise
}

const ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/

function parseJsonMetadata (value) {
  if (!value) return null
  if (typeof value === 'object') return value
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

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

/** datetime-local value -> ISO timestamp for json_metadata.countdown. */
function fromLocalDateTimeInput (value) {
  if (!value) return ''
  const time = Date.parse(value)
  return Number.isFinite(time) ? new Date(time).toISOString() : ''
}

export default {
  name: 'ComposePage',
  components: {
    render: defineAsyncComponent(() => import('components/Render.vue')),
    MarkdownToolbar: defineAsyncComponent(() => import('components/MarkdownToolbar.vue')),
    VisualEditor: defineAsyncComponent(() => import('components/VisualEditor.vue')),
    DictationButton: defineAsyncComponent(() => import('components/dictation/DictationButton.vue')),
    DictationPanel: defineAsyncComponent(() => import('components/dictation/DictationPanel.vue')),
    GrammarCheck: defineAsyncComponent(() => import('components/grammar/GrammarCheck.vue')),
    GrammarFixPopover: defineAsyncComponent(() => import('components/grammar/GrammarFixPopover.vue')),
    ProductFields,
    PollFields
  },
  data () {
    return {
      drafts: [],
      draft: null,
      vaultMeasure: { body: '', ready: false, ciphertextChars: 0, plaintextBytes: 0, payloadBytes: 0, comp: null },
      vaultMeasureTimer: null,
      draftSearch: '',
      draftSort: 'updated',
      draftSortOptions: [
        { label: 'Recently updated', value: 'updated' },
        { label: 'Title', value: 'title' }
      ],
      draftView: 'active',
      draftViewOptions: [
        { label: 'Active', value: 'active' },
        { label: 'Archived', value: 'archived' }
      ],
      storageBytes: 0,
      pinnedDraftIds: [],
      snippets: [],
      snippetsOpen: false,
      snippetId: null,
      snippetName: '',
      snippetBody: '',
      snippetError: '',
      snippetNameMax: MAX_SNIPPET_NAME,
      templates: [],
      templatesOpen: false,
      templateName: '',
      templateSummary: '',
      templateError: '',
      templateNameMax: MAX_TEMPLATE_NAME,
      starterTemplates: STARTER_TEMPLATES,
      publishedOpen: false,
      publishedInfo: null,
      publishedReceiptId: '',
      publishReceipts: [],
      editingOriginal: null,
      bodyAltEdits: {},
      sharePrefill: null,
      sharePrefillOpen: false,
      shareLaunchActive: false,
      historyOpen: false,
      draftHistory: [],
      reminderDialogOpen: false,
      reminderValue: '',
      mode: 'write',
      sideTab: 'publish',
      sideTabOptions: [
        { label: 'Publish', value: 'publish' },
        { label: 'Settings', value: 'settings' },
        { label: 'Drafts', value: 'drafts' },
        { label: 'Clips', value: 'clips' }
      ],
      saveState: 'idle',
      editingLoading: false,
      lastSavedAt: null,
      lastSavedSnapshot: '',
      autosaveTimer: null,
      storageErrorNotified: false,
      crossPostInput: '',
      crossPostError: '',
      crossPostTitle: '',
      crossPostLoaded: false,
      // Original post fetched with the attribution, applied only on request.
      crossPostOriginal: null,
      loadingSource: false,
      newBeneAccount: '',
      newBenePercent: 10,
      beneficiaryOptions: [],
      beneficiarySearching: false,
      beneficiarySearchTimer: null,
      recentCommunities: [],
      recentTags: [],
      topicsOrderOpen: false,
      dragTagIndex: null,
      dragTagOver: null,
      outlineOpen: false,
      emojiOpen: false,
      emojiLoading: false,
      emojiGroups: [],
      discardOpen: false,
      discardTarget: null,
      renameOpen: false,
      renameTarget: null,
      renameTitle: '',
      leavePromptOpen: false,
      leaveNext: null,
      communityLoading: false,
      communityLoadedFor: null,
      communityStats: {},
      communityStatsLoadedFor: null,
      communityFilter: '',
      communityOptionsShown: [],
      uploadDialogOpen: false,
      uploadFiles: [],
      uploadAlts: [],
      uploadError: '',
      uploadTarget: 'body',
      uploadItems: [],
      uploadAbort: null,
      uploadRunCancelled: false,
      recentUploads: [],
      optimizeImages: LocalStorage.getItem('composeOptimizeImages') !== false,
      convertHiveLinks: LocalStorage.getItem('composeConvertHiveLinks') !== false,
      imageHealth: null,
      imageProbeTimer: null,
      imageProbeRun: 0,
      dismissedChecklistWarnings: [],
      dragActive: false,
      savedSelection: { start: 0, end: 0 },
      editorTouched: false,
      dictationInsert: null,
      dictationState,
      dictationUnsubscribe: null,
      grammarLints: [],
      grammarFix: null,
      grammarFixPosition: { left: 0, top: 0 },
      grammarFixSuppress: false,
      coverDialogOpen: false,
      centerImages: LocalStorage.getItem('composeCenterImages') === true,
      reviewOpen: false,
      vaultModeOptions: [
        { label: 'Free preview + paid part', value: 'section' },
        { label: 'Whole post paid', value: 'post' }
      ],
      vaultPassphrase: '',
      vaultPasskeySlots: [],
      vaultUnlocking: false,
      vaultBusy: false,
      vaultAccount: null,
      vaultAccountFor: null,
      vaultSessionTick: 0,
      vaultPreviewOpen: false,
      vaultPreviewBody: '',
      vaultPreviewInfo: null,
      vaultEditPrefillKey: '',
      vaultEditPrefillState: '',
      vaultEditPrefillCode: '',
      settingsOpen: false,
      helpOpen: false,
      fullscreenEditor: false,
      previewBody: '',
      previewTimer: null,
      autosaveEnabled: LocalStorage.getItem('composeAutosave') !== false,
      autoUpdatePreview: LocalStorage.getItem('composeAutoPreview') !== false,
      previewEmbeds: LocalStorage.getItem('composePreviewEmbeds') !== false,
      topDownPreview: LocalStorage.getItem('composeTopDownPreview') === true,
      sourceMode: LocalStorage.getItem('composeSourceMode') === 'html' ? 'html' : 'markdown',
      sourceOptions: [
        { label: 'Markdown', value: 'markdown' },
        { label: 'HTML source', value: 'html' }
      ],
      aiDisclosureOptions: [
        { label: 'Not declared', value: 'none' },
        { label: 'No AI used (100% human)', value: AI_DISCLOSURE_HUMAN },
        { label: 'AI used', value: 'ai' }
      ],
      aiToolOptions: [
        { key: 'media_generation', label: 'Generating media on the post' },
        { key: 'translation', label: 'Language translation' },
        { key: 'post_draft', label: 'Writing the text' },
        { key: 'writing_edit', label: "Editing the author's text" },
        { key: 'research', label: 'Researching' },
        { key: 'other', label: 'Other AI assistance' }
      ],
      modeOptions: [
        { label: 'Write', value: 'write', icon: 'edit' },
        { label: 'Visual', value: 'visual', icon: 'edit_note' },
        { label: 'Split', value: 'split', icon: 'vertical_split' },
        { label: 'Preview', value: 'preview', icon: 'visibility' }
      ],
      payoutSplitOptions: [
        { label: '50% HBD · 50% Hive Power', value: 5000 },
        { label: '100% HBD', value: 10000 },
        { label: '100% Hive Power', value: 0 }
      ]
    }
  },
  computed: {
    loggedInUser () {
      return this.$hiveStore.user.username || null
    },
    loginType () {
      return this.$hiveStore.user.loginType || null
    },
    allowRewards: {
      get () {
        return !(this.draft && this.draft.rewards && this.draft.rewards.decline)
      },
      set (value) {
        if (!this.draft) return
        const rewards = this.draft.rewards
        rewards.decline = !value
        if (value && (!rewards.maxAcceptedPayout || /^0(?:\.0+)?\s*(?:HBD)?$/i.test(rewards.maxAcceptedPayout))) {
          rewards.maxAcceptedPayout = '100000.000 HBD'
        }
      }
    },
    bodyImages () {
      return this.draft ? extractBodyImages(this.draft.body) : []
    },
    coverImage () {
      if (!this.draft) return ''
      const custom = normalizeCoverImage(this.draft.coverImage)
      if (custom) return custom
      return this.bodyImages[0]?.url || ''
    },
    imageProbeKey () {
      if (!this.draft) return ''
      return [this.coverImage, ...this.bodyImages.map(image => image.url)]
        .filter(Boolean)
        .join('\n')
    },
    coverIsCustom () {
      return Boolean(this.draft && normalizeCoverImage(this.draft.coverImage))
    },
    coverCandidates () {
      const options = []
      const seen = new Set()
      const push = (url, alt, source) => {
        const safe = normalizeCoverImage(url)
        if (!safe || seen.has(safe)) return
        seen.add(safe)
        options.push({ url: safe, alt: String(alt || ''), source })
      }
      if (this.coverIsCustom) push(this.draft.coverImage, 'Current cover', 'cover')
      for (const image of this.bodyImages) push(image.url, image.alt, 'body')
      for (const entry of this.recentUploads) push(entry.url, entry.alt, 'upload')
      return options
    },
    galleryCandidates () {
      const options = []
      const seen = new Set()
      const push = (url, alt) => {
        if (!url || seen.has(url)) return
        seen.add(url)
        options.push({ url, alt: String(alt || '') })
      }
      for (const image of this.bodyImages) push(image.url, image.alt)
      for (const entry of this.recentUploads) push(entry.url, entry.alt)
      return options
    },
    aiToolSummary () {
      if (!this.draft) return 'Not declared'
      const labels = AI_TOOL_KEYS
        .filter(key => this.draft.aiTools && this.draft.aiTools[key])
        .map(key => AI_TOOL_LABELS[key] || key)
      if (labels.length) return labels.join(' · ')
      if (this.draft.aiDisclosure === AI_DISCLOSURE_HUMAN) return 'No AI used (100% human)'
      if (this.draft.aiDisclosure === 'ai') return 'AI used — choose tools'
      return 'Not declared'
    },
    clipStudio () {
      return this.draft ? suggestClipStudio(this.draft.body) : []
    },
    descriptionCount () {
      return String(this.draft?.description || '').length
    },
    descriptionMax () {
      return DESCRIPTION_MAX
    },
    permlinkInput: {
      get () {
        return this.draft ? this.draft.permlink : ''
      },
      set (value) {
        if (!this.draft || this.isEditing) return
        this.draft.permlink = sanitizePostPermlink(value)
      }
    },
    /** The slug that will be published: custom, fixed edit, or auto from the title. */
    resolvedPermlink () {
      if (!this.draft) return ''
      if (this.draft.editing) return this.draft.editing.permlink
      return this.draft.permlink || createPostPermlink(this.draft.title)
    },
    permlinkHint () {
      if (!this.draft) return ''
      if (this.draft.permlink) {
        return 'Custom URL. Clear the field to auto-generate one from the title.'
      }
      return 'Leave blank to auto-generate from the title. Lowercase letters, numbers and hyphens.'
    },
    collectionTag () {
      return COLLECTION_TAG
    },
    productFields: {
      get () {
        return this.draft ? normalizeProductFields(this.draft.product) : defaultProductFields()
      },
      set (value) {
        const next = normalizeProductFields(value)
        // A post can only have one `content_type`. Turning product on turns the
        // poll panel off so the two overlays cannot both be written.
        if (next.enabled && this.draft && this.draft.poll && this.draft.poll.enabled) {
          this.draft.poll = normalizePollFields({ ...this.draft.poll, enabled: false })
        }
        if (this.draft) this.draft.product = next
      }
    },
    productValidation () {
      if (!this.draft) return { ok: true, errors: [], warnings: [], value: defaultProductFields() }
      return validateProductFields(this.draft.product, {
        title: this.draft.title,
        description: this.draft.body
      })
    },
    pollFields: {
      get () {
        return this.draft ? normalizePollFields(this.draft.poll) : defaultPollFields()
      },
      set (value) {
        const next = normalizePollFields(value)
        if (next.enabled && this.draft && this.draft.product && this.draft.product.enabled) {
          this.draft.product = normalizeProductFields({ ...this.draft.product, enabled: false })
        }
        if (this.draft) this.draft.poll = next
      }
    },
    pollValidation () {
      if (!this.draft) return { ok: true, errors: [], warnings: [], value: defaultPollFields() }
      return validatePollFields(this.draft.poll)
    },
    // Published poll metadata is immutable by convention, so an edit shows it
    // read-only instead of letting the writer silently change its meaning.
    pollReadOnly () {
      const meta = this.draft && this.draft.editing && this.draft.editing.previousMetadata
      return Boolean(meta) && String(meta.content_type || '').toLowerCase() === POLL_CONTENT_TYPE
    },
    vaultDraft () {
      return normalizeVaultDraft(this.draft && this.draft.vault)
    },
    vaultEnabled: {
      get () {
        return this.vaultDraft.enabled
      },
      set (value) {
        if (!this.draft) return
        this.draft.vault = { ...this.vaultDraft, enabled: value === true }
      }
    },
    vaultMode: {
      get () {
        return this.vaultDraft.mode
      },
      set (value) {
        if (!this.draft) return
        this.draft.vault = { ...this.vaultDraft, mode: value === 'post' ? 'post' : 'section' }
      }
    },
    vaultAccountReady () {
      return Boolean(this.loggedInUser) && this.vaultAccountFor === this.loggedInUser
    },
    vaultSettingsInfo () {
      return readVaultSettings(this.vaultAccount)
    },
    vaultConfigured () {
      return this.vaultSettingsInfo.enabled === true
    },
    vaultUnlocked () {
      return Boolean(
        this.vaultSessionTick >= 0 &&
        this.loggedInUser &&
        isCreatorVaultUnlocked(this.loggedInUser)
      )
    },
    vaultKid () {
      return currentVaultKid(new Date())
    },
    vaultSplit () {
      if (!this.draft) return { publicBody: '', premiumBody: '', hasMarker: false }
      return vaultDraftSplit({ body: this.draft.body, mode: this.vaultDraft.mode })
    },
    vaultSectionDrafts () {
      return this.vaultDraft.sections
    },
    vaultTierOptions () {
      const settings = this.vaultSettingsInfo && this.vaultSettingsInfo.settings
      if (!settings) return [{ label: 'Member', value: 'member' }]
      const plans = vaultPlanList(settings)
        .filter(plan => plan.enabled !== false && plan.id)
        .map(plan => ({ label: plan.title || plan.id, value: plan.id }))
      return plans.length ? plans : [{ label: 'Member', value: 'member' }]
    },
    vaultHasPremiumContent () {
      return Boolean(this.vaultSplit.premiumBody.trim() ||
        this.vaultSectionDrafts.some(section => section.body.trim()))
    },
    vaultBonusTierOptions () {
      return this.vaultTierOptions.filter(option => option.value !== 'member')
    },
    vaultCanAddTierSection () {
      return this.vaultBonusTierOptions.length > 0
    },
    vaultPublicWordCount () {
      return this.wordCount(this.vaultSplit.publicBody)
    },
    vaultPremiumWordCount () {
      const main = this.wordCount(this.vaultSplit.premiumBody)
      const extras = this.vaultSectionDrafts.reduce((total, section) => total + this.wordCount(section.body), 0)
      return main + extras
    },
    vaultLockHint () {
      if (!this.vaultEnabled || this.vaultMode === 'post') return ''
      if (!this.vaultHasMarker) {
        return 'Click “Start paid part here” where the free preview should end, then write the paid part below it.'
      }
      if (!this.vaultHasPremiumContent) {
        return 'Now write the paid part below the lock line. Everything above it stays public.'
      }
      return ''
    },
    vaultSizeHint () {
      if (!this.vaultHasPremiumContent) return ''
      if (this.vaultSize && this.vaultSize.tone === 'error') return this.vaultSize.message
      if (this.vaultSize && this.vaultSize.tone === 'warn') {
        return 'This is a long paid part. Banksia will split it into extra comments automatically.'
      }
      return 'Ready to encrypt this paid part.'
    },
    vaultHasMarker () {
      return Boolean(this.draft) && hasVaultMarker(this.draft.body)
    },
    vaultSize () {
      const body = this.vaultSplit.premiumBody
      const measured = this.vaultMeasure && this.vaultMeasure.ready && this.vaultMeasure.body === body
        ? this.vaultMeasure
        : null
      return describeVaultSize({
        plaintext: body,
        ...(measured
          ? {
              compressedBytes: measured.payloadBytes,
              comp: measured.comp,
              ciphertext: measured.ciphertextChars
            }
          : { measuring: true })
      })
    },
    vaultMediaWarning () {
      return this.vaultDraft.enabled && premiumMediaWarning(this.vaultSplit.premiumBody)
    },
    vaultEditFailureText () {
      const metadata = this.vaultEditPayloadMetadata()
      const kid = metadata && metadata.kid ? metadata.kid : 'this period'
      if (this.vaultEditPrefillCode === 'no-key') {
        return 'This vault has no ' + kid + ' content key. Import the original vault backup or use the device that published it. To start fresh, type new members-only text after the marker and publish; the section will be re-encrypted with the current key.'
      }
      if (this.vaultEditPrefillCode === 'verify') {
        return 'The decrypted text failed verification, so it was not loaded. The encrypted section is unchanged; you can type new members-only text after the marker to replace it with the current key.'
      }
      if (this.vaultEditPrefillCode === 'no-parts') {
        return 'The companion payload comments could not be loaded. To start fresh, type new members-only text after the marker and publish; the section will be re-encrypted with the current key.'
      }
      return 'This vault\'s ' + kid + ' key does not match this post, so the old section cannot be shown. Use the original vault backup or the device that published it, or type new members-only text after the marker and publish to replace the section with the current key.'
    },
    vaultEditPrefillHint () {
      if (!this.draft || !this.draft.editing || !this.vaultDraft.enabled) return ''
      if (this.vaultEditPrefillState === 'loading') return 'Decrypting members-only content…'
      if (this.vaultEditPrefillState === 'locked') {
        return 'This post has encrypted members-only content. Unlock the vault to load and edit it; leaving it locked keeps the existing section unchanged.'
      }
      if (this.vaultEditPrefillState === 'failed') return this.vaultEditFailureText
      return ''
    },
    vaultEditNotice () {
      if (!this.draft || !this.draft.editing || !this.vaultDraft.enabled) return ''
      if (this.vaultEditPrefillState === 'loading') return 'Decrypting members-only content…'
      if (this.vaultEditPrefillState === 'locked') {
        return 'Members-only content is encrypted. Unlock your vault to load and edit it.'
      }
      if (this.vaultEditPrefillState === 'failed') return this.vaultEditFailureText
      return ''
    },
    countdownLocal: {
      get () {
        return toLocalDateTimeInput(this.draft?.countdown)
      },
      set (value) {
        if (!this.draft) return
        this.draft.countdown = value ? fromLocalDateTimeInput(value) : ''
      }
    },
    countdownError () {
      if (!this.draft?.countdown) return ''
      const time = Date.parse(this.draft.countdown)
      if (!Number.isFinite(time)) return 'Enter a valid date and time.'
      if (time <= Date.now()) return 'Choose a future date and time.'
      return ''
    },
    tagCountLabel () {
      return (this.draft?.tags?.length || 0) + ' / ' + MAX_TAGS
    },
    uploadLimitLabel () {
      return 'Up to ' + Math.round(MAX_IMAGE_BYTES / (1024 * 1024)) + ' MB per image. Files over ' +
        Math.round(RECOMMENDED_IMAGE_BYTES / (1024 * 1024)) + ' MB may be slow to upload.'
    },
    canUpload () {
      return Boolean(this.loggedInUser)
    },
    uploadBusy () {
      return this.uploadItems.some(item =>
        item.status === 'queued' || item.status === 'signing' || item.status === 'uploading'
      )
    },
    uploadSummary () {
      return uploadQueueSummary(this.uploadItems)
    },
    uploadSummaryLabel () {
      const summary = this.uploadSummary
      if (!summary.total) return ''
      const parts = []
      if (summary.done) parts.push(summary.done + ' uploaded')
      if (summary.failed) parts.push(summary.failed + ' failed')
      if (summary.cancelled) parts.push(summary.cancelled + ' cancelled')
      if (summary.active) parts.push(summary.active + ' remaining')
      return parts.join(' · ')
    },
    missingBodyAltCount () {
      return this.draft ? missingAltImages(this.draft.body).length : 0
    },
    activeReceipt () {
      const draftId = this.draft?.id
      if (!draftId) return null
      return this.publishReceipts.find(receipt => receipt.draftId === draftId) || null
    },
    publishedReceipt () {
      if (this.publishedReceiptId) {
        const receipt = this.publishReceipts.find(item => item.id === this.publishedReceiptId)
        if (receipt) return receipt
      }
      if (!this.publishedInfo) return null
      return this.publishReceipts.find(item =>
        item.permlink === this.publishedInfo.permlink &&
        item.owner === String(this.loggedInUser || '').toLowerCase()
      ) || null
    },
    editDiff () {
      if (!this.isEditing || !this.editingOriginal || !this.draft) return null
      const originalTitle = String(this.editingOriginal.title || '')
      const currentTitle = String(this.draft.title || '')
      const titleChanged = originalTitle !== currentTitle
      const titleDiff = titleChanged
        ? computeRevisionDiff(originalTitle, currentTitle)
        : { lines: [], added: 0, removed: 0, changed: false }
      const bodyDiff = computeRevisionDiff(String(this.editingOriginal.body || ''), String(this.draft.body || ''))
      return {
        titleChanged,
        title: titleDiff,
        body: bodyDiff,
        added: bodyDiff.added + (titleChanged ? titleDiff.added : 0),
        removed: bodyDiff.removed + (titleChanged ? titleDiff.removed : 0),
        changed: titleChanged || bodyDiff.changed
      }
    },
    editDiffSummary () {
      if (!this.editDiff?.changed) return 'No changes since published'
      return '+' + this.editDiff.added + ' −' + this.editDiff.removed + ' lines since published'
    },
    previewIsStale () {
      return Boolean(this.draft) && this.previewBody !== this.draft.body
    },
    isHtmlMode () {
      return this.sourceMode === 'html'
    },
    guidance () {
      return draftLengthGuidance(this.draft && this.draft.body)
    },
    guidanceIcon () {
      switch (this.guidance.level) {
        case 'good': return 'check_circle'
        case 'short': return 'edit_note'
        case 'long': return 'schedule'
        case 'too-long': return 'error'
        default: return 'info'
      }
    },
    checklist () {
      if (!this.draft) return []
      const items = publishChecklist(this.draft, {
        username: this.loggedInUser,
        imageHealth: this.imageHealth
      })
      if (this.isProduct) {
        const validation = this.productValidation
        if (validation.errors.length) {
          items.push({
            id: 'product',
            label: 'Product',
            status: 'error',
            detail: validation.errors[0]
          })
        } else {
          const preview = productPreview({
            ...this.draft.product,
            title: this.draft.title
          })
          items.push({
            id: 'product',
            label: 'Product',
            status: 'ok',
            detail: preview.priceLabel + ' · ' + preview.statusLabel +
              (preview.subscription ? ' · every ' + preview.recurrenceHours + ' hours' : ' · one-time')
          })
        }
        if (validation.warnings.length) {
          items.push({
            id: 'productWarning',
            label: 'Product details',
            status: 'warn',
            detail: validation.warnings[0]
          })
        }
      }
      if (!this.isProduct && this.pollFields.enabled && !this.pollReadOnly) {
        const validation = this.pollValidation
        if (validation.errors.length) {
          items.push({
            id: 'poll',
            label: 'Poll',
            status: 'error',
            detail: validation.errors[0]
          })
        } else {
          const definition = validation.value
          items.push({
            id: 'poll',
            label: 'Poll',
            status: 'ok',
            detail: definition.choices.filter(choice => String(choice || '').trim()).length +
              ' choices · ' +
              (definition.interpretation === 'tokens' ? definition.token + ' weighted' : 'one account, one vote')
          })
        }
        if (validation.warnings.length) {
          items.push({
            id: 'pollWarning',
            label: 'Poll details',
            status: 'warn',
            detail: validation.warnings[0]
          })
        }
      }
      if (!this.isEditingComment && this.vaultDraft.enabled) {
        if (!this.vaultConfigured) {
          items.push({
            id: 'vaultConfig',
            label: 'Paid post',
            status: 'error',
            detail: 'Set up memberships for this blog in Settings → Blog.'
          })
        } else if (!this.vaultHasPremiumContent) {
          items.push({
            id: 'vaultPremium',
            label: 'Paid post',
            status: 'error',
            detail: 'Add the paid part below the lock line, or add a bonus section.'
          })
        } else if (this.vaultSize.tone === 'error') {
          items.push({
            id: 'vaultSize',
            label: 'Paid post',
            status: 'error',
            detail: this.vaultSize.message
          })
        } else {
          items.push({
            id: 'vault',
            label: 'Paid post',
            status: this.vaultSize.tone === 'warn' || !this.vaultUnlocked ? 'warn' : 'ok',
            detail: (this.vaultDraft.mode === 'post' ? 'Whole post paid · ' : 'Free preview + paid part · ') +
              (this.vaultSize.tone === 'warn' ? 'Split into extra comments automatically.' : 'Ready to encrypt.') +
              (this.vaultUnlocked ? '' : ' Enter your content passphrase before queueing.')
          })
        }

        // The published body is the teaser plus the marker, not the premium
        // plaintext. Check the 65,535-byte Hive limit against that public body
        // so a large companion-comment payload is not blocked by the draft size.
        const wholePost = this.vaultDraft.mode === 'post' && !this.vaultSplit.hasMarker
        const publicBody = wholePost
          ? ''
          : (this.vaultDraft.mode === 'section'
              ? joinVaultBody(this.vaultSplit.publicBody, 'section')
              : this.vaultSplit.publicBody)
        const publicBytes = byteLength(publicBody)
        const bodyItem = items.find(item => item.id === 'body')
        const nextBodyItem = publicBytes > MAX_BODY_BYTES
          ? {
              id: 'body',
              label: 'Body',
              status: 'error',
              detail: 'The public teaser is ' + publicBytes + ' bytes; the Hive limit is ' + MAX_BODY_BYTES + '.'
            }
          : !publicBody.trim()
            ? {
                id: 'body',
                label: 'Body',
                status: this.vaultDraft.mode === 'post' ? 'ok' : 'warn',
                detail: this.vaultDraft.mode === 'post'
                  ? 'Whole post encrypted; only the title is public.'
                  : 'No public teaser; readers see the paywall and the lock marker.'
              }
            : {
                id: 'body',
                label: 'Body',
                status: 'ok',
                detail: 'Public teaser: ' + publicBytes + ' / ' + MAX_BODY_BYTES + ' bytes'
              }
        if (bodyItem) Object.assign(bodyItem, nextBodyItem)
        else items.push(nextBodyItem)
      }
      return items.filter(item => {
        if (!item.dismissKey || item.status !== 'warn') return true
        return !this.dismissedChecklistWarnings.includes(item.dismissKey)
      })
    },
    /** Failures and warnings stay visible; passing checks collapse. */
    checklistIssues () {
      return this.checklist.filter(item => item.status !== 'ok')
    },
    checklistPassed () {
      return this.checklist.filter(item => item.status === 'ok')
    },
    checklistErrors () {
      return collectChecklistErrors(this.checklist)
    },
    dismissedWarningCount () {
      return this.dismissedChecklistWarnings.length
    },
    reviewSummary () {
      if (!this.draft) return []
      const draft = this.draft
      const tags = resolvedTags(draft)
      const split = draft.rewards.decline
        ? 'Rewards declined · 0.000 HBD cap'
        : ((draft.rewards.percentHbd === 10000
            ? '100% HBD'
            : draft.rewards.percentHbd === 0
              ? '100% HP'
              : (draft.rewards.percentHbd / 100) + '% HBD / ' + ((10000 - draft.rewards.percentHbd) / 100) + '% HP') +
          ' · cap ' + draft.rewards.maxAcceptedPayout)
      const rows = [
        { label: 'Title', value: draft.title.trim() || 'Untitled' },
        { label: 'Destination', value: draft.community ? '#' + draft.community : (resolveCategory(draft) ? '#' + resolveCategory(draft) : 'None') },
        { label: 'Tags', value: tags.length ? tags.map(tag => '#' + tag).join(' ') : 'None' },
        { label: 'Cover', value: this.coverImage ? (this.coverIsCustom ? 'Custom image' : 'First body image') : 'No image' },
        { label: 'Description', value: draft.description || '(auto from the opening paragraph)' },
        { label: 'Rewards', value: split },
        {
          label: 'Beneficiaries',
          value: draft.beneficiaries.length
            ? draft.beneficiaries.map(item => '@' + item.account + ' ' + (item.weight / 100) + '%').join(' · ')
            : 'None'
        },
        { label: 'AI disclosure', value: this.aiToolSummary }
      ]
      if (!this.isEditingComment) {
        rows.splice(2, 0, {
          label: 'Post URL',
          value: '@' + (draft.editing?.author || this.loggedInUser || 'you') + '/' + this.resolvedPermlink
        })
      }
      if (draft.countdown) rows.push({ label: 'Countdown', value: formatDate(draft.countdown) })
      if (!this.isProduct && this.pollFields.enabled) {
        if (this.pollReadOnly) {
          rows.push({ label: 'Poll', value: 'Published poll · definition unchanged by edits' })
        } else {
          const choices = this.pollFields.choices.filter(choice => String(choice || '').trim()).length
          rows.push({
            label: 'Poll',
            value: (this.pollFields.question || 'Untitled poll') + ' · ' + choices + ' choices' +
              (this.pollFields.interpretation === 'tokens' ? ' · ' + this.pollFields.token + ' weighted' : '')
          })
        }
      }
      if (draft.portfolio) rows.push({ label: 'Portfolio', value: 'Shown' })
      if (draft.collection) rows.push({ label: 'Collection', value: 'Flagged' })
      if (this.isProduct) {
        const preview = productPreview({ ...draft.product, title: draft.title })
        rows.push({
          label: 'Product',
          value: preview.priceLabel + ' · ' + preview.statusLabel +
            (preview.subscription ? ' · every ' + preview.recurrenceHours + ' hours' : ' · one-time')
        })
      }
      if (this.vaultDraft.enabled) {
        const bonus = this.vaultSectionDrafts.length
        rows.push({
          label: 'Paid post',
          value: (this.vaultDraft.mode === 'post' ? 'Whole post paid' : 'Free preview + paid part') +
            (bonus ? ' · ' + bonus + ' bonus section' + (bonus === 1 ? '' : 's') : '')
        })
      }
      if (draft.authorDisplay) rows.push({ label: 'Display author', value: draft.authorDisplay })
      if (draft.crossPost) rows.push({ label: 'Cross-post', value: '@' + draft.crossPost.author + '/' + draft.crossPost.permlink })
      if (draft.alsoReblog && this.postingToCommunity && !this.isEditing) {
        rows.push({ label: 'Blog', value: 'Also reblogged to your blog' })
      }
      return rows
    },
    /** The exact json_metadata the queue item will carry, merged like publish.js. */
    metadataPreview () {
      if (!this.draft) return '{}'
      const editing = this.draft.editing || null
      const previousMetadata = editing && editing.previousMetadata && typeof editing.previousMetadata === 'object'
        ? editing.previousMetadata
        : null
      const previous = previousMetadata ? stripManagedMetadata(previousMetadata) : {}
      // Turning product mode off removes the product keys an earlier edit wrote.
      const wasProduct = String(previousMetadata && previousMetadata.content_type || '').toLowerCase() === PRODUCT_CONTENT_TYPE
      if (wasProduct && !this.isProduct) {
        for (const key of PRODUCT_METADATA_KEYS) delete previous[key]
      }
      // The same for a poll: clearing the panel removes every poll key.
      const wasPoll = String(previousMetadata && previousMetadata.content_type || '').toLowerCase() === POLL_CONTENT_TYPE
      if (wasPoll && !this.pollFields.enabled) {
        for (const key of POLL_METADATA_KEYS) delete previous[key]
      }
      // Comment edits keep only the app/format marker over preserved keys.
      if (editing && editing.parentAuthor) {
        return JSON.stringify({ ...previous, app: 'banksia.io', format: 'markdown' }, null, 2)
      }
      // Vault metadata must be derived from the public teaser, never from the
      // members-only plaintext in the draft body.
      let previewSource = this.draft
      if (this.vaultDraft.enabled) {
        const wholePost = this.vaultDraft.mode === 'post' && !this.vaultSplit.hasMarker
        const previewBody = wholePost
          ? (this.draft.editing ? this.draft.body : '')
          : this.vaultSplit.publicBody
        previewSource = { ...this.draft, body: previewBody }
      }
      const next = buildPostMetadata(previewSource, {
        // Match publish.js: an existing poll definition is not rebuilt.
        preservePoll: wasPoll && !this.isProduct
      })
      if (this.vaultDraft.enabled) {
        next.banksia_vault = {
          v: 1,
          mode: this.vaultDraft.mode,
          note: 'ciphertext is added when you queue'
        }
      }
      // Edits keep an existing cover when the draft has no images of its own.
      if (!next.image && Array.isArray(previousMetadata?.image) && previousMetadata.image.length) {
        next.image = previousMetadata.image
      }
      return JSON.stringify({ ...previous, ...next }, null, 2)
    },
    canPublish () {
      if (!this.draft) return false
      if (this.isProduct && !this.productValidation.ok) return false
      return this.checklistErrors.length === 0
    },
    headings () {
      return this.draft ? markdownHeadings(this.draft.body) : []
    },
    isEditing () {
      return Boolean(this.draft && this.draft.editing)
    },
    /** Editing a reply: no title, no category, no reward settings. */
    isEditingComment () {
      return Boolean(this.draft && this.draft.editing && this.draft.editing.parentAuthor)
    },
    /** Product authoring is a top-level post mode; comment edits never use it. */
    isProduct () {
      return Boolean(
        this.draft &&
        this.draft.product &&
        this.draft.product.enabled &&
        !this.isEditingComment
      )
    },
    /** Only real community destinations offer the companion blog reblog. */
    postingToCommunity () {
      return Boolean(this.draft && /^hive-\d+$/.test(String(this.draft.community || '')))
    },
    visibleDrafts () {
      return visibleDraftsFor(this.drafts, this.loggedInUser)
    },
    filteredDrafts () {
      const query = this.draftSearch.trim().toLowerCase()
      const archived = this.draftView === 'archived'
      let source = this.visibleDrafts.filter(item => archived ? Boolean(item.archivedAt) : !item.archivedAt)
      if (query) {
        source = source.filter(item =>
          (item.title || '').toLowerCase().includes(query) ||
          (item.body || '').toLowerCase().includes(query)
        )
      } else {
        source = [...source]
      }
      const pinned = new Set(this.pinnedDraftIds)
      source.sort((a, b) => {
        const pinDiff = Number(pinned.has(b.id)) - Number(pinned.has(a.id))
        if (pinDiff) return pinDiff
        if (this.draftSort === 'title') {
          return draftDisplayTitle(a).localeCompare(draftDisplayTitle(b))
        }
        return Number(b.updatedAt) - Number(a.updatedAt)
      })
      return source
    },
    archivedDraftCount () {
      return this.visibleDrafts.filter(item => Boolean(item.archivedAt)).length
    },
    dueReminders () {
      const now = Date.now()
      return this.visibleDrafts
        .filter(item => !item.archivedAt && item.scheduledAt && Date.parse(item.scheduledAt) <= now)
        .sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt))
    },
    scheduledLabel () {
      if (!this.draft?.scheduledAt) return ''
      return dayjs(this.draft.scheduledAt).format('D MMM YYYY, HH:mm')
    },
    storageUsageLabel () {
      if (!this.storageBytes) return '0 KB'
      return (this.storageBytes / 1024).toFixed(this.storageBytes > 100 * 1024 ? 0 : 1) + ' KB'
    },
    tagSuggestions () {
      const base = ['hive', 'blog', 'writing', 'photography', 'art', 'dev', 'news', 'music']
      const suggested = suggestTopics({
        title: this.draft?.title || '',
        body: this.draft?.body || '',
        tags: this.draft?.tags || [],
        community: this.draft?.community || ''
      })
      const tags = new Map()
      for (const list of [this.recentTags, suggested, base]) {
        for (const tag of list) {
          const value = normalizeTag(tag)
          if (value && !tags.has(value)) tags.set(value, value)
        }
      }
      return [...tags.values()]
    },
    languageOptions () {
      const options = [
        { label: 'Auto — detect from tags and text', value: '' },
        ...SUPPORTED_LOCALES.map(locale => ({ label: locale.label, value: locale.htmlLang.toLowerCase() }))
      ]
      // Preserve a tag an earlier client wrote even when it is not one of the
      // interface locales, so opening the editor does not silently drop it.
      const current = normalizeLanguageTag(this.draft?.language)
      if (current && !options.some(option => option.value === current)) {
        options.push({ label: current.toUpperCase(), value: current })
      }
      return options
    },
    allCommunityOptions () {
      return buildCommunityPickerOptions({
        subscriptions: this.$hiveStore.user.communities || [],
        recent: this.recentCommunities,
        info: { ...this.communityStats, ...(this.$hiveStore.communityInfo || {}) },
        selected: this.draft?.community || '',
        owner: this.loggedInUser
      })
    },
    selectedCommunity () {
      const selected = normalizeTag(this.draft?.community)
      return this.allCommunityOptions.find(option => option.value === selected) ||
        this.allCommunityOptions[0] ||
        null
    },
    communityWarning () {
      const participation = communityParticipationWarning(this.selectedCommunity)
      if (participation) return participation
      return communitySubscriptionWarning(this.draft?.community, {
        subscriptions: this.$hiveStore.user.communities || [],
        owner: this.loggedInUser,
        loaded: this.communityLoadedFor === this.loggedInUser
      })
    },
    saveLabel () {
      if (this.saveState === 'error') return 'Draft not saved — storage unavailable'
      if (this.saveState === 'saving') return 'Saving…'
      if (this.saveState === 'dirty') return this.autosaveEnabled ? 'Unsaved changes' : 'Unsaved changes — autosave off'
      if (this.lastSavedAt) return 'Saved ' + dayjs(this.lastSavedAt).format('HH:mm')
      return 'Not saved yet'
    },
    beneTotal () {
      return (this.draft?.beneficiaries || []).reduce((total, item) => {
        const value = Number(item.weight)
        return total + (Number.isFinite(value) ? Math.max(0, value) : 0)
      }, 0) / 100
    },
    canAddBeneficiary () {
      const account = this.newBeneAccount.trim().toLowerCase()
      const percent = Number(this.newBenePercent)
      return ACCOUNT_RE.test(account) &&
        !(this.draft?.beneficiaries || []).some(item => item.account === account) &&
        (this.draft?.beneficiaries || []).length < MAX_BENEFICIARIES &&
        Number.isFinite(percent) && percent > 0 && percent <= 100 &&
        this.beneTotal + percent <= 100
    },
    grammarSegments () {
      if (!this.draft || this.isHtmlMode || !this.grammarLints.length) return []
      return buildHighlightSegments(this.draft.body, this.grammarLints)
    },
    dictationGhost () {
      if (!this.draft || this.isHtmlMode) return ''
      const text = String(dictationState.liveText || '')
      if (!text || !dictationState.liveActive) return ''
      if (this.dictationInsert == null || this.dictationInsert !== this.draft.body.length) return ''
      const body = this.draft.body
      return (body && !/\s$/.test(body) ? ' ' : '') + text
    }
  },
  watch: {
    draft: {
      deep: true,
      handler () {
        if (!this.draft) return
        this.scheduleAutosave()
      }
    },
    '$hiveStore.queueEntries': {
      deep: true,
      handler () {
        this.reconcilePublishReceipts()
      }
    },
    loggedInUser (value, previous) {
      if (value === previous) return
      // Do not leave another account's active draft in the editor after a
      // login switch. The previous draft stays in storage under its owner.
      if (this.draft && this.draft.owner && this.draft.owner !== (value || '')) {
        const initial = value
          ? pickInitialDraft(this.drafts, value, '', this.blankDraft())
          : this.blankDraft()
        this.setActiveDraft(initial)
        this.$router.replace({ name: 'compose', params: initial.id ? { draftId: initial.id } : {} }).catch(() => {})
      }
      this.communityLoadedFor = null
      this.publishReceipts = readPublishReceipts(LocalStorage, value || '')
      this.reconcilePublishReceipts()
      this.loadCommunitySubscriptions()
      this.loadUploadHistory()
      this.loadSnippets()
      this.loadTemplates()
      this.loadPinnedDrafts()
      this.loadRecentValues()
      this.loadChecklistWarnings()
      this.vaultPassphrase = ''
      this.vaultAccount = null
      this.vaultAccountFor = null
      this.vaultPreviewOpen = false
      this.loadVaultAccount()
      this.communityStats = {}
      this.communityStatsLoadedFor = null
      this.communityFilter = ''
      this.communityOptionsShown = this.allCommunityOptions
    },
    imageProbeKey: {
      immediate: true,
      handler () {
        this.scheduleImageProbe()
      }
    },
    allCommunityOptions: {
      deep: true,
      handler (list) {
        this.communityOptionsShown = this.communityFilter
          ? filterCommunityOptions(list, this.communityFilter)
          : list
      }
    },
    '$route.params.draftId' () {
      this.applyPageMeta()
    },
    'draft.body' () {
      this.schedulePreview()
      this.closeGrammarFix()
      this.$nextTick(this.syncGrammarScroll)
    },
    'draft.aiDisclosure' (value) {
      if (!this.draft || value === 'ai') return
      // Choosing "Not declared" or "No AI used" must not leave stale AI flags
      // behind; the publisher writes only one side of the disclosure.
      this.draft.aiTools = defaultAiTools()
    },
    'dictationState.status' (status) {
      if (status === 'idle' || status === 'error') this.dictationInsert = null
    },
    'dictationState.startedAt' (value) {
      if (value) this.prepareDictationInsert()
    },
    grammarLints () {
      this.$nextTick(this.syncGrammarScroll)
    },
    'vaultSplit.premiumBody': {
      immediate: true,
      handler () {
        this.scheduleVaultMeasure()
      }
    },
    'draft.community' (value) {
      const tag = normalizeTag(value)
      if (!tag) return
      if (this.communityStats[tag] || this.$hiveStore.communityInfo[tag]) return
      this.$hiveStore.getCommunityInfo(tag)
    },
    mode (value, previous) {
      if (previous === 'visual' && this.$refs.visualEditor) this.$refs.visualEditor.flush()
      this.closeGrammarFix()
      if (value !== 'write' && value !== 'visual' && this.autoUpdatePreview) this.refreshPreview()
    },
    autoUpdatePreview (value) {
      LocalStorage.set('composeAutoPreview', value === true)
      if (value) this.refreshPreview()
    },
    autosaveEnabled (value) {
      LocalStorage.set('composeAutosave', value === true)
      if (value) {
        this.scheduleAutosave()
        return
      }
      // Save once when the writer turns autosave off so the switch itself
      // cannot lose the work on the screen.
      if (this.draft && draftHasContent(this.draft) && this.snapshotDraft(this.draft) !== this.lastSavedSnapshot) {
        this.saveDraft({ silent: true })
      }
    },
    previewEmbeds (value) {
      LocalStorage.set('composePreviewEmbeds', value === true)
    },
    convertHiveLinks (value) {
      LocalStorage.set('composeConvertHiveLinks', value === true)
    },
    topDownPreview (value) {
      LocalStorage.set('composeTopDownPreview', value === true)
    },
    sourceMode (value, previous) {
      this.closeGrammarFix()
      if (this.mode === 'visual' && this.draft && this.$refs.visualEditor && value !== previous) {
        const converted = previous === 'html'
          ? this.$refs.visualEditor.getMarkdown()
          : this.$refs.visualEditor.getHtml()
        if (typeof converted === 'string') {
          this.draft.body = converted
          this.$refs.visualEditor.setSource(converted, value)
        }
      }
      LocalStorage.set('composeSourceMode', value === 'html' ? 'html' : 'markdown')
    },
    centerImages (value) {
      LocalStorage.set('composeCenterImages', value === true)
    }
  },
  created () {
    this.hydrate()
    this.dictationUnsubscribe = dictationController.subscribe(text => {
      this.insertDictationTranscript(text)
    })
  },
  mounted () {
    this.applyPageMeta()
    window.addEventListener('scroll', this.closeGrammarFix, { passive: true })
    document.addEventListener('pointerdown', this.onGrammarPointerDown)
    this.loadCommunitySubscriptions()
    this.loadUploadHistory()
    this.loadSnippets()
    this.loadTemplates()
    this.loadPinnedDrafts()
    this.loadRecentValues()
    this.loadChecklistWarnings()
    this.loadVaultAccount()
    this.refreshStorageUsage()
    this.reconcilePublishReceipts()
    this.consumeLaunchQueue()
    window.addEventListener('keydown', this.onGlobalKeydown)
    window.addEventListener('beforeunload', this.onBeforeUnload)
    window.addEventListener('storage', this.onStorageChange)
    document.addEventListener('visibilitychange', this.onVisibilityChange)
  },
  beforeUnmount () {
    this.shareLaunchActive = false
    this.flushAutosave()
    if (this.previewTimer) clearTimeout(this.previewTimer)
    if (this.imageProbeTimer) clearTimeout(this.imageProbeTimer)
    if (this.vaultMeasureTimer) clearTimeout(this.vaultMeasureTimer)
    if (this.dictationUnsubscribe) this.dictationUnsubscribe()
    dictationController.dispose()
    grammarController.dispose()
    window.removeEventListener('keydown', this.onGlobalKeydown)
    window.removeEventListener('beforeunload', this.onBeforeUnload)
    window.removeEventListener('storage', this.onStorageChange)
    window.removeEventListener('scroll', this.closeGrammarFix)
    document.removeEventListener('pointerdown', this.onGrammarPointerDown)
    document.removeEventListener('visibilitychange', this.onVisibilityChange)
  },
  beforeRouteLeave (to, from, next) {
    if (!this.hasUnsavedDraft()) {
      next()
      return
    }
    // With autosave on the leave is a normal end of the debounce window; flush
    // and go. With autosave off, or when storage just failed, ask first.
    if (this.autosaveEnabled && this.flushAutosave() !== false) {
      next()
      return
    }
    this.leaveNext = next
    this.leavePromptOpen = true
  },
  methods: {
    applyPageMeta () {
      const draftId = this.$route?.params?.draftId
      setPageMeta(draftId
        ? {
            title: 'Edit draft — banksia.io',
            description: 'Edit a local Hive draft in Banksia before publishing.',
            url: '/compose/' + draftId,
            noindex: true
          }
        : {
            title: 'Write a Hive post — drafts, preview and publishing',
            description: 'Compose a Hive post with local drafts, markdown preview, media uploads, community selection, beneficiaries, a publish checklist and posting-key signing.',
            url: '/compose'
          })
    },
    wordCount,
    draftDisplayTitle,
    draftHasContent,
    async loadCommunitySubscriptions () {
      const user = this.loggedInUser
      if (!user || this.communityLoadedFor === user) return
      this.communityLoading = true
      try {
        await this.$hiveStore.getCommunitySubscriptions(user)
        this.communityLoadedFor = user
        this.ensureCommunityStats()
      } catch (error) {
        console.error('Failed to load community subscriptions', error)
      } finally {
        this.communityLoading = false
      }
    },
    onCommunityPopupShow () {
      this.communityFilter = ''
      this.communityOptionsShown = this.allCommunityOptions
      this.ensureCommunityStats()
    },
    onCommunityFilter (value, update) {
      this.communityFilter = String(value || '')
      update(() => {
        this.communityOptionsShown = this.communityFilter
          ? filterCommunityOptions(this.allCommunityOptions, this.communityFilter)
          : this.allCommunityOptions
      })
    },
    async ensureCommunityStats () {
      const user = this.loggedInUser
      if (!user || this.communityStatsLoadedFor === user) return
      const rows = normalizeSubscriptionRows(this.$hiveStore.user.communities)
      if (!rows.length) return
      this.communityStatsLoadedFor = user
      try {
        const stats = await fetchCommunityInfoBatch(rows.map(row => row.name), {
          limit: 40,
          maxPages: 4,
          fallback: false,
          titleFor: name => rows.find(row => row.name === name)?.title || name
        })
        if (this.loggedInUser === user) this.communityStats = stats || {}
      } catch {
        if (this.loggedInUser === user) this.communityStats = {}
      }
    },
    formatCommunitySubscribers (value) {
      const number = Number(value)
      if (!Number.isFinite(number) || number <= 0) return ''
      return formatNumber(number)
    },
    loadUploadHistory () {
      this.recentUploads = readUploadHistory(LocalStorage, this.loggedInUser)
    },
    loadSnippets () {
      this.snippets = readSnippets(LocalStorage, this.loggedInUser)
    },
    loadTemplates () {
      this.templates = readTemplates(LocalStorage, this.loggedInUser)
    },
    loadPinnedDrafts () {
      this.pinnedDraftIds = readPinnedDraftIds(LocalStorage, this.loggedInUser)
    },
    loadRecentValues () {
      this.recentCommunities = readRecentValues(LocalStorage, 'communities', this.loggedInUser, 8)
      this.recentTags = readRecentValues(LocalStorage, 'tags', this.loggedInUser, 12)
    },
    loadChecklistWarnings () {
      this.dismissedChecklistWarnings = readDismissedWarnings(LocalStorage, this.loggedInUser)
    },
    async loadVaultAccount () {
      const user = this.loggedInUser
      if (!user) {
        this.vaultAccount = null
        this.vaultAccountFor = null
        return
      }
      if (this.vaultAccountFor === user && this.vaultAccount) return
      try {
        const cached = this.$hiveStore.accounts && this.$hiveStore.accounts[user]
        if (cached) {
          this.vaultAccount = cached
        } else {
          if (typeof this.$hiveStore.getAccount === 'function') {
            await this.$hiveStore.getAccount(user)
          }
          this.vaultAccount = (this.$hiveStore.accounts && this.$hiveStore.accounts[user]) || await fetchAccount(user)
        }
        this.vaultAccountFor = user
      } catch (error) {
        console.error('Failed to load blog settings for members-only publishing', error)
        this.vaultAccount = null
        this.vaultAccountFor = user
      }
      await this.refreshVaultPasskeySlots()
    },
    async refreshVaultPasskeySlots () {
      const user = this.loggedInUser
      if (!user) {
        this.vaultPasskeySlots = []
        return
      }
      try {
        const tools = await this.vaultTools()
        this.vaultPasskeySlots = tools.publicCreatorPasskeySlots(tools.readCreatorPasskey(user))
      } catch {
        this.vaultPasskeySlots = []
      }
    },
    /** Load the on-demand vault unlock/bulletin/relay modules. */
    vaultTools () {
      return loadVaultTools()
    },
    async ensureVaultUnlocked () {
      if (!this.loggedInUser) throw new Error('Log in with Keychain, SmartLock or HiveAuth first.')
      const {
        prepareVaultPeriods,
        saveCreatorVault,
        unlockCreatorVaultWithPasskey
      } = await this.vaultTools()
      let passphrase = String(this.vaultPassphrase || '')
      let unlockedNow = false
      let vault = isCreatorVaultUnlocked(this.loggedInUser)
        ? getCreatorVault(this.loggedInUser)
        : null
      if (!vault) {
        if (!passphrase) throw new Error('Enter your vault passphrase to unlock members-only publishing.')
        vault = await unlockCreatorVault(this.loggedInUser, passphrase)
        unlockedNow = true
      }
      let prepared = prepareVaultPeriods(vault)
      // An unlocked session without a cached passphrase can still persist a
      // new month's pre-issued keys through an enrolled passkey.
      if (prepared.changed && !passphrase && this.vaultPasskeySlots.length) {
        try {
          const result = await unlockCreatorVaultWithPasskey({ account: this.loggedInUser })
          passphrase = result.passphrase
          vault = result.vault
          unlockedNow = true
          prepared = prepareVaultPeriods(vault)
        } catch {
          // Fall through to the clear passphrase error below.
        }
      }
      if (prepared.changed) {
        // Rotation is lazy: the first publish in a new period saves the fresh
        // content/ring keys with the passphrase already supplied, and only
        // then lets the post be encrypted. No monthly reminder is needed.
        if (!passphrase) {
          throw new Error('A new access period has started. Enter your vault passphrase or use a passkey to refresh it, then publish again.')
        }
        await saveCreatorVault(this.loggedInUser, prepared.vault, passphrase)
        vault = setCreatorVaultSession(this.loggedInUser, prepared.vault) || prepared.vault
      }
      if (unlockedNow || prepared.changed) {
        this.vaultPassphrase = ''
        this.vaultSessionTick += 1
        this.queueRelayRefresh(vault)
      }
      return vault
    },
    /**
     * Retry an upload that failed after a previous lazy rotation, so a creator
     * who publishes again before opening the dashboard is not left with a stale
     * relay bundle.
     */
    async retryRelayRefreshIfNeeded (vault) {
      if (!vault || !this.loggedInUser) return
      let tools
      try {
        tools = await this.vaultTools()
      } catch {
        // Relay syncing is best-effort; the dashboard retries from the pending
        // flag, so a failed lazy import must not block publishing.
        return
      }
      const state = tools.readRelayState(this.loggedInUser)
      if (!state.pendingUpload) return
      if (tools.relayNeedsBundle({ state, vault })) this.queueRelayRefresh(vault)
    },
    /**
     * Keep the managed relay current after a lazy rotation without making the
     * author wait on the upload. The pending flag is written before the network
     * call, so a closed tab is retried from the vault dashboard next time.
     */
    queueRelayRefresh (vault) {
      const account = this.loggedInUser
      if (!account || !vault) return
      Promise.resolve().then(async () => {
        try {
          const {
            parseRelayAccountStatus,
            normalizePortalUrl,
            readRelayState,
            relayCertificateFromAccount,
            syncRelayBundle,
            writeRelayState
          } = await this.vaultTools()
          if (!this.vaultAccount) await this.loadVaultAccount()
          let relay = relayCertificateFromAccount(this.vaultAccount)
          if (!relay) {
            // A certificate created moments ago may not be in the cached
            // account yet; read once from chain before giving up.
            const fresh = await fetchAccount(account, { force: true })
            relay = relayCertificateFromAccount(fresh)
          }
          if (!relay) return
          const state = readRelayState(account)
          let portalUrl = normalizePortalUrl(state.portalUrl)
          let relayPublicKey = null
          try {
            const relayAccount = await fetchAccount(relay.delegate_account)
            const status = parseRelayAccountStatus(relayAccount)
            if (status) {
              if (status.portal) portalUrl = normalizePortalUrl(status.portal) || portalUrl
              relayPublicKey = status.bundleKey || null
            }
          } catch {
            // Fall back to the recorded portal and passphrase upload.
          }
          if (!portalUrl) return
          writeRelayState(account, {
            relayAccount: relay.delegate_account,
            portalUrl,
            certExpiresAt: relay.notAfter,
            pendingUpload: true
          })
          const result = await syncRelayBundle({
            blog: account,
            relayAccount: relay.delegate_account,
            vault,
            portalUrl,
            ringId: typeof vault.ringId === 'string' ? vault.ringId : '',
            relayPublicKey
          })
          if (result.ok) {
            writeRelayState(account, {
              relayAccount: relay.delegate_account,
              portalUrl,
              uploadedPeriod: result.period,
              uploadedPreissuePeriod: result.preissuedPeriod || '',
              bundleEncryption: result.encryption || '',
              uploadedAt: result.uploadedAt,
              certExpiresAt: relay.notAfter,
              pendingUpload: false,
              lastClaim: 'paid',
              lastError: ''
            })
          } else {
            writeRelayState(account, {
              relayAccount: relay.delegate_account,
              portalUrl,
              pendingUpload: true,
              lastError: result.message,
              ...(result.reason === 'payment' ? { lastClaim: 'unpaid' } : {})
            })
          }
        } catch {
          // The dashboard retries from the pending flag.
        }
      })
    },
    async unlockVaultWithPasskeyFromComposer () {
      if (this.vaultUnlocking) return
      this.vaultUnlocking = true
      try {
        const tools = await this.vaultTools()
        const result = await tools.unlockCreatorVaultWithPasskey({ account: this.loggedInUser })
        const prepared = tools.prepareVaultPeriods(result.vault)
        if (prepared.changed) {
          await tools.saveCreatorVault(this.loggedInUser, prepared.vault, result.passphrase)
        }
        const vault = setCreatorVaultSession(this.loggedInUser, prepared.vault) || prepared.vault
        this.vaultPassphrase = ''
        this.vaultSessionTick += 1
        this.vaultPasskeySlots = tools.publicCreatorPasskeySlots(tools.readCreatorPasskey(this.loggedInUser))
        this.queueRelayRefresh(vault)
        await this.hydrateVaultEditPlaintext()
        this.$q.notify({
          type: 'positive',
          message: 'Vault unlocked',
          caption: 'Unlocked with a passkey for this session.'
        })
      } catch (error) {
        this.$q.notify({
          type: 'negative',
          message: 'Could not unlock the vault with a passkey',
          caption: error && error.message ? error.message : ''
        })
      } finally {
        this.vaultUnlocking = false
      }
    },
    async unlockVaultFromComposer () {
      if (this.vaultUnlocking) return
      this.vaultUnlocking = true
      try {
        await this.ensureVaultUnlocked()
        await this.hydrateVaultEditPlaintext()
        this.$q.notify({
          type: 'positive',
          message: 'Vault unlocked',
          caption: 'Keys stay in memory for this session.'
        })
      } catch (error) {
        this.$q.notify({ type: 'negative', message: 'Could not unlock the vault', caption: error.message })
      } finally {
        this.vaultUnlocking = false
      }
    },
    /** Block publishing when the unlocked vault does not match the access bulletin. */
    async assertVaultMatchesBulletin (vault, settings) {
      if (!vault) return
      const { resolveBulletin, verifyBulletin } = await this.vaultTools()
      let resolved
      try {
        resolved = await resolveBulletin({
          blog: this.loggedInUser,
          settings,
          allowRelay: true,
          force: true
        })
      } catch {
        return
      }
      const bulletin = resolved && resolved.bulletin
      if (!bulletin || !bulletin.ringId) return
      const verified = await verifyBulletin({ bulletin, allowDelegation: true })
      if (!verified.ok) return
      if (vaultMatchesBulletin(vault, bulletin)) return
      const pointer = resolved.pointer && resolved.pointer.permlink
        ? resolved.pointer.permlink
        : 'the latest bulletin'
      throw new Error('This vault does not match the current access bulletin (' + pointer + '). Readers would not be able to decrypt this post. Import the vault that matches the bulletin, or issue a new bulletin from the vault dashboard first.')
    },
    /** Bring the vault panel into view and focus the passphrase field. */
    focusVaultUnlock () {
      const target = typeof document !== 'undefined'
        ? document.getElementById('compose-vault-title')
        : null
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
      const input = this.$refs.vaultPassphraseInput
      if (input && typeof input.focus === 'function') input.focus()
    },
    /** Put the cursor at the end of the body so a replacement section starts after the marker. */
    focusVaultReplacement () {
      const textarea = this.$refs.body
      if (!textarea || !this.draft) return
      const end = this.draft.body.length
      textarea.focus()
      if (typeof textarea.setSelectionRange === 'function') textarea.setSelectionRange(end, end)
      if (typeof textarea.scrollIntoView === 'function') {
        textarea.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    },
    /** The `banksia_vault` block of the post this draft is editing, if any. */
    vaultEditPayloadMetadata () {
      const editing = this.draft && this.draft.editing
      const previous = editing && editing.previousMetadata
      const metadata = previous && previous.banksia_vault
      return metadata && typeof metadata === 'object' && !Array.isArray(metadata) ? metadata : null
    },
    /**
     * Pull the decrypted members-only text back into the editor.
     *
     * The published body stops at the lock marker, so an edit starts with only
     * the teaser. When the creator's vault is unlocked we append the plaintext
     * after the marker; when it is locked we leave the body alone and the
     * publish path preserves the existing ciphertext.
     */
    async hydrateVaultEditPlaintext () {
      const draft = this.draft
      const editing = draft && draft.editing
      if (!editing || !this.loggedInUser) return
      if (!this.vaultEditPayloadMetadata()) return

      const key = editing.author + '/' + editing.permlink
      if (this.vaultEditPrefillKey === key && this.vaultEditPrefillState === 'loaded') return
      // Never overwrite text the writer already typed after the marker.
      if (this.vaultSplit.premiumBody.trim()) {
        this.vaultEditPrefillKey = key
        this.vaultEditPrefillState = 'loaded'
        return
      }

      const vault = getCreatorVault(this.loggedInUser)
      if (!vault) {
        this.vaultEditPrefillState = 'locked'
        return
      }

      this.vaultEditPrefillState = 'loading'
      this.vaultEditPrefillCode = ''
      const { loadVaultParts } = await this.vaultTools()
      const result = await decryptVaultForEditStatus({
        account: this.loggedInUser,
        permlink: editing.permlink,
        metadata: editing.previousMetadata,
        vault,
        loadParts: loadVaultParts
      })
      // The writer may have switched drafts while a large payload was fetching.
      if (this.draft !== draft) return
      if (!result.ok) {
        this.vaultEditPrefillKey = key
        this.vaultEditPrefillState = 'failed'
        this.vaultEditPrefillCode = result.code || 'decrypt'
        return
      }
      const plaintext = result.plaintext
      if (!this.vaultSplit.premiumBody.trim()) {
        this.draft.body = joinVaultEditBody(this.draft.body, plaintext)
      }
      const extraSections = Array.isArray(result.sections)
        ? result.sections
            .filter(section => section.id !== 'main')
            .map(section => ({
              id: section.id,
              tier: section.tier || 'member',
              title: section.title || '',
              body: section.plaintext || ''
            }))
        : []
      if (extraSections.length && !this.vaultSectionDrafts.some(section => section.body.trim())) {
        this.draft.vault = { ...this.vaultDraft, sections: extraSections }
      }
      this.vaultEditPrefillKey = key
      this.vaultEditPrefillState = 'loaded'
      this.vaultEditPrefillCode = ''
    },
    setVaultEnabled (value) {
      const enabled = value === true
      this.vaultEnabled = enabled
      if (!enabled || !this.draft) return
      if (this.vaultMode === 'section' && !this.vaultHasMarker) this.insertVaultLock()
    },
    setVaultMode (value) {
      const mode = value === 'post' ? 'post' : 'section'
      this.vaultMode = mode
      if (!this.draft) return
      if (mode === 'post') {
        if (this.vaultHasMarker) this.draft.body = removeVaultMarker(this.draft.body)
        return
      }
      if (!this.vaultHasMarker) this.insertVaultLock()
    },
    vaultTierLabel (tier) {
      const match = this.vaultTierOptions.find(option => option.value === tier)
      return (match && match.label) || (tier === 'member' ? 'members' : tier)
    },
    addVaultTierSection () {
      if (!this.draft) return
      const sections = [...this.vaultSectionDrafts]
      const used = new Set(sections.map(section => section.id))
      let index = sections.length + 1
      let id = 's' + index
      while (used.has(id)) id = 's' + (++index)
      const preferred = this.vaultBonusTierOptions[0] || this.vaultTierOptions[0]
      const tier = preferred ? preferred.value : 'member'
      sections.push({ id, tier, title: 'For ' + this.vaultTierLabel(tier), body: '' })
      this.draft.vault = { ...this.vaultDraft, sections }
    },
    patchVaultSection (index, changes) {
      if (!this.draft) return
      const sections = this.vaultSectionDrafts.map(section => ({ ...section }))
      if (!sections[index]) return
      sections[index] = { ...sections[index], ...changes }
      this.draft.vault = { ...this.vaultDraft, sections }
    },
    removeVaultSection (index) {
      if (!this.draft) return
      const sections = this.vaultSectionDrafts.filter((section, position) => position !== index)
      this.draft.vault = { ...this.vaultDraft, sections }
    },
    insertVaultLock () {
      if (!this.draft) return
      if (this.vaultMode !== 'section') this.vaultMode = 'section'
      const textarea = this.$refs.body
      const start = textarea && Number.isInteger(textarea.selectionStart)
        ? textarea.selectionStart
        : Number(this.savedSelection && this.savedSelection.start) || this.draft.body.length
      const existing = vaultMarkerIndex(this.draft.body)
      if (existing === -1) {
        this.draft.body = insertVaultMarker(this.draft.body, start)
      } else {
        // Move the existing lock instead of stacking a second marker.
        const withoutMarker = removeVaultMarker(this.draft.body)
        const target = existing < start ? start - VAULT_MARKER.length : start
        this.draft.body = insertVaultMarker(withoutMarker, target)
      }
      this.draft.vault = { ...this.vaultDraft, enabled: true }
      this.$nextTick(() => {
        const element = this.$refs.body
        if (!element) return
        const cursor = Math.min(start + VAULT_MARKER.length, this.draft.body.length)
        element.focus()
        element.setSelectionRange(cursor, cursor)
      })
    },
    async previewVaultContent () {
      if (!this.draft) return
      const info = this.vaultSettingsInfo
      try {
        if (!info.enabled) throw new Error('Vault is not configured for this blog.')
        const vault = await this.ensureVaultUnlocked()
        const permlink = this.resolvedPermlink
        const prepared = await prepareVaultPublish({
          account: this.loggedInUser,
          permlink,
          draft: this.draft,
          vault,
          settings: info.settings
        })
        this.vaultPreviewBody = [
          prepared.premiumBody,
          ...(prepared.sections || [])
            .filter(section => section.id !== 'main' && section.plaintext)
            .map(section => (section.title ? '## ' + section.title + '\n\n' : '') + section.plaintext)
        ].filter(Boolean).join('\n\n')
        this.vaultPreviewInfo = {
          transport: prepared.transport,
          plaintextBytes: prepared.plaintextBytes,
          ciphertextChars: prepared.ciphertextChars
        }
        this.vaultPreviewOpen = true
      } catch (error) {
        this.$q.notify({
          type: 'negative',
          message: 'Could not preview members-only content',
          caption: error.message
        })
      }
    },
    scheduleImageProbe () {
      if (this.imageProbeTimer) clearTimeout(this.imageProbeTimer)
      if (!this.imageProbeKey) {
        this.imageProbeRun += 1
        this.imageProbeTimer = null
        this.imageHealth = null
        return
      }
      this.imageProbeTimer = setTimeout(() => {
        this.imageProbeTimer = null
        this.runImageProbe()
      }, 500)
    },
    async runImageProbe () {
      const key = this.imageProbeKey
      if (!key) {
        this.imageHealth = null
        return
      }
      const run = ++this.imageProbeRun
      const health = await probeImageHealth(key.split('\n'), { coverUrl: this.coverImage })
      if (run !== this.imageProbeRun || key !== this.imageProbeKey) return
      this.imageHealth = health
    },
    dismissChecklistItem (item) {
      const key = item && item.dismissKey
      if (!key) return
      this.dismissedChecklistWarnings = dismissWarning(LocalStorage, this.loggedInUser, key)
      this.$q.notify({
        type: 'info',
        message: 'Warning hidden',
        caption: 'Use Restore hidden warnings in the checklist to show it again.'
      })
    },
    restoreChecklistWarnings () {
      this.dismissedChecklistWarnings = restoreDismissedWarnings(LocalStorage, this.loggedInUser)
      this.$q.notify({ type: 'positive', message: 'Checklist warnings restored' })
    },
    rememberCommunity (value) {
      const tag = normalizeTag(value)
      if (!tag) return
      this.recentCommunities = rememberRecentValue(LocalStorage, 'communities', this.loggedInUser, tag, 8)
    },
    rememberTags (tags = this.draft?.tags) {
      for (const tag of Array.isArray(tags) ? tags : []) {
        this.recentTags = rememberRecentValue(LocalStorage, 'tags', this.loggedInUser, tag, 12)
      }
    },
    onBeneficiaryFilter (value, update) {
      const query = String(value || '').trim().toLowerCase()
      if (this.beneficiarySearchTimer) clearTimeout(this.beneficiarySearchTimer)
      if (!query) {
        update([])
        this.beneficiarySearching = false
        return
      }
      this.beneficiarySearching = true
      this.beneficiarySearchTimer = setTimeout(async () => {
        try {
          const accounts = await fetchAccountNameSearch(query, 6)
          update((Array.isArray(accounts) ? accounts : [])
            .map(account => account.name)
            .filter(Boolean))
        } catch {
          update([])
        } finally {
          this.beneficiarySearching = false
        }
      }, 250)
    },
    onNewBeneficiaryValue (value, done) {
      done(value, 'add-unique')
    },
    applyDefaultBeneficiaries () {
      if (!this.draft) return
      const defaults = normalizeBeneficiaries((this.$hiveStore.user.settings.beneficiary || []).map(item => ({
        account: item.account,
        weight: item.weight
      })))
      this.draft.beneficiaries = defaults
      this.$q.notify({
        message: defaults.length ? 'Default beneficiaries applied' : 'No default beneficiaries are configured'
      })
    },
    removeAllBeneficiaries () {
      if (!this.draft) return
      this.draft.beneficiaries = []
      this.$q.notify({ message: 'Beneficiaries removed for this draft' })
    },
    saveBeneficiariesAsDefaults () {
      if (!this.draft) return
      const beneficiary = this.draft.beneficiaries.map(item => ({
        account: item.account,
        weight: item.weight
      }))
      this.$hiveStore.updateSettings({
        ...this.$hiveStore.user.settings,
        beneficiary
      })
      this.$q.notify({
        type: 'positive',
        message: 'Beneficiary defaults saved',
        caption: beneficiary.length ? 'New drafts will start with these beneficiaries.' : 'New drafts will start with no beneficiaries.'
      })
    },
    moveTag (index, delta) {
      if (!this.draft) return
      const next = index + delta
      if (index < 0 || next < 0 || next >= this.draft.tags.length) return
      const tags = [...this.draft.tags]
      const [tag] = tags.splice(index, 1)
      tags.splice(next, 0, tag)
      this.draft.tags = tags
    },
    reorderTag (from, to) {
      if (!this.draft) return
      const tags = [...this.draft.tags]
      if (from < 0 || to < 0 || from >= tags.length || to >= tags.length || from === to) return
      const [tag] = tags.splice(from, 1)
      tags.splice(to, 0, tag)
      this.draft.tags = tags
    },
    startTagDrag (index, event) {
      this.dragTagIndex = index
      this.dragTagOver = index
      if (event?.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move'
        try {
          event.dataTransfer.setData('text/plain', String(index))
        } catch {
          // Some browsers restrict DataTransfer writes; the index is in state.
        }
      }
    },
    overTagDrag (index) {
      if (this.dragTagIndex !== null) this.dragTagOver = index
    },
    dropTag (index) {
      const from = this.dragTagIndex
      this.endTagDrag()
      if (from !== null) this.reorderTag(from, index)
    },
    endTagDrag () {
      this.dragTagIndex = null
      this.dragTagOver = null
    },
    openOutline () {
      if (!this.draft || !this.headings.length) return
      if (this.mode === 'preview') this.mode = 'write'
      this.outlineOpen = true
    },
    jumpToHeading (heading) {
      this.outlineOpen = false
      const element = this.$refs.body
      if (!element || !heading) return
      this.$nextTick(() => {
        element.focus()
        element.setSelectionRange(heading.index, heading.index)
        const lineHeight = parseFloat(getComputedStyle(element).lineHeight) || 24
        element.scrollTop = Math.max(0, (heading.line - 2) * lineHeight)
      })
    },
    openEmojiPicker () {
      if (!this.draft) return
      if (this.mode === 'preview') this.mode = 'write'
      this.captureSelection()
      this.emojiOpen = true
      if (this.emojiGroups.length) return
      this.emojiLoading = true
      import('src/utils/emoji')
        .then(({ EMOJI_GROUPS }) => {
          this.emojiGroups = EMOJI_GROUPS
        })
        .catch(error => {
          console.error('Failed to load the emoji picker', error)
        })
        .finally(() => {
          this.emojiLoading = false
        })
    },
    insertEmoji (char) {
      if (!this.draft || !char) return
      if (this.mode === 'visual' && this.visualEditorAction('insertText', char)) {
        this.emojiOpen = false
        return
      }
      const body = this.draft.body
      const selection = this.savedSelection || { start: body.length, end: body.length }
      const start = Math.max(0, Math.min(selection.start, body.length))
      const end = Math.max(start, Math.min(selection.end, body.length))
      const text = body.slice(0, start) + char + body.slice(end)
      this.emojiOpen = false
      this.replaceBody({ text, start: start + char.length, end: start + char.length })
    },
    refreshStorageUsage () {
      if (typeof localStorage === 'undefined') return
      let bytes = 0
      try {
        for (let index = 0; index < localStorage.length; index++) {
          const key = localStorage.key(index) || ''
          if (!key.startsWith('compose')) continue
          bytes += String(localStorage.getItem(key) || '').length
        }
      } catch {
        bytes = 0
      }
      this.storageBytes = bytes
    },
    archiveDraft (draft) {
      if (!draft) return
      const archivedAt = Date.now()
      this.drafts = upsertDraft(this.drafts, { ...draft, archivedAt })
      writeDrafts(LocalStorage, this.drafts)
      if (this.draft && this.draft.id === draft.id) this.draft.archivedAt = archivedAt
      this.refreshStorageUsage()
      this.$q.notify({ message: 'Draft archived', caption: 'Switch to Archived to restore it.' })
    },
    unarchiveDraft (draft) {
      if (!draft) return
      this.drafts = upsertDraft(this.drafts, { ...draft, archivedAt: null })
      writeDrafts(LocalStorage, this.drafts)
      if (this.draft && this.draft.id === draft.id) this.draft.archivedAt = null
      this.refreshStorageUsage()
      this.$q.notify({ message: 'Draft restored' })
    },
    clearAllDrafts () {
      this.$q.dialog({
        title: 'Clear every local draft?',
        message: 'This removes all drafts and their history from this browser. Snippets and templates are kept. Export a backup first if you may need them.',
        cancel: { label: 'Cancel', flat: true },
        ok: { label: 'Clear all drafts', color: 'negative', unelevated: true },
        persistent: true
      }).onOk(() => {
        for (const draft of this.drafts) removeDraftHistory(LocalStorage, draft.id)
        this.drafts = []
        writeDrafts(LocalStorage, [])
        this.pinnedDraftIds = []
        writePinnedDraftIds(LocalStorage, this.loggedInUser, [])
        this.setActiveDraft(this.blankDraft())
        this.$router.replace({ name: 'compose', params: {} }).catch(() => {})
        this.refreshStorageUsage()
        this.$q.notify({ message: 'All local drafts cleared' })
      })
    },
    openReminder (draft) {
      if (!draft) return
      this.draftView = 'active'
      this.selectDraft(draft.id)
    },
    dismissReminders () {
      const due = this.dueReminders.map(item => item.id)
      if (!due.length) return
      const set = new Set(due)
      this.drafts = this.drafts.map(item => set.has(item.id) ? normalizeDraft({ ...item, scheduledAt: '' }) : item)
      if (this.draft && set.has(this.draft.id)) this.draft.scheduledAt = ''
      writeDrafts(LocalStorage, this.drafts)
      this.refreshStorageUsage()
      this.$q.notify({ message: 'Draft reminders dismissed' })
    },
    openReminderDialog () {
      if (!this.draft) return
      this.reminderValue = toLocalDateTimeInput(this.draft.scheduledAt)
      this.reminderDialogOpen = true
    },
    saveReminder () {
      if (!this.draft) return
      const scheduledAt = this.reminderValue ? fromLocalDateTimeInput(this.reminderValue) : ''
      if (this.reminderValue && !scheduledAt) {
        this.$q.notify({ type: 'negative', message: 'Enter a valid reminder date and time.' })
        return
      }
      this.draft.scheduledAt = scheduledAt
      this.reminderDialogOpen = false
      this.$q.notify({
        type: 'positive',
        message: scheduledAt ? 'Reminder set' : 'Reminder cleared',
        caption: scheduledAt ? 'This is a local reminder only. Nothing publishes automatically.' : ''
      })
    },
    clearReminderDialog () {
      if (this.draft) this.draft.scheduledAt = ''
      this.reminderValue = ''
      this.reminderDialogOpen = false
      this.$q.notify({ message: 'Reminder cleared' })
    },
    onStorageChange (event) {
      const key = String(event.key || '')
      if (!key.startsWith('compose')) return
      if (key === 'composeDrafts') {
        const next = readDrafts(LocalStorage)
        this.drafts = next
        const active = this.draft ? next.find(item => item.id === this.draft.id) : null
        if (this.draft && !active) {
          if (this.hasUnsavedDraft()) {
            this.$q.notify({ message: 'Drafts changed in another tab', caption: 'Your unsaved edits were kept.' })
          } else {
            this.setActiveDraft(this.visibleDrafts[0] || this.blankDraft())
          }
        } else if (active && this.snapshotDraft(this.draft) === this.lastSavedSnapshot) {
          this.setActiveDraft(active)
        } else if (active) {
          this.$q.notify({ message: 'Drafts changed in another tab', caption: 'Your unsaved edits were kept.' })
        }
        this.refreshStorageUsage()
        return
      }
      if (key.startsWith('composeSnippets:')) {
        this.loadSnippets()
        return
      }
      if (key.startsWith('composeTemplates:')) {
        this.loadTemplates()
        return
      }
      if (key.startsWith('composePinned:')) {
        this.loadPinnedDrafts()
        return
      }
      if (key === 'composeDraftHistory' && this.historyOpen) {
        this.openDraftHistory()
      }
    },
    openSnippets () {
      this.loadSnippets()
      this.resetSnippetForm()
      this.snippetsOpen = true
    },
    resetSnippetForm () {
      this.snippetId = null
      this.snippetName = ''
      this.snippetBody = ''
      this.snippetError = ''
    },
    editSnippet (snippet) {
      if (!snippet) return
      this.snippetId = snippet.id
      this.snippetName = snippet.name
      this.snippetBody = snippet.body
      this.snippetError = ''
    },
    saveSnippet () {
      const name = this.snippetName.trim()
      const body = this.snippetBody.trim()
      if (!name) {
        this.snippetError = 'Give the snippet a name.'
        return
      }
      if (!body) {
        this.snippetError = 'Write the snippet text.'
        return
      }
      const existing = this.snippetId ? this.snippets.find(item => item.id === this.snippetId) : null
      const snippet = existing
        ? { ...existing, name, body }
        : createSnippet({ owner: this.loggedInUser || null, name, body })
      this.snippets = upsertSnippet(this.snippets, snippet)
      if (!writeSnippets(LocalStorage, this.loggedInUser, this.snippets)) {
        this.snippetError = 'Could not save the snippet. Browser storage is unavailable.'
        return
      }
      this.refreshStorageUsage()
      this.resetSnippetForm()
      this.$q.notify({ type: 'positive', message: existing ? 'Snippet updated' : 'Snippet saved' })
    },
    deleteSnippet (snippet) {
      if (!snippet) return
      this.$q.dialog({
        title: 'Delete this snippet?',
        message: '“' + snippet.name + '” will be removed from this browser.',
        cancel: { label: 'Cancel', flat: true },
        ok: { label: 'Delete snippet', color: 'negative', unelevated: true },
        persistent: true
      }).onOk(() => {
        this.snippets = removeSnippetById(this.snippets, snippet.id)
        writeSnippets(LocalStorage, this.loggedInUser, this.snippets)
        this.refreshStorageUsage()
        if (this.snippetId === snippet.id) this.resetSnippetForm()
        this.$q.notify({ message: 'Snippet deleted' })
      })
    },
    insertSnippet (snippet) {
      if (!snippet) return
      this.snippetsOpen = false
      this.insertTextAtSelection(snippet.body)
    },
    insertTextAtSelection (text) {
      if (!this.draft || !text) return
      if (this.mode === 'visual' && this.visualEditorAction('insertMarkdown', text)) return
      const element = this.$refs.body
      const start = element ? element.selectionStart : this.draft.body.length
      const end = element ? element.selectionEnd : this.draft.body.length
      const before = this.draft.body.slice(0, start)
      const after = this.draft.body.slice(end)
      const lead = before && !before.endsWith('\n\n') ? (before.endsWith('\n') ? '\n' : '\n\n') : ''
      const trail = after && !after.startsWith('\n\n') ? (after.startsWith('\n') ? '\n' : '\n\n') : ''
      const inserted = lead + text + trail
      if (this.mode === 'preview') this.mode = 'write'
      this.replaceBody({
        text: before + inserted + after,
        start: start + inserted.length,
        end: start + inserted.length
      })
    },
    prepareDictationInsert () {
      if (!this.draft) return
      this.closeGrammarFix()
      this.captureSelection()
      this.dictationInsert = resolveDictationAnchor(
        this.draft.body,
        this.savedSelection?.start,
        this.editorTouched
      )
    },
    insertDictationTranscript (text) {
      if (!this.draft) return
      if (this.mode === 'preview') this.mode = 'write'
      const body = this.draft.body
      const anchor = this.dictationInsert == null
        ? resolveDictationAnchor(body, this.savedSelection?.start, this.editorTouched)
        : this.dictationInsert
      const next = insertDictationSegment(body, anchor, text)
      if (!next.inserted) return
      this.dictationInsert = next.start
      this.savedSelection = { start: next.start, end: next.end }
      this.replaceBody(next, { focus: false })
    },
    onEditorSelect (event) {
      const element = event?.target
      if (!element) return
      const start = element.selectionStart ?? 0
      const end = element.selectionEnd ?? start
      this.editorTouched = true
      this.savedSelection = { start, end }
      // A writer can move the caret between phrases; the next phrase should
      // land where they left it.
      if (dictationController.active) {
        this.dictationInsert = end
        this.closeGrammarFix()
        return
      }
      if (!this.grammarFixSuppress) this.openGrammarFixForCaret(start, end)
    },
    openGrammarFixForCaret (start, end) {
      if (this.isHtmlMode || start !== end || !this.grammarLints.length) {
        this.closeGrammarFix()
        return
      }
      const lint = this.grammarLints.find(entry => start >= entry.start && start <= entry.end)
      if (!lint) {
        this.closeGrammarFix()
        return
      }
      if (this.grammarFix && this.grammarFix.start === lint.start) return
      this.grammarFix = lint
      this.$nextTick(() => {
        const span = this.$refs.grammarLayer?.querySelector('[data-lint-start="' + lint.start + '"]')
        const rect = span ? span.getBoundingClientRect() : null
        if (!rect) {
          this.grammarFixPosition = { left: 16, top: 90 }
          return
        }
        const width = 320
        const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8)
        const top = rect.bottom + 8 + 190 > window.innerHeight
          ? Math.max(8, rect.top - 198)
          : rect.bottom + 8
        this.grammarFixPosition = { left, top }
      })
    },
    closeGrammarFix () {
      this.grammarFix = null
    },
    onGrammarPointerDown (event) {
      if (!this.grammarFix) return
      const target = event.target
      if (target?.closest?.('.grammar-fix')) return
      if (target === this.$refs.body) return
      this.closeGrammarFix()
    },
    applyGrammarSuggestion (suggestion) {
      if (!this.grammarFix || !suggestion) return
      const lint = this.grammarFix
      this.grammarFixSuppress = true
      this.closeGrammarFix()
      this.applyGrammarFix({
        start: lint.start,
        end: lint.end,
        replacement: suggestion.replacement
      })
      this.$nextTick(() => { this.grammarFixSuppress = false })
    },
    syncGrammarScroll () {
      const layer = this.$refs.grammarLayer
      const element = this.$refs.body
      if (!layer || !element) return
      layer.scrollTop = element.scrollTop
      layer.scrollLeft = element.scrollLeft
      if (this.grammarFix) this.closeGrammarFix()
    },
    highlightKind (lint) {
      return highlightKind(lint)
    },
    applyGrammarFix (fix) {
      if (!this.draft || !fix) return
      if (this.mode === 'preview') this.mode = 'write'
      const body = this.draft.body
      const start = Math.max(0, Math.min(Number(fix.start) || 0, body.length))
      const end = Math.max(start, Math.min(Number(fix.end) || start, body.length))
      const replacement = String(fix.replacement ?? '')
      this.replaceBody({
        text: body.slice(0, start) + replacement + body.slice(end),
        start: start + replacement.length,
        end: start + replacement.length
      })
    },
    selectGrammarRange (range) {
      if (!this.draft || !range) return
      if (this.mode === 'preview') this.mode = 'write'
      this.$nextTick(() => {
        const element = this.$refs.body
        if (!element) return
        const body = this.draft.body
        const start = Math.max(0, Math.min(Number(range.start) || 0, body.length))
        const end = Math.max(start, Math.min(Number(range.end) || start, body.length))
        element.focus()
        element.setSelectionRange(start, end)
        const lineHeight = parseFloat(getComputedStyle(element).lineHeight) || 24
        const line = body.slice(0, start).split('\n').length
        element.scrollTop = Math.max(0, (line - 3) * lineHeight)
      })
    },
    openTemplates () {
      this.loadTemplates()
      this.templateName = ''
      this.templateSummary = ''
      this.templateError = ''
      this.templatesOpen = true
    },
    saveCurrentAsTemplate () {
      if (!this.draft) return
      const name = this.templateName.trim()
      if (!name) {
        this.templateError = 'Give the template a name.'
        return
      }
      if (!this.draft.title.trim() && !this.draft.body.trim()) {
        this.templateError = 'Write a title or body before saving a template.'
        return
      }
      const template = templateFromDraft(this.draft, {
        name,
        summary: this.templateSummary,
        owner: this.loggedInUser || null
      })
      this.templates = upsertTemplate(this.templates, template)
      if (!writeTemplates(LocalStorage, this.loggedInUser, this.templates)) {
        this.templateError = 'Could not save the template. Browser storage is unavailable.'
        return
      }
      this.refreshStorageUsage()
      this.templateName = ''
      this.templateSummary = ''
      this.templateError = ''
      this.$q.notify({ type: 'positive', message: 'Template saved' })
    },
    applyTemplate (template) {
      if (!template || !this.draft) return
      const apply = () => {
        this.draft = applyTemplateToDraft(template, this.draft)
        this.previewBody = this.vaultPublicPreviewBody(this.draft.body)
        this.mode = 'write'
        this.templatesOpen = false
        this.$q.notify({ type: 'positive', message: 'Template applied', caption: template.name })
      }
      if (this.draft.title.trim() || this.draft.body.trim()) {
        this.$q.dialog({
          title: 'Replace this draft?',
          message: 'Applying “' + template.name + '” replaces the current title, body and publishing options.',
          cancel: { label: 'Cancel', flat: true },
          ok: { label: 'Apply template', color: 'primary', unelevated: true },
          persistent: true
        }).onOk(apply)
        return
      }
      apply()
    },
    deleteTemplate (template) {
      if (!template) return
      this.$q.dialog({
        title: 'Delete this template?',
        message: '“' + template.name + '” will be removed from this browser.',
        cancel: { label: 'Cancel', flat: true },
        ok: { label: 'Delete template', color: 'negative', unelevated: true },
        persistent: true
      }).onOk(() => {
        this.templates = removeTemplateById(this.templates, template.id)
        writeTemplates(LocalStorage, this.loggedInUser, this.templates)
        this.refreshStorageUsage()
        this.$q.notify({ message: 'Template deleted' })
      })
    },
    isPinnedDraft (id) {
      return this.pinnedDraftIds.includes(id)
    },
    toggleDraftPin (draft) {
      if (!draft) return
      this.pinnedDraftIds = togglePinnedDraftId(LocalStorage, this.loggedInUser, draft.id)
      writePinnedDraftIds(LocalStorage, this.loggedInUser, this.pinnedDraftIds)
    },
    resolveLeave (choice) {
      const next = this.leaveNext
      this.leaveNext = null
      this.leavePromptOpen = false
      if (!next) return
      if (choice === 'save') {
        if (this.saveDraft()) next()
        else next(false)
        return
      }
      if (choice === 'discard') next()
      else next(false)
    },
    cancelLeavePrompt () {
      if (!this.leaveNext) return
      const next = this.leaveNext
      this.leaveNext = null
      next(false)
    },
    requestRename (draft) {
      if (!draft) return
      this.renameTarget = draft
      this.renameTitle = draft.title || ''
      this.renameOpen = true
    },
    confirmRename () {
      const target = this.renameTarget
      if (!target) return
      const title = this.renameTitle.trim()
      if (!title) {
        this.$q.notify({ message: 'Add a title for the draft.' })
        return
      }
      const stored = this.drafts.find(item => item.id === target.id)
      if (stored) {
        const renamed = normalizeDraft({ ...stored, title, updatedAt: Date.now() })
        this.drafts = upsertDraft(this.drafts, renamed)
        writeDrafts(LocalStorage, this.drafts, Date.now())
      }
      if (this.draft && this.draft.id === target.id) {
        this.draft.title = title
        // With autosave on, an immediate silent save keeps the list and the
        // stored draft in step. With autosave off the change stays dirty and
        // the leave guard protects it.
        if (this.autosaveEnabled) this.saveDraft({ silent: true })
      }
      this.renameOpen = false
      this.renameTarget = null
      this.renameTitle = ''
      this.refreshStorageUsage()
      this.$q.notify({ type: 'positive', message: 'Draft renamed' })
    },
    duplicateDraft (draft) {
      if (!draft) return
      const copy = createDraft({
        ...draft,
        id: null,
        owner: this.loggedInUser || draft.owner || null,
        title: (draft.title || draftDisplayTitle(draft)) + ' (copy)',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        editing: null
      })
      this.drafts = upsertDraft(this.drafts, copy)
      writeDrafts(LocalStorage, this.drafts)
      this.refreshStorageUsage()
      this.draftView = 'active'
      this.selectDraft(copy.id)
      this.$q.notify({ type: 'positive', message: 'Draft duplicated' })
    },
    copyPublishedLink () {
      if (!this.publishedInfo) return
      copyToClipboard(this.publishedInfo.url)
        .then(() => this.$q.notify({ type: 'positive', message: 'Post link copied' }))
        .catch(() => this.$q.notify({ type: 'negative', message: 'Could not copy the link' }))
    },
    openSigningQueue () {
      this.publishedOpen = false
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('banksia:open-queue'))
    },
    openDraftHistory () {
      if (!this.draft) return
      const history = readDraftHistory(LocalStorage)
      this.draftHistory = history[this.draft.id] || []
      this.historyOpen = true
    },
    saveVersionNow () {
      if (!this.draft) return
      const history = appendDraftHistory(LocalStorage, this.draft, { force: true })
      this.draftHistory = history[this.draft.id] || []
      this.refreshStorageUsage()
      this.$q.notify({ type: 'positive', message: 'Version saved', caption: 'You can restore it from Draft history.' })
    },
    restoreHistory (snapshot) {
      if (!snapshot || !this.draft) return
      this.$q.dialog({
        title: 'Restore this version?',
        message: 'The current title, body and publishing options will be replaced by the saved version.',
        cancel: { label: 'Cancel', flat: true },
        ok: { label: 'Restore version', color: 'primary', unelevated: true },
        persistent: true
      }).onOk(() => {
        this.draft = restoreDraftSnapshot(snapshot, this.draft)
        this.previewBody = this.vaultPublicPreviewBody(this.draft.body)
        this.mode = 'write'
        this.historyOpen = false
        this.$q.notify({ type: 'positive', message: 'Version restored' })
      })
    },
    clearCurrentDraftHistory () {
      if (!this.draft) return
      this.$q.dialog({
        title: 'Clear draft history?',
        message: 'Saved versions for this draft will be removed. The current draft is not affected.',
        cancel: { label: 'Cancel', flat: true },
        ok: { label: 'Clear history', color: 'negative', unelevated: true },
        persistent: true
      }).onOk(() => {
        removeDraftHistory(LocalStorage, this.draft.id)
        this.draftHistory = []
        this.refreshStorageUsage()
        this.$q.notify({ message: 'Draft history cleared' })
      })
    },
    formatHistoryTime (value) {
      return value ? dayjs.utc(value).fromNow() : ''
    },
    exportSnippets () {
      if (!this.snippets.length) {
        this.$q.notify({ message: 'There are no snippets to export yet.' })
        return
      }
      const status = exportFile(
        'hive-snippets-' + dayjs().format('YYYY-MM-DD') + '.json',
        serializeSnippetExport(this.snippets),
        'application/json'
      )
      if (status === true) this.$q.notify({ type: 'positive', message: 'Snippets exported' })
      else this.$q.notify({ type: 'negative', message: 'Could not export snippets', caption: String(status) })
    },
    triggerSnippetImport () {
      this.$refs.snippetImportInput?.click()
    },
    async onSnippetImportFile (event) {
      const input = event.target
      const file = input.files && input.files[0]
      input.value = ''
      if (!file) return
      try {
        const parsed = parseSnippetExport(await file.text(), { owner: this.loggedInUser })
        if (parsed.error) {
          this.$q.notify({ type: 'negative', message: 'Snippet import failed', caption: parsed.error })
          return
        }
        const merged = mergeSnippets(this.snippets, parsed.snippets, { owner: this.loggedInUser })
        this.snippets = merged.snippets
        if (!writeSnippets(LocalStorage, this.loggedInUser, this.snippets)) {
          this.$q.notify({ type: 'negative', message: 'Could not save imported snippets' })
          return
        }
        this.refreshStorageUsage()
        this.$q.notify({
          type: 'positive',
          message: 'Snippets imported',
          caption: merged.added + ' added · ' + merged.updated + ' updated' + (merged.skipped ? ' · ' + merged.skipped + ' skipped' : '')
        })
      } catch (error) {
        this.$q.notify({ type: 'negative', message: 'Could not read that file', caption: error.message })
      }
    },
    exportTemplates () {
      if (!this.templates.length) {
        this.$q.notify({ message: 'There are no saved templates to export yet.' })
        return
      }
      const status = exportFile(
        'hive-templates-' + dayjs().format('YYYY-MM-DD') + '.json',
        serializeTemplateExport(this.templates),
        'application/json'
      )
      if (status === true) this.$q.notify({ type: 'positive', message: 'Templates exported' })
      else this.$q.notify({ type: 'negative', message: 'Could not export templates', caption: String(status) })
    },
    triggerTemplateImport () {
      this.$refs.templateImportInput?.click()
    },
    async onTemplateImportFile (event) {
      const input = event.target
      const file = input.files && input.files[0]
      input.value = ''
      if (!file) return
      try {
        const parsed = parseTemplateExport(await file.text(), { owner: this.loggedInUser })
        if (parsed.error) {
          this.$q.notify({ type: 'negative', message: 'Template import failed', caption: parsed.error })
          return
        }
        const merged = mergeTemplates(this.templates, parsed.templates, { owner: this.loggedInUser })
        this.templates = merged.templates
        if (!writeTemplates(LocalStorage, this.loggedInUser, this.templates)) {
          this.$q.notify({ type: 'negative', message: 'Could not save imported templates' })
          return
        }
        this.refreshStorageUsage()
        this.$q.notify({
          type: 'positive',
          message: 'Templates imported',
          caption: merged.added + ' added · ' + merged.updated + ' updated' + (merged.skipped ? ' · ' + merged.skipped + ' skipped' : '')
        })
      } catch (error) {
        this.$q.notify({ type: 'negative', message: 'Could not read that file', caption: error.message })
      }
    },
    schedulePreview () {
      if (!this.draft) return
      if (!this.autoUpdatePreview) return
      if (this.previewTimer) clearTimeout(this.previewTimer)
      this.previewTimer = setTimeout(() => {
        this.previewTimer = null
        this.refreshPreview()
      }, 320)
    },
    scheduleVaultMeasure () {
      if (this.vaultMeasureTimer) clearTimeout(this.vaultMeasureTimer)
      const body = this.vaultSplit.premiumBody
      if (!body) {
        this.vaultMeasure = { body: '', ready: true, ciphertextChars: 0, plaintextBytes: 0, payloadBytes: 0, comp: null }
        return
      }
      this.vaultMeasure = { body, ready: false, ciphertextChars: 0, plaintextBytes: 0, payloadBytes: 0, comp: null }
      this.vaultMeasureTimer = setTimeout(async () => {
        this.vaultMeasureTimer = null
        const measured = await measureVaultPayload(body)
        if (this.vaultSplit.premiumBody !== body) return
        this.vaultMeasure = {
          body,
          ready: true,
          ciphertextChars: measured.ciphertextChars,
          plaintextBytes: measured.plaintextBytes,
          payloadBytes: measured.payloadBytes,
          comp: measured.comp
        }
      }, 200)
    },
    vaultPublicPreviewBody (body) {
      if (!this.vaultDraft || !this.vaultDraft.enabled) return body
      return vaultDraftSplit({ body, mode: this.vaultDraft.mode }).publicBody
    },
    refreshPreview () {
      if (!this.draft) return
      if (this.previewTimer) {
        clearTimeout(this.previewTimer)
        this.previewTimer = null
      }
      this.previewBody = this.vaultPublicPreviewBody(this.draft.body)
    },
    copyDraft () {
      if (!this.draft || !this.draft.body) {
        this.$q.notify({ message: 'There is nothing to copy yet.' })
        return
      }
      copyToClipboard(this.draft.body)
        .then(() => this.$q.notify({ type: 'positive', message: 'Post content copied as Markdown' }))
        .catch(() => this.$q.notify({ type: 'negative', message: 'Could not copy the post content' }))
    },
    copyMetadataPreview () {
      copyToClipboard(this.metadataPreview)
        .then(() => this.$q.notify({ type: 'positive', message: 'json_metadata copied' }))
        .catch(() => this.$q.notify({ type: 'negative', message: 'Could not copy the metadata' }))
    },
    toggleFullscreen () {
      this.fullscreenEditor = !this.fullscreenEditor
    },
    openEditorHelp () {
      this.settingsOpen = false
      this.helpOpen = true
    },
    captureSelection () {
      const element = this.$refs.body
      const fallback = this.draft ? this.draft.body.length : 0
      this.savedSelection = element
        ? { start: element.selectionStart ?? fallback, end: element.selectionEnd ?? fallback }
        : { start: fallback, end: fallback }
    },
    openImageUpload (target = 'body', files = null) {
      if (!this.canUpload) {
        this.$q.notify({
          type: 'warning',
          message: 'Log in to upload images',
          caption: 'You can still insert an image URL from the toolbar.'
        })
        return
      }
      this.uploadTarget = target
      this.uploadItems = []
      this.uploadAbort = null
      this.uploadRunCancelled = false
      this.uploadError = ''
      this.uploadFiles = files ? Array.from(files) : []
      this.uploadAlts = this.uploadFiles.map(file => altFromFileName(file?.name))
      this.captureSelection()
      this.uploadDialogOpen = true
    },
    openCoverUpload () {
      this.coverDialogOpen = false
      this.openImageUpload('cover')
    },
    setUploadFiles (value) {
      this.uploadFiles = Array.isArray(value) ? value : value ? [value] : []
      this.uploadAlts = this.uploadFiles.map(file => altFromFileName(file?.name))
      this.uploadItems = []
      this.uploadError = ''
    },
    uploadFileKey (file, index) {
      return index + ':' + String(file?.name || 'image') + ':' + (Number(file?.size) || 0) + ':' + (Number(file?.lastModified) || 0)
    },
    setUploadAlt (index, value) {
      const next = this.uploadAlts.slice()
      next[index] = String(value || '')
      this.uploadAlts = next
    },
    setOptimizeImages (value) {
      this.optimizeImages = value === true
      LocalStorage.set('composeOptimizeImages', this.optimizeImages)
    },
    setConvertHiveLinks (value) {
      this.convertHiveLinks = value === true
      LocalStorage.set('composeConvertHiveLinks', this.convertHiveLinks)
    },
    uploadBytesLabel (value) {
      const size = Number(value) || 0
      if (size <= 0) return '0 B'
      return formatUploadBytes(size) || size + ' B'
    },
    uploadPrepLabel (item) {
      const prep = item?.prepResult
      if (!prep) return ''
      const before = this.uploadBytesLabel(prep.originalSize || item.size)
      const after = this.uploadBytesLabel(prep.size)
      if (prep.optimized) {
        const dims = prep.width && prep.height ? ' · ' + prep.width + '×' + prep.height + 'px' : ''
        return 'Optimized for web: ' + before + ' → ' + after + dims
      }
      if (prep.reason === 'original-smaller') {
        return 'Original kept: ' + before + ' (optimized ' + after + ' was not smaller)'
      }
      if (prep.reason === 'disabled') return 'Original kept: ' + before + ' (optimization off)'
      if (prep.reason === 'animated') return 'Original kept: ' + before + ' (animated image)'
      if (prep.reason === 'unsupported') return 'Original kept: ' + before + ' (format not optimized)'
      return 'Original kept: ' + before + ' (optimization unavailable)'
    },
    uploadSizeLabel (size) {
      return formatUploadBytes(size)
    },
    uploadRecentMeta (entry) {
      return [formatUploadBytes(entry?.size), formatUploadAge(entry?.uploadedAt)].filter(Boolean).join(' · ')
    },
    uploadStatusLabel (item) {
      switch (item?.status) {
        case 'queued': return 'Ready'
        case 'signing': return 'Waiting for signature…'
        case 'uploading': return item.progress ? 'Uploading · ' + item.progress + '%' : 'Uploading…'
        case 'done': return 'Uploaded'
        case 'cancelled': return 'Cancelled'
        case 'error': return 'Failed'
        default: return ''
      }
    },
    uploadStatusIcon (item) {
      switch (item?.status) {
        case 'queued': return 'schedule'
        case 'signing': return 'draw'
        case 'uploading': return 'cloud_upload'
        case 'done': return 'check_circle'
        case 'cancelled': return 'block'
        case 'error': return 'error_outline'
        default: return 'image'
      }
    },
    canRetryUpload (item) {
      return !this.uploadBusy && (item?.status === 'error' || item?.status === 'cancelled')
    },
    cancelUploadItem (item) {
      item.status = 'cancelled'
      item.error = ''
      item.progress = 0
    },
    removeUploadItem (item) {
      this.uploadItems = this.uploadItems.filter(entry => entry.id !== item.id)
    },
    async copyUploadUrl (entry) {
      const url = String(entry?.url || '')
      if (!url) return
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(url)
        } else {
          const field = document.createElement('textarea')
          field.value = url
          field.setAttribute('readonly', 'readonly')
          field.style.position = 'fixed'
          field.style.opacity = '0'
          document.body.appendChild(field)
          field.select()
          const copied = document.execCommand?.('copy')
          document.body.removeChild(field)
          if (!copied) throw new Error('Clipboard is unavailable.')
        }
        this.$q.notify({ type: 'positive', message: 'Image URL copied', caption: url })
      } catch {
        this.$q.notify({ type: 'negative', message: 'Could not copy the image URL' })
      }
    },
    promptSmartlockUnlock () {
      return promptSmartlockUnlock(this.$q, {
        username: this.loggedInUser,
        title: 'Unlock SmartLock',
        passwordMessage: 'Enter the SmartLock password to sign the image upload.',
        prompt: { outlined: true, label: 'Password' }
      })
    },
    async signImagePayload (payload) {
      const minutes = Number(this.$hiveStore.user.settings.smartlockSessionMinutes) || 15
      return signImageUploadChallenge({
        username: this.loggedInUser,
        loginType: this.loginType,
        payload,
        smartlockSessionMs: minutes * 60 * 1000,
        promptUnlock: () => this.promptSmartlockUnlock()
      })
    },
    async uploadSelectedImages () {
      if (this.uploadBusy) return
      if (!this.uploadFiles.length) {
        this.uploadError = 'Choose at least one image.'
        return
      }
      if (!this.canUpload) {
        this.uploadError = 'Log in with Keychain, SmartLock or HiveAuth to upload images.'
        return
      }
      const items = createUploadQueue(this.uploadFiles, { target: this.uploadTarget })
      for (let index = 0; index < items.length; index += 1) {
        const item = items[index]
        item.alt = String(this.uploadAlts[index] || '').trim() || altFromFileName(item.name)
        item.originalSize = item.size
        item.prepResult = null
      }
      this.uploadItems = items
      this.uploadFiles = []
      this.uploadAlts = []
      this.uploadError = ''
      // Work with the reactive proxies so per-file status, progress and errors
      // update the dialog while the queue runs.
      await this.runUploadQueue(this.uploadItems)
    },
    cancelUploadRun () {
      if (!this.uploadBusy) return
      this.uploadRunCancelled = true
      try {
        this.uploadAbort?.abort()
      } catch {
        // The run's loop still observes the cancel flag.
      }
      for (const item of this.uploadItems) {
        if (item.status === 'queued') this.cancelUploadItem(item)
      }
    },
    async retryUploadItem (item) {
      if (this.uploadBusy || !this.canUpload) return
      item.status = 'queued'
      item.error = ''
      item.progress = 0
      item.url = ''
      await this.runUploadQueue([item])
    },
    async retryFailedUploads () {
      if (this.uploadBusy) return
      const targets = this.uploadItems.filter(item => item.status === 'error' || item.status === 'cancelled')
      if (!targets.length) return
      for (const item of targets) {
        item.status = 'queued'
        item.error = ''
        item.progress = 0
        item.url = ''
      }
      await this.runUploadQueue(targets)
    },
    async runUploadQueue (items) {
      if (!items.length) return
      const controller = typeof AbortController === 'function' ? new AbortController() : null
      this.uploadAbort = controller
      this.uploadRunCancelled = false
      this.uploadError = ''
      try {
        for (const item of items) {
          if (this.uploadRunCancelled) {
            this.cancelUploadItem(item)
            continue
          }
          item.status = 'signing'
          item.progress = 0
          item.error = ''
          try {
            const validation = validateImageFile(item.file)
            if (!validation.ok) throw new Error(validation.error)
            let sourceFile = item.file
            if (this.optimizeImages) {
              const prepared = await prepareImageForUpload(item.file)
              if (this.uploadRunCancelled) {
                this.cancelUploadItem(item)
                continue
              }
              item.originalSize = Number(prepared.originalSize) || Number(item.size) || 0
              item.prepResult = {
                optimized: prepared.optimized === true,
                reason: prepared.reason || '',
                originalSize: item.originalSize,
                size: Number(prepared.size) || Number(item.file?.size) || 0,
                width: Number(prepared.width) || 0,
                height: Number(prepared.height) || 0,
                originalWidth: Number(prepared.originalWidth) || 0,
                originalHeight: Number(prepared.originalHeight) || 0
              }
              if (prepared.optimized && prepared.file) sourceFile = prepared.file
            }
            const bytes = await readImageBytes(sourceFile)
            if (this.uploadRunCancelled) {
              this.cancelUploadItem(item)
              continue
            }
            // HiveAuth cannot send the full image through the HAS relay (the
            // relay closes messages around 250 KB). Use the image host's
            // checksum endpoint instead, which signs only a 47-byte challenge.
            const checksum = this.loginType === 'hiveauth'
            const payload = checksum
              ? await buildImageChecksumSigningPayload(bytes)
              : buildImageSigningPayload(bytes)
            const signature = await this.signImagePayload(payload)
            if (this.uploadRunCancelled) {
              this.cancelUploadItem(item)
              continue
            }
            item.status = 'uploading'
            const url = await uploadImage({
              username: this.loggedInUser,
              signature,
              file: sourceFile,
              checksum,
              signal: controller ? controller.signal : null,
              onProgress: value => { item.progress = value }
            })
            if (this.uploadRunCancelled) {
              this.cancelUploadItem(item)
              continue
            }
            item.url = url
            item.progress = 100
            item.status = 'done'
            const alt = item.alt || altFromFileName(item.name)
            item.alt = alt
            this.recentUploads = appendUploadHistory(LocalStorage, this.loggedInUser, {
              url,
              alt,
              name: sourceFile?.name || item.name,
              size: Number(sourceFile?.size) || item.size,
              type: sourceFile?.type || item.type
            })
          } catch (error) {
            if (this.uploadRunCancelled || isUploadAborted(error)) {
              this.cancelUploadItem(item)
              continue
            }
            if (/cancelled|canceled/i.test(String(error?.message || ''))) {
              this.cancelUploadItem(item)
              this.uploadRunCancelled = true
              continue
            }
            item.status = 'error'
            item.progress = 0
            item.error = imageHostErrorMessage(error)
          }
        }
      } finally {
        this.uploadAbort = null
      }
      this.finishUploadRun(items)
    },
    finishUploadRun (items) {
      const done = items.filter(item => item.status === 'done')
      if (this.uploadTarget === 'cover') {
        if (done[0]) {
          this.draft.coverImage = done[0].url
          this.$q.notify({ type: 'positive', message: 'Cover image uploaded' })
        }
      } else if (done.length) {
        this.insertUploadedImages(done.map(item => ({
          url: item.url,
          alt: item.alt || altFromFileName(item.name)
        })))
        this.$q.notify({
          type: 'positive',
          message: done.length > 1 ? done.length + ' images uploaded' : 'Image uploaded',
          caption: 'Inserted into the post.'
        })
      }
      const summary = uploadQueueSummary(this.uploadItems)
      if (summary.failed) {
        this.uploadError = summary.failed +
          (summary.failed === 1 ? ' image failed to upload. Retry it below.' : ' images failed to upload. Retry them below.')
        return
      }
      if (summary.cancelled) return
      if (summary.total && summary.done === summary.total) {
        this.uploadDialogOpen = false
        this.uploadItems = []
        this.uploadFiles = []
        this.uploadAlts = []
        this.uploadError = ''
      }
    },
    isMissingAlt (value) {
      return isMissingAlt(value)
    },
    bodyAltValue (image) {
      if (!image) return ''
      const url = image.url
      return Object.prototype.hasOwnProperty.call(this.bodyAltEdits, url)
        ? this.bodyAltEdits[url]
        : image.alt
    },
    setBodyImageAlt (url, value) {
      if (!this.draft || !url) return
      const text = String(value || '')
      this.bodyAltEdits = { ...this.bodyAltEdits, [url]: text }
      this.draft.body = updateImageAlt(this.draft.body, url, text)
    },
    finishBodyImageAlt (url) {
      if (!Object.prototype.hasOwnProperty.call(this.bodyAltEdits, url)) return
      const next = { ...this.bodyAltEdits }
      delete next[url]
      this.bodyAltEdits = next
    },
    async fixAltText () {
      if (this.uploadDialogOpen) {
        const uploadIndex = this.uploadFiles.findIndex((_, index) =>
          !String(this.uploadAlts[index] || '').trim()
        )
        if (uploadIndex >= 0) {
          await this.$nextTick()
          const row = Array.from(this.$el.querySelectorAll('[data-upload-alt-index]'))
            .find(node => node.getAttribute('data-upload-alt-index') === String(uploadIndex))
          const field = row?.matches?.('input,textarea') ? row : row?.querySelector?.('input,textarea')
          field?.focus()
          field?.scrollIntoView?.({ block: 'center' })
          return
        }
      }
      const missing = missingAltImages(this.draft?.body || '')
      if (!missing.length) return
      const target = missing[0]
      await this.$nextTick()
      const details = this.$refs.altEditor
      if (details && !details.open) details.open = true
      const row = Array.from(this.$el.querySelectorAll('[data-alt-url]'))
        .find(node => node.getAttribute('data-alt-url') === target.url)
      const field = row?.matches?.('input,textarea') ? row : row?.querySelector?.('input,textarea')
      field?.focus()
      field?.scrollIntoView?.({ block: 'center' })
    },
    queueAndCapture (item) {
      const store = this.$hiveStore
      const before = Array.isArray(store?.queueEntries) ? store.queueEntries.length : 0
      const action = store.addToQueue(item)
      const entries = Array.isArray(store?.queueEntries) ? store.queueEntries : []
      const entry = entries.length > before ? entries[before] : entries[entries.length - 1]
      return {
        action,
        entry,
        queuedAt: Number(entry?.meta?.addedAt) || Date.now()
      }
    },
    recordPublishReceipt (receipt) {
      if (!receipt) return null
      const entries = Array.isArray(this.$hiveStore?.queueEntries) ? this.$hiveStore.queueEntries : []
      const correlated = correlatePublishReceipt(receipt, entries)
      const stored = {
        ...receipt,
        status: correlated?.status || receipt.status,
        error: correlated?.error || receipt.error || '',
        queueStatus: correlated?.queueStatus || receipt.queueStatus || '',
        queueFound: correlated ? correlated.queueFound : receipt.queueFound,
        updatedAt: Date.now()
      }
      this.publishReceipts = [
        stored,
        ...(this.publishReceipts || []).filter(item => item.id !== stored.id)
      ].sort((a, b) => b.queuedAt - a.queuedAt)
      savePublishReceipt(LocalStorage, stored)
      return stored
    },
    reconcilePublishReceipts () {
      const receipts = Array.isArray(this.publishReceipts) ? this.publishReceipts : []
      if (!receipts.length) return
      const entries = Array.isArray(this.$hiveStore?.queueEntries) ? this.$hiveStore.queueEntries : []
      let changed = false
      const next = receipts.map(receipt => {
        const correlated = correlatePublishReceipt(receipt, entries)
        if (!correlated) return receipt
        const status = correlated.status
        const error = correlated.error || ''
        const queueStatus = correlated.queueStatus || ''
        const queueFound = correlated.queueFound === true
        if (status === receipt.status && error === receipt.error &&
          queueStatus === receipt.queueStatus && queueFound === receipt.queueFound) {
          return receipt
        }
        changed = true
        return {
          ...receipt,
          status,
          error,
          queueStatus,
          queueFound,
          updatedAt: Date.now()
        }
      })
      if (changed) {
        this.publishReceipts = next
        writeOwnerPublishReceipts(LocalStorage, this.loggedInUser || '', next)
      }
      this.pruneSentReceiptDrafts(next)
    },
    pruneSentReceiptDrafts (receipts) {
      const list = Array.isArray(receipts) ? receipts : []
      let drafts = Array.isArray(this.drafts) ? this.drafts : []
      const removedIds = []
      let activePruned = false
      let receiptsChanged = false
      const activeId = this.draft?.id || ''
      const nextReceipts = list.map(receipt => {
        if (receipt.status !== 'sent' || receipt.prunedAt) return receipt
        const draft = drafts.find(item => item.id === receipt.draftId)
        if (!draft) {
          receiptsChanged = true
          return { ...receipt, prunedAt: Date.now(), updatedAt: Date.now() }
        }
        if (!canPruneReceiptDraft(receipt, draft)) return receipt
        const isActive = activeId === draft.id && this.draft && sameDraftContent(receipt.draftSnapshot, this.draft)
        drafts = removeDraftById(drafts, draft.id)
        removedIds.push(draft.id)
        if (isActive) activePruned = true
        receiptsChanged = true
        return { ...receipt, prunedAt: Date.now(), updatedAt: Date.now() }
      })
      if (removedIds.length) {
        this.drafts = drafts
        writeDrafts(LocalStorage, this.drafts)
        for (const id of removedIds) removeDraftHistory(LocalStorage, id)
        const pinned = this.pinnedDraftIds.filter(id => !removedIds.includes(id))
        if (pinned.length !== this.pinnedDraftIds.length) {
          this.pinnedDraftIds = pinned
          writePinnedDraftIds(LocalStorage, this.loggedInUser, this.pinnedDraftIds)
        }
        this.refreshStorageUsage()
        if (activePruned) {
          this.setActiveDraft(this.blankDraft())
          this.$router?.replace({ name: 'compose', params: {} }).catch(() => {})
        }
      }
      if (receiptsChanged) {
        this.publishReceipts = nextReceipts
        writeOwnerPublishReceipts(LocalStorage, this.loggedInUser || '', nextReceipts)
      }
    },
    receiptStatusLabel (receiptOrStatus) {
      const status = typeof receiptOrStatus === 'string'
        ? receiptOrStatus
        : receiptOrStatus?.status
      return formatReceiptStatus(status || 'queued')
    },
    receiptStatusIcon (status) {
      switch (status) {
        case 'sent': return 'check_circle'
        case 'sending': return 'sync'
        case 'failed': return 'error_outline'
        case 'cancelled': return 'block'
        default: return 'schedule'
      }
    },
    receiptCanRestore (receipt) {
      return isReceiptRestorable(receipt)
    },
    receiptCanRequeue (receipt) {
      return isReceiptRequeueable(receipt)
    },
    receiptCanRetryInQueue (receipt) {
      return isReceiptRetryable(receipt)
    },
    receiptSummary (receipt) {
      if (!receipt) return ''
      if (receipt.status === 'sent') {
        return receipt.prunedAt
          ? 'Sent and confirmed. The queued draft snapshot was pruned.'
          : 'Sent and confirmed. The draft changed after queueing, so it was kept.'
      }
      if (receipt.status === 'sending') return 'Sending now. The draft stays saved until the send is confirmed.'
      if (receipt.status === 'queued') return 'Queued and waiting for your signature. The draft stays saved until it is sent.'
      if (receipt.status === 'failed') return 'Signing failed or the action was not broadcast. Restore the draft or retry it in the queue.'
      if (receipt.status === 'cancelled') return 'Signing was cancelled or the action left the queue before it was sent.'
      return ''
    },
    receiptCompanionLabel (receipt) {
      const keys = Array.isArray(receipt?.companionKeys) ? receipt.companionKeys : []
      if (!keys.length) return ''
      const entries = Array.isArray(this.$hiveStore?.queueEntries) ? this.$hiveStore.queueEntries : []
      const correlated = correlatePublishReceipt(receipt, entries)
      const companions = Array.isArray(correlated?.companions) ? correlated.companions : []
      if (!companions.length) return ''
      const sent = companions.filter(item => item.status === 'sent').length
      const failed = companions.filter(item => item.status === 'failed' || item.status === 'cancelled').length
      const pending = companions.length - sent - failed
      const parts = []
      if (sent) parts.push(sent + ' sent')
      if (pending) parts.push(pending + ' waiting')
      if (failed) parts.push(failed + ' failed')
      return parts.length ? 'Companion comments: ' + parts.join(', ') + '.' : ''
    },
    dismissReceipt (receipt, { silent = false } = {}) {
      if (!receipt) return
      this.publishReceipts = (this.publishReceipts || []).filter(item => item.id !== receipt.id)
      removePublishReceipt(LocalStorage, receipt.id, receipt.owner || this.loggedInUser || '')
      if (this.publishedReceiptId === receipt.id) this.publishedReceiptId = ''
      if (!silent) this.$q.notify({ message: 'Publish receipt dismissed' })
    },
    restoreReceiptDraft (receipt, { silent = false } = {}) {
      if (!receipt) return false
      const restored = restoreDraftFromReceipt(receipt)
      if (!restored || !draftHasContent(restored)) {
        this.$q.notify({ type: 'negative', message: 'That draft could not be restored from the receipt.' })
        return false
      }
      if (this.draft && draftHasContent(this.draft) && this.draft.id !== restored.id) {
        this.saveDraft({ silent: true })
      }
      const now = Date.now()
      const existing = (this.drafts || []).find(item => item.id === restored.id)
      if (existing) {
        appendDraftHistory(LocalStorage, existing, { current: restored })
      }
      const draft = createDraft({
        ...restored,
        owner: restored.owner || receipt.draftOwner || this.loggedInUser || null,
        createdAt: existing?.createdAt || restored.createdAt || now,
        updatedAt: now
      }, now)
      const nextDrafts = upsertDraft(this.drafts, draft, now)
      if (!writeDrafts(LocalStorage, nextDrafts, now)) {
        this.$q.notify({ type: 'negative', message: 'Could not restore the draft', caption: 'Browser storage is full or unavailable.' })
        return false
      }
      this.drafts = nextDrafts
      this.refreshStorageUsage()
      this.draftView = 'active'
      this.setActiveDraft(this.drafts.find(item => item.id === draft.id) || draft)
      this.publishedOpen = false
      this.$router?.replace({ name: 'compose', params: { draftId: draft.id } }).catch(() => {})
      if (!silent) {
        this.$q.notify({
          type: 'positive',
          message: 'Draft restored',
          caption: 'Review it before queueing again.'
        })
      }
      return true
    },
    async requeueReceipt (receipt) {
      if (!receipt || !isReceiptRequeueable(receipt)) return
      if (this.vaultBusy || this.uploadBusy) return
      if (!this.loggedInUser) {
        this.$q.notify({ type: 'negative', message: 'Log in to re-queue this action.' })
        return
      }
      if (!this.restoreReceiptDraft(receipt, { silent: true })) return
      await this.$nextTick()
      const nextReceipt = await this.confirmPublish()
      if (nextReceipt) this.dismissReceipt(receipt, { silent: true })
    },
    openShareQueryPrefill () {
      const query = this.$route?.query || {}
      if (!queryHasShare(query)) return
      const candidate = sharePrefillFromQuery(query)
      if (!candidate) return
      this.sharePrefill = { source: 'pwa-share', items: [candidate], errors: [] }
      this.sharePrefillOpen = true
    },
    consumeLaunchQueue () {
      if (typeof window === 'undefined' || !window.launchQueue ||
        typeof window.launchQueue.setConsumer !== 'function') return
      this.shareLaunchActive = true
      try {
        window.launchQueue.setConsumer(async params => {
          if (!this.shareLaunchActive) return
          const files = Array.from(params?.files || [])
          if (!files.length) return
          const payloads = await readSharedFiles(files)
          if (!this.shareLaunchActive) return
          const queryPrefill = sharePrefillFromQuery(this.$route?.query || {})
          const fileResult = sharePrefillFromFiles(payloads)
          const merged = mergeSharePrefill(queryPrefill, fileResult)
          if (!merged) {
            if (fileResult?.errors?.length) {
              this.$q.notify({
                type: 'warning',
                message: 'Could not read the shared file',
                caption: fileResult.errors[0]
              })
            }
            return
          }
          this.sharePrefill = merged
          this.sharePrefillOpen = true
        })
      } catch {
        this.shareLaunchActive = false
      }
    },
    clearShareQuery (draftId = null) {
      if (!this.$route?.query) return
      const query = { ...this.$route.query }
      let changed = false
      for (const key of ['title', 'text', 'url', 'import']) {
        if (Object.prototype.hasOwnProperty.call(query, key)) {
          delete query[key]
          changed = true
        }
      }
      if (!changed) return
      const params = draftId
        ? { draftId }
        : (this.$route.params?.draftId ? { draftId: this.$route.params.draftId } : {})
      this.$router?.replace({ name: 'compose', params, query }).catch(() => {})
    },
    discardSharePrefill () {
      this.sharePrefill = null
      this.sharePrefillOpen = false
      this.clearShareQuery()
    },
    acceptSharePrefill () {
      const items = Array.isArray(this.sharePrefill?.items) ? this.sharePrefill.items : []
      if (!items.length) {
        this.discardSharePrefill()
        return
      }
      if (this.draft && draftHasContent(this.draft)) this.saveDraft({ silent: true })
      const now = Date.now()
      let drafts = this.drafts
      let firstId = ''
      let created = 0
      for (const item of items) {
        const input = shareCandidateDraftInput(item)
        if (!input) continue
        const draft = createDraft({
          ...input,
          owner: this.loggedInUser || null,
          createdAt: now,
          updatedAt: now
        }, now)
        if (!draftHasContent(draft)) continue
        drafts = upsertDraft(drafts, draft, now)
        created += 1
        if (!firstId) firstId = draft.id
      }
      if (!created) {
        this.$q.notify({ type: 'warning', message: 'Nothing in that share could be opened as a draft.' })
        return
      }
      if (!writeDrafts(LocalStorage, drafts, now)) {
        this.$q.notify({ type: 'negative', message: 'Could not save the shared draft', caption: 'Browser storage is full or unavailable.' })
        return
      }
      this.drafts = drafts
      this.refreshStorageUsage()
      this.sharePrefill = null
      this.sharePrefillOpen = false
      this.draftView = 'active'
      const selected = drafts.find(item => item.id === firstId) || drafts[0]
      if (selected) this.setActiveDraft(selected)
      this.clearShareQuery(firstId)
      this.$q.notify({
        type: 'positive',
        message: created === 1 ? 'Shared draft ready to review' : created + ' shared drafts ready to review',
        caption: 'Nothing is published until you review and queue it.'
      })
    },
    insertUploadedImages (images) {
      if (!images.length || !this.draft) return
      if (this.mode === 'visual' && this.visualEditorAction('insertImages', images)) return
      const block = images
        .map(image => {
          const markdown = markdownImage({ alt: image.alt, url: image.url })
          return this.centerImages ? '<center>' + markdown + '</center>' : markdown
        })
        .join('\n\n')
      const start = Math.min(this.savedSelection.start, this.draft.body.length)
      const end = Math.min(Math.max(this.savedSelection.end, start), this.draft.body.length)
      const before = this.draft.body.slice(0, start)
      const after = this.draft.body.slice(end)
      const lead = before && !before.endsWith('\n\n') ? (before.endsWith('\n') ? '\n' : '\n\n') : ''
      const trail = after && !after.startsWith('\n\n') ? (after.startsWith('\n') ? '\n' : '\n\n') : ''
      const inserted = lead + block + trail
      if (this.mode !== 'write') this.mode = 'write'
      this.draft.body = before + inserted + after
      this.$nextTick(() => {
        const element = this.$refs.body
        if (!element) return
        const cursor = start + inserted.length
        element.focus()
        element.setSelectionRange(cursor, cursor)
      })
    },
    applyHiveLinkConversion (event) {
      if (!this.draft || !this.convertHiveLinks) return false
      const text = String(event.clipboardData?.getData('text/plain') || '')
      if (!text) return false
      const element = this.$refs.body
      const start = element ? element.selectionStart : this.draft.body.length
      const end = element ? element.selectionEnd : start
      const destination = markdownLinkDestinationRange(this.draft.body, start)
      let converted
      let replaceStart = start
      let replaceEnd = end
      if (destination) {
        const relative = hiveRelativePath(text.trim())
        if (!relative) return false
        converted = relative
        replaceStart = destination.start
        replaceEnd = destination.end
      } else {
        converted = convertHiveLinksInText(text)
        if (converted === text) return false
      }
      event.preventDefault()
      this.replaceBody({
        text: this.draft.body.slice(0, replaceStart) + converted + this.draft.body.slice(replaceEnd),
        start: replaceStart + converted.length,
        end: replaceStart + converted.length
      })
      this.notifyHiveLinkConversion()
      return true
    },
    notifyHiveLinkConversion () {
      if (LocalStorage.getItem('composeHiveLinkTipSeen') === true) return
      LocalStorage.set('composeHiveLinkTipSeen', true)
      this.$q.notify({
        message: 'Automatically converts pasted links from Hive blog frontends to frontend-agnostic relative paths, so your post works on any Hive app',
        multiLine: true,
        timeout: 12000,
        actions: [
          {
            label: 'Convert Hive links',
            icon: this.convertHiveLinks ? 'check_box' : 'check_box_outline_blank',
            color: 'white',
            handler: () => this.setConvertHiveLinks(!this.convertHiveLinks)
          },
          {
            label: 'Optimize images',
            icon: this.optimizeImages ? 'check_box' : 'check_box_outline_blank',
            color: 'white',
            handler: () => this.setOptimizeImages(!this.optimizeImages)
          }
        ]
      })
    },
    onEditorPaste (event) {
      const files = imageFilesFromTransfer(event.clipboardData)
      if (files.length) {
        event.preventDefault()
        this.captureSelection()
        this.openImageUpload('body', files)
        return
      }
      if (this.applyHiveLinkConversion(event)) return
      const text = String(event.clipboardData?.getData('text/plain') || '').trim()
      if (!text) return
      const element = this.$refs.body
      if (element && element.selectionStart !== element.selectionEnd) return
      const detected = /^\S+$/.test(text) ? detectEmbed(text) : null
      if (!detected) return
      event.preventDefault()
      this.applyAction({ type: 'embed', markdown: detected.markdown })
    },
    onEditorDragOver () {
      this.dragActive = true
    },
    onEditorDragLeave () {
      this.dragActive = false
    },
    onEditorDrop (event) {
      this.dragActive = false
      const files = imageFilesFromTransfer(event.dataTransfer)
      if (files.length) {
        event.preventDefault()
        this.captureSelection()
        this.openImageUpload('body', files)
        return
      }
      const text = String(event.dataTransfer?.getData('text/plain') || '').trim()
      const detected = text ? detectEmbed(text) : null
      if (detected) {
        event.preventDefault()
        this.applyAction({ type: 'embed', markdown: detected.markdown })
      }
    },
    openCoverPicker () {
      this.coverDialogOpen = true
    },
    setCover (candidate) {
      if (!this.draft || !candidate) return
      this.draft.coverImage = normalizeCoverImage(candidate.url) || ''
      this.coverDialogOpen = false
    },
    resetCover () {
      if (!this.draft) return
      this.draft.coverImage = ''
      this.coverDialogOpen = false
    },
    clearCover () {
      if (!this.draft) return
      this.draft.coverImage = ''
    },
    fillDescription () {
      if (!this.draft) return
      this.draft.description = deriveDescription(this.draft.body, DESCRIPTION_MAX)
    },
    copyClip (clip) {
      const text = String(clip?.text || '')
      if (!text) return
      copyToClipboard(text)
        .then(() => this.$q.notify({ type: 'positive', message: 'Clip copied' }))
        .catch(() => this.$q.notify({ type: 'negative', message: 'Could not copy the clip' }))
    },
    applyClipAsExcerpt (clip) {
      if (!this.draft || !clip) return
      this.draft.description = normalizeDescription(clip.text)
      this.setSidePanel('settings')
      this.$q.notify({ message: 'Clip copied to the short description', caption: 'Trimmed to ' + DESCRIPTION_MAX + ' characters if needed.' })
    },
    copyUploadClip (entry) {
      const url = String(entry?.url || '')
      if (!url) return
      const markdown = markdownImage({ alt: entry.alt || altFromFileName(entry.name), url })
      copyToClipboard(markdown)
        .then(() => this.$q.notify({ type: 'positive', message: 'Image Markdown copied', caption: markdown }))
        .catch(() => this.$q.notify({ type: 'negative', message: 'Could not copy the image Markdown' }))
    },
    insertUploadClip (entry) {
      if (!this.draft || !entry?.url) return
      this.captureSelection()
      this.insertUploadedImages([{
        url: entry.url,
        alt: entry.alt || altFromFileName(entry.name)
      }])
      this.$q.notify({ type: 'positive', message: 'Image inserted', caption: 'Added to the post at the cursor.' })
    },
    clearCountdown () {
      if (!this.draft) return
      this.draft.countdown = ''
    },
    clearPermlink () {
      if (!this.draft || this.isEditing) return
      this.draft.permlink = ''
    },
    clearUploads () {
      this.recentUploads = clearUploadHistory(LocalStorage, this.loggedInUser)
    },
    blankDraft () {
      return createDraft({
        owner: this.loggedInUser || null,
        description: '',
        coverImage: '',
        language: '',
        aiTools: defaultAiTools(),
        aiDisclosure: 'none',
        countdown: '',
        portfolio: false,
        collection: false,
        product: defaultProductFields(),
        poll: defaultPollFields(),
        vault: { enabled: false, mode: 'section' },
        authorDisplay: '',
        beneficiaries: normalizeBeneficiaries((this.$hiveStore.user.settings.beneficiary || []).map(item => ({
          account: item.account,
          weight: item.weight
        }))),
        rewards: defaultRewards()
      })
    },
    hydrate () {
      this.drafts = readDrafts(LocalStorage)
      this.publishReceipts = readPublishReceipts(LocalStorage, this.loggedInUser || '')
      this.openShareQueryPrefill()
      if (this.$route.query.edit) {
        this.loadPostForEdit()
        return
      }
      const requested = this.$route.params.draftId
      const initial = pickInitialDraft(this.drafts, this.loggedInUser, requested, this.blankDraft())
      const requestedCommunity = normalizeTag(this.$route.query.community)
      if (requestedCommunity && isCommunityName(requestedCommunity) && !draftHasContent(initial)) {
        initial.community = requestedCommunity
      }
      this.setActiveDraft(initial)
    },
    /**
     * Load an existing post into an edit draft. The draft carries the real
     * permlink and parent so publishing produces an edit, not a new post.
     */
    async loadPostForEdit () {
      const parsed = parseHivePostUrl(this.$route.query.edit)
      if (!parsed) {
        this.$q.notify({ type: 'negative', message: 'That edit link is not a Hive post.' })
        this.setActiveDraft(this.visibleDrafts[0] || this.blankDraft())
        return
      }
      if (this.loggedInUser !== parsed.author) {
        this.$q.notify({ type: 'negative', message: 'You can only edit your own posts.', caption: 'Sign in as @' + parsed.author + ' first.' })
        this.setActiveDraft(this.visibleDrafts[0] || this.blankDraft())
        return
      }

      this.editingLoading = true
      try {
        const post = await this.$hive.api.getContentAsync(parsed.author, parsed.permlink)
        if (!post || !post.author) throw new Error('That post was not found on the Hive API.')

        const metadata = parseJsonMetadata(post.json_metadata) || {}
        const tags = Array.isArray(metadata.tags) ? metadata.tags : []
        const metadataImage = Array.isArray(metadata.image) ? metadata.image[0] : metadata.image
        const draft = createDraft({
          owner: parsed.author,
          title: post.title || '',
          body: post.body || '',
          description: metadata.description || '',
          coverImage: typeof metadataImage === 'string' ? metadataImage : '',
          language: metadata.language || '',
          community: post.parent_permlink || post.category || '',
          tags: tags.filter(tag => tag !== post.parent_permlink && tag !== COLLECTION_TAG),
          crossPost: readCrossPostMetadata(metadata),
          aiTools: metadata.ai_tools || {},
          aiDisclosure: metadata.ai_authorship === AI_DISCLOSURE_HUMAN ? AI_DISCLOSURE_HUMAN : 'none',
          countdown: metadata.countdown || '',
          portfolio: metadata.portfolio === true,
          collection: metadata.collection === true ||
            tags.map(tag => normalizeTag(tag)).includes(COLLECTION_TAG),
          product: readProductFieldsFromMetadata(metadata),
          poll: readPollFieldsFromMetadata(metadata),
          vault: metadata.banksia_vault && typeof metadata.banksia_vault === 'object'
            ? {
                enabled: true,
                mode: metadata.banksia_vault.mode === 'post' ? 'post' : 'section'
              }
            : { enabled: false, mode: 'section' },
          authorDisplay: metadata.author || '',
          beneficiaries: (post.beneficiaries || []).map(item => ({ account: item.account, weight: Number(item.weight) })),
          rewards: {
            maxAcceptedPayout: post.max_accepted_payout || defaultRewards().maxAcceptedPayout,
            percentHbd: Number.isFinite(Number(post.percent_hbd)) ? Number(post.percent_hbd) : 10000,
            allowVotes: post.allow_votes !== false,
            allowCurationRewards: post.allow_curation_rewards !== false
          },
          editing: {
            author: post.author,
            permlink: post.permlink,
            parentAuthor: post.parent_author || '',
            parentPermlink: post.parent_permlink || '',
            previousMetadata: metadata
          }
        })
        this.setActiveDraft(draft)
        this.mode = 'write'
        await this.hydrateVaultEditPlaintext()
        if (this.draft && this.draft.id === draft.id) {
          this.editingOriginal = { title: this.draft.title, body: this.draft.body }
        }
      } catch (error) {
        console.error('Failed to load post for editing', error)
        this.$q.notify({ type: 'negative', message: 'Could not load that post', caption: error.message })
        this.setActiveDraft(this.visibleDrafts[0] || this.blankDraft())
      } finally {
        this.editingLoading = false
      }
    },
    setActiveDraft (draft) {
      this.draft = normalizeDraft(draft)
      this.crossPostInput = this.draft.crossPost ? this.postUrl(this.draft.crossPost) : ''
      this.crossPostError = ''
      this.crossPostTitle = ''
      this.crossPostLoaded = Boolean(this.draft.crossPost)
      this.crossPostOriginal = null
      this.uploadDialogOpen = false
      this.coverDialogOpen = false
      this.uploadFiles = []
      this.uploadAlts = []
      this.uploadItems = []
      this.uploadAbort = null
      this.uploadRunCancelled = false
      this.uploadError = ''
      this.editingOriginal = null
      this.bodyAltEdits = {}
      this.vaultEditPrefillKey = ''
      this.vaultEditPrefillState = ''
      this.vaultEditPrefillCode = ''
      this.editorTouched = false
      this.dictationInsert = null
      this.mode = 'write'
      this.previewBody = this.vaultPublicPreviewBody(this.draft.body)
      if (this.previewTimer) {
        clearTimeout(this.previewTimer)
        this.previewTimer = null
      }
      this.lastSavedSnapshot = this.snapshotDraft(this.draft)
      if (!this.drafts.some(item => item.id === this.draft.id)) {
        this.saveState = 'idle'
        this.lastSavedAt = null
      } else {
        const saved = this.drafts.find(item => item.id === this.draft.id)
        this.lastSavedAt = saved.updatedAt
        this.saveState = 'saved'
      }
    },
    snapshotDraft (draft) {
      if (!draft) return ''
      return JSON.stringify({
        title: draft.title,
        body: draft.body,
        permlink: draft.permlink,
        description: draft.description,
        coverImage: draft.coverImage,
        tags: draft.tags,
        community: draft.community,
        alsoReblog: draft.alsoReblog,
        crossPost: draft.crossPost,
        beneficiaries: draft.beneficiaries,
        rewards: draft.rewards,
        aiTools: draft.aiTools,
        aiDisclosure: draft.aiDisclosure,
        countdown: draft.countdown,
        portfolio: draft.portfolio,
        collection: draft.collection,
        product: draft.product,
        poll: draft.poll,
        vault: draft.vault,
        authorDisplay: draft.authorDisplay,
        scheduledAt: draft.scheduledAt
      })
    },
    hasUnsavedDraft () {
      return Boolean(this.draft) &&
        draftHasContent(this.draft) &&
        this.snapshotDraft(this.draft) !== this.lastSavedSnapshot
    },
    scheduleAutosave () {
      if (this.snapshotDraft(this.draft) === this.lastSavedSnapshot) return
      this.saveState = 'dirty'
      if (!this.autosaveEnabled) {
        if (this.autosaveTimer) {
          clearTimeout(this.autosaveTimer)
          this.autosaveTimer = null
        }
        return
      }
      if (!draftHasContent(this.draft)) {
        return
      }
      if (this.autosaveTimer) clearTimeout(this.autosaveTimer)
      this.autosaveTimer = setTimeout(() => {
        this.autosaveTimer = null
        this.saveDraft({ silent: true })
      }, 700)
    },
    saveDraft ({ silent = false } = {}) {
      if (!this.draft || !draftHasContent(this.draft)) return false
      // Never take ownership of another account's local draft. A login switch
      // resets the editor, so this is a final guard against a stale writer.
      if (this.draft.owner && this.loggedInUser && this.draft.owner !== this.loggedInUser) {
        this.$q.notify({
          type: 'negative',
          message: 'This draft belongs to @' + this.draft.owner + '.',
          caption: 'Switch back to that account or start a new draft.',
          timeout: 6000
        })
        return false
      }
      const now = Date.now()
      const saved = normalizeDraft({
        ...this.draft,
        owner: this.loggedInUser || this.draft.owner,
        updatedAt: now
      }, now)
      const existing = this.drafts.find(item => item.id === this.draft.id)
      if (existing) {
        appendDraftHistory(LocalStorage, existing, {
          now,
          force: !silent,
          current: saved
        })
      }
      this.drafts = upsertDraft(this.drafts, saved, now)
      const ok = writeDrafts(LocalStorage, this.drafts, now)
      if (!ok) {
        this.saveState = 'error'
        if (!this.storageErrorNotified) {
          this.storageErrorNotified = true
          this.$q.notify({ type: 'negative', message: 'Could not save the draft', caption: 'Browser storage is full or unavailable.' })
        }
        return false
      }
      // Keep the in-memory draft as typed. Normalisation only applies to the
      // stored copy so a half-typed beneficiary or tag is not removed mid-edit.
      this.draft.owner = saved.owner
      this.draft.updatedAt = now
      this.lastSavedAt = now
      this.saveState = 'saved'
      this.lastSavedSnapshot = this.snapshotDraft(this.draft)
      this.refreshStorageUsage()
      if (!silent) this.$q.notify({ type: 'positive', message: 'Draft saved', caption: 'Kept in this browser as a local draft.' })
      return true
    },
    saveNow () {
      if (this.autosaveTimer) {
        clearTimeout(this.autosaveTimer)
        this.autosaveTimer = null
      }
      if (!draftHasContent(this.draft)) {
        if (this.draft) this.saveState = 'idle'
        this.$q.notify({ message: 'Nothing to save yet' })
        return
      }
      this.saveDraft()
    },
    flushAutosave () {
      if (this.autosaveTimer) {
        clearTimeout(this.autosaveTimer)
        this.autosaveTimer = null
      }
      if (!this.autosaveEnabled) return true
      if (this.draft && draftHasContent(this.draft) && this.snapshotDraft(this.draft) !== this.lastSavedSnapshot) {
        return this.saveDraft({ silent: true })
      }
      return true
    },
    onBeforeUnload (event) {
      if (!this.autosaveEnabled && this.hasUnsavedDraft()) {
        event.preventDefault()
        event.returnValue = ''
        return ''
      }
      this.flushAutosave()
    },
    onVisibilityChange () {
      if (document.visibilityState === 'hidden') this.flushAutosave()
    },
    duplicateAsNew () {
      if (!this.draft) return
      if (this.hasUnsavedDraft() && !this.saveDraft({ silent: true })) return
      const copy = duplicateDraftAsNew(this.draft, this.loggedInUser)
      this.draftView = 'active'
      this.setActiveDraft(copy)
      this.$router.replace({ name: 'compose' }).catch(() => {})
      this.$q.notify({
        message: 'Duplicated as a new draft.',
        caption: 'Payout settings now apply because this is a new post.',
        color: 'primary',
        timeout: 4000
      })
    },
    setSidePanel (value) {
      const next = ['publish', 'settings', 'drafts', 'clips'].includes(value) ? value : 'publish'
      this.sideTab = next
      this.$nextTick(() => this.revealSidePanel())
    },
    openSidePanel (value) {
      this.setSidePanel(value)
    },
    /** On narrow screens the rail sits below the editor, so bring it into view. */
    revealSidePanel () {
      if (typeof window === 'undefined' || window.innerWidth >= 1024) return
      const panel = this.$refs.side
      if (!panel) return
      // Leave room for the sticky tab rail, otherwise the first card scrolls in
      // underneath the tabs and its heading is hidden.
      const top = panel.getBoundingClientRect().top + window.scrollY - 64
      window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
    },
    startNewDraft () {
      if (this.draft && draftHasContent(this.draft) && this.snapshotDraft(this.draft) !== this.lastSavedSnapshot) {
        if (!this.saveDraft({ silent: true })) return
      }
      this.draftView = 'active'
      this.setActiveDraft(this.blankDraft())
      this.$router.replace({ name: 'compose', params: {} }).catch(() => {})
    },
    selectDraft (id) {
      const found = this.visibleDrafts.find(item => item.id === id)
      if (!found) return
      if (this.draft && this.snapshotDraft(this.draft) !== this.lastSavedSnapshot) {
        if (!this.saveDraft({ silent: true })) return
        const refreshed = this.drafts.find(item => item.id === id) || found
        this.setActiveDraft(refreshed)
      } else {
        this.setActiveDraft(found)
      }
      this.$router.replace({ name: 'compose', params: { draftId: id } }).catch(() => {})
    },
    requestDiscard (draft) {
      this.discardTarget = draft
      this.discardOpen = true
    },
    confirmDiscard () {
      const target = this.discardTarget
      this.discardOpen = false
      this.discardTarget = null
      if (!target) return
      this.drafts = removeDraftById(this.drafts, target.id)
      writeDrafts(LocalStorage, this.drafts)
      removeDraftHistory(LocalStorage, target.id)
      this.pinnedDraftIds = this.pinnedDraftIds.filter(id => id !== target.id)
      writePinnedDraftIds(LocalStorage, this.loggedInUser, this.pinnedDraftIds)
      this.refreshStorageUsage()
      if (this.draft && this.draft.id === target.id) {
        this.setActiveDraft(this.visibleDrafts[0] || this.blankDraft())
        this.$router.replace({ name: 'compose', params: this.visibleDrafts[0] ? { draftId: this.visibleDrafts[0].id } : {} }).catch(() => {})
      }
      this.$q.notify({ message: 'Draft discarded' })
    },
    setCommunity (value) {
      const tag = normalizeTag(value)
      this.draft.community = tag
      if (tag) this.rememberCommunity(tag)
    },
    addCommunity (value, done) {
      const tag = normalizeTag(value)
      if (!tag) {
        this.$q.notify({ message: 'Use lowercase letters, numbers and hyphens for a community tag.' })
        return
      }
      this.rememberCommunity(tag)
      done(tag)
    },
    setTags (value) {
      const tags = normalizeTags(value)
      if (Array.isArray(value) && value.length > MAX_TAGS) {
        this.$q.notify({ message: 'Up to ' + MAX_TAGS + ' tags are kept. Extra tags were dropped.' })
      }
      this.draft.tags = tags
      this.rememberTags(tags)
    },
    addTag (value, done) {
      const tag = normalizeTag(value)
      if (!tag) {
        this.$q.notify({ message: 'Use lowercase letters, numbers and hyphens for a tag.' })
        return
      }
      if (this.draft.tags.length >= MAX_TAGS && !this.draft.tags.includes(tag)) {
        this.$q.notify({ message: 'Up to ' + MAX_TAGS + ' tags are allowed.' })
        return
      }
      this.rememberTags([tag])
      done(tag)
    },
    setBeneficiaryPercent (index, value) {
      const bene = this.draft.beneficiaries[index]
      if (!bene) return
      const percent = Number(value)
      bene.weight = Number.isFinite(percent) ? Math.round(Math.max(0, Math.min(100, percent)) * 100) : 0
    },
    clampBeneficiary (index) {
      const bene = this.draft.beneficiaries[index]
      if (!bene) return
      const percent = Number(bene.weight) / 100
      bene.weight = Number.isFinite(percent) ? Math.round(Math.max(0, Math.min(100, percent)) * 100) : 0
    },
    addBeneficiary () {
      if (!this.canAddBeneficiary) return
      this.draft.beneficiaries.push({
        account: this.newBeneAccount.trim().toLowerCase(),
        weight: Math.round(Number(this.newBenePercent) * 100)
      })
      this.newBeneAccount = ''
      this.newBenePercent = 10
    },
    removeBeneficiary (index) {
      this.draft.beneficiaries.splice(index, 1)
    },
    postUrl (crossPost) {
      return 'https://banksia.io/@' + crossPost.author + '/' + crossPost.permlink
    },
    postLink (crossPost) {
      return '/@' + crossPost.author + '/' + crossPost.permlink
    },
    clearCrossPost () {
      this.draft.crossPost = null
      this.crossPostInput = ''
      this.crossPostTitle = ''
      this.crossPostError = ''
      this.crossPostLoaded = false
      this.crossPostOriginal = null
    },
    /** Copy the source title/body/category on explicit request, never silently. */
    applyCrossPostContent () {
      const post = this.crossPostOriginal || (this.draft && this.draft.crossPost)
      if (!post) {
        this.$q.notify({ message: 'Record a cross-post source first.' })
        return
      }
      const hasText = this.draft.title.trim() || this.draft.body.trim()
      const apply = () => {
        if (post.title) this.draft.title = post.title
        if (post.body) this.draft.body = post.body
        if (post.category) this.draft.community = normalizeTag(post.category)
        this.mode = 'write'
      }
      if (!hasText) {
        apply()
        this.$q.notify({ message: 'Original title and body copied', caption: 'Edit it before publishing.' })
        return
      }
      this.$q.dialog({
        title: 'Replace this draft?',
        message: 'Copying the original text replaces the current title and body.',
        cancel: true,
        persistent: true
      }).onOk(() => {
        apply()
        this.$q.notify({ message: 'Original title and body copied' })
      })
    },
    async loadCrossPost () {
      const parsed = parseHivePostUrl(this.crossPostInput)
      if (!parsed) {
        this.crossPostError = 'Enter a Hive post URL or @author/permlink.'
        return
      }
      this.crossPostError = ''
      this.loadingSource = true
      try {
        const post = await this.$hive.api.getContentAsync(parsed.author, parsed.permlink)
        if (!post || !post.author) {
          this.crossPostError = 'That post was not found on the Hive API.'
          return
        }
        this.draft.crossPost = { author: post.author, permlink: post.permlink }
        this.crossPostTitle = '“' + (post.title || post.permlink) + '” by @' + post.author
        this.crossPostLoaded = true
        this.crossPostOriginal = post
        if (this.crossPostInput !== this.postUrl(this.draft.crossPost)) {
          this.crossPostInput = this.postUrl(this.draft.crossPost)
        }
        this.$q.notify({
          type: 'positive',
          message: 'Cross-post source recorded',
          caption: this.draft.body.trim()
            ? 'Use “Copy original text” if you want the original body.'
            : 'Use “Copy original text” to start from the original.'
        })
      } catch (error) {
        this.crossPostError = 'Could not load that post. Check the URL and try again.'
        console.error('Failed to load cross-post source', error)
      } finally {
        this.loadingSource = false
      }
    },
    replaceBody (next, { focus = true } = {}) {
      this.draft.body = next.text
      this.$nextTick(() => {
        const element = this.$refs.body
        if (!element) return
        if (focus) {
          element.focus()
          element.setSelectionRange(next.start, next.end)
          return
        }
        // Dictation must not pull focus (and the on-screen keyboard) away
        // from the control panel, but an already-focused editor should still
        // show where the next phrase will land.
        if (document.activeElement === element) element.setSelectionRange(next.start, next.end)
      })
    },
    onVisualEditorUpdate (value) {
      if (!this.draft || typeof value !== 'string') return
      this.draft.body = value
    },
    onVisualEditorError (error) {
      console.error('Visual editor error', error)
      this.$q.notify({
        type: 'negative',
        message: 'The visual editor had a problem',
        caption: 'Your text is still in the draft. Switch to Write or HTML and keep editing.'
      })
    },
    visualEditorAction (method, ...args) {
      const editor = this.$refs.visualEditor
      if (editor && editor.ready !== false && typeof editor[method] === 'function') {
        editor[method](...args)
        return true
      }
      return false
    },
    applyAction (action) {
      if (!this.draft) return
      if (this.mode === 'visual') {
        if (!this.visualEditorAction('applyAction', action)) {
          this.mode = 'write'
          this.$q.notify({ type: 'warning', message: 'The visual editor is still loading. Try again in Write mode.' })
        }
        return
      }
      if (this.mode === 'preview') this.mode = 'write'
      const textarea = this.$refs.body
      const start = textarea ? textarea.selectionStart : this.draft.body.length
      const end = textarea ? textarea.selectionEnd : this.draft.body.length
      this.replaceBody(applyMarkdownAction(this.draft.body, start, end, action))
    },
    onEditorKeydown (event) {
      const action = shortcutMarkdownAction(event)
      if (action) {
        event.preventDefault()
        this.applyAction(action)
        return
      }
      if (event.key === 'Escape' && this.grammarFix) {
        event.preventDefault()
        this.closeGrammarFix()
        return
      }
      if (event.key === 'Tab' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault()
        this.applyAction({ type: event.shiftKey ? 'outdent' : 'indent' })
        return
      }
      if (
        event.key === 'Enter' &&
        !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey
      ) {
        const textarea = this.$refs.body
        if (textarea) {
          const next = continueMarkdownList(this.draft.body, textarea.selectionStart, textarea.selectionEnd)
          if (next) {
            event.preventDefault()
            this.replaceBody(next)
            return
          }
        }
      }
      if (event.key === 'Escape' && this.fullscreenEditor) {
        event.preventDefault()
        this.fullscreenEditor = false
        return
      }
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault()
        this.publish()
      }
    },
    onGlobalKeydown (event) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return
      if (String(event.key).toLowerCase() !== 's') return
      event.preventDefault()
      if (this.draft) this.saveNow()
    },
    checklistIcon (status) {
      if (status === 'ok') return 'check_circle'
      if (status === 'warn') return 'warning'
      return 'error'
    },
    publish () {
      if (!this.draft) return
      if (!this.loggedInUser) {
        openLogin()
        return
      }
      const errors = collectChecklistErrors(this.checklist)
      if (errors.length) {
        this.$q.notify({ type: 'negative', message: 'Fix the publish checklist first', caption: errors[0].detail })
        return
      }
      this.reviewOpen = true
    },
    async confirmPublish () {
      if (!this.draft || this.vaultBusy) return
      this.reviewOpen = false
      if (!this.loggedInUser) {
        this.$q.notify({ type: 'negative', message: 'Log in with Keychain, SmartLock or HiveAuth to publish.' })
        return
      }
      const errors = collectChecklistErrors(this.checklist)
      if (errors.length) {
        this.$q.notify({ type: 'negative', message: 'Fix the publish checklist first', caption: errors[0].detail })
        return
      }

      this.vaultBusy = true
      let receipt
      try {
        if (draftHasContent(this.draft)) this.saveDraft({ silent: true })
        const editing = this.draft.editing
        const isCommentEdit = Boolean(editing && editing.parentAuthor)
        const permlink = this.resolvedPermlink
        const alsoReblog = Boolean(!editing && this.postingToCommunity && this.draft.alsoReblog)
        const vaultDraft = normalizeVaultDraft(this.draft.vault)
        let body = this.draft.body
        let vaultMetadata
        let companions = []

        if (!isCommentEdit && vaultDraft.enabled) {
          if (!this.vaultAccountReady) await this.loadVaultAccount()
          const info = this.vaultSettingsInfo
          if (!info.enabled) {
            throw new Error('Vault is not configured for this blog. Set it up in Settings → Blog first.')
          }
          // A teaser-only edit can preserve the previous ciphertext without an
          // unlocked vault. Unlock only when a passphrase was entered or the
          // premium body needs re-encrypting (prepareVaultPublish then throws).
          let vault = getCreatorVault(this.loggedInUser)
          if (vault) {
            const { vaultNeedsPeriodRotation } = await this.vaultTools()
            if (vaultNeedsPeriodRotation(vault)) vault = await this.ensureVaultUnlocked()
          } else if (String(this.vaultPassphrase || '')) {
            vault = await this.ensureVaultUnlocked()
          }
          if (vault) await this.retryRelayRefreshIfNeeded(vault)
          const decision = await vaultMetadataForEdit({
            draft: this.draft,
            previousMetadata: editing ? editing.previousMetadata : null,
            vault,
            settings: info.settings,
            account: this.loggedInUser,
            permlink,
            now: new Date(),
            withDetails: true
          })
          if (!decision) throw new Error('Vault is not enabled for this draft.')
          if (!decision.unchanged) await this.assertVaultMatchesBulletin(vault, info.settings)
          body = decision.publicBody
          vaultMetadata = decision.vaultMetadata
          companions = Array.isArray(decision.companions) ? decision.companions : []
        } else if (!isCommentEdit && editing &&
          editing.previousMetadata && editing.previousMetadata.banksia_vault !== undefined) {
          // Switching Vault off on an edit removes the metadata key and the
          // marker. The old ciphertext comments stay on chain, as Hive cannot
          // delete them.
          vaultMetadata = null
          body = removeVaultMarker(body)
        } else if (!isCommentEdit && hasVaultMarker(body)) {
          body = removeVaultMarker(body)
        }

        const draftForOperation = body === this.draft.body ? this.draft : { ...this.draft, body }
        const item = postQueueItem({
          username: this.loggedInUser,
          draft: draftForOperation,
          permlink,
          // An edit keeps the original parent and does not resend comment options.
          parentPermlink: editing ? editing.parentPermlink : null,
          parentAuthor: editing ? editing.parentAuthor : '',
          commentOptions: !editing,
          previousMetadata: editing ? editing.previousMetadata : null,
          alsoReblog,
          vaultMetadata
        })
        const queued = this.queueAndCapture(item)
        const companionQueue = []
        if (companions.length) {
          const companionItems = premiumCompanionQueueItems({
            account: this.loggedInUser,
            permlink,
            companions
          })
          for (const companionItem of companionItems) {
            companionQueue.push(this.queueAndCapture(companionItem))
          }
        }
        this.rememberTags(this.draft.tags)
        this.rememberCommunity(this.draft.community)
        const publishedUrl = 'https://banksia.io/@' + this.loggedInUser + '/' + permlink
        receipt = createPublishReceipt({
          owner: this.loggedInUser,
          draft: this.draft,
          action: queued.action,
          queuedAt: queued.queuedAt,
          companions: companionQueue.map(companion => ({
            action: companion.action,
            queuedAt: companion.queuedAt
          })),
          permlink,
          url: publishedUrl,
          now: queued.queuedAt
        })
        if (receipt) {
          receipt = this.recordPublishReceipt(receipt)
          this.publishedReceiptId = receipt.id
        }
        this.publishedInfo = {
          author: this.loggedInUser,
          permlink,
          editing: Boolean(editing),
          alsoReblog,
          companions: companions.length,
          url: publishedUrl,
          receiptId: receipt?.id || ''
        }
        this.publishedOpen = true
        // Keep the local draft until the queued action is confirmed sent.
        // The receipt watcher prunes it only when the stored draft still
        // matches the queued snapshot.
        this.lastSavedSnapshot = this.snapshotDraft(this.draft)

        this.$q.notify({
          type: isOnline() ? 'positive' : 'warning',
          message: isOnline()
            ? (editing
                ? 'Edit queued for signing'
                : (alsoReblog ? 'Post and blog reblog queued for signing' : 'Post queued for signing'))
            : 'Queued, but you are offline',
          caption: (isOnline()
            ? 'Open the action queue to sign and broadcast it.'
            : 'Reconnect, then retry the failed queue item.') + ' @' + this.loggedInUser + '/' + permlink +
            (companions.length ? ' · ' + companions.length + ' companion comment(s)' : ''),
          timeout: 7000
        })
        return receipt
      } catch (error) {
        this.$q.notify({ type: 'negative', message: 'Could not queue the post', caption: error.message })
        console.error('Failed to queue post', error)
        return null
      } finally {
        this.vaultBusy = false
      }
    },
    exportCurrent () {
      if (!draftHasContent(this.draft)) {
        this.$q.notify({ message: 'There is nothing to export yet.' })
        return
      }
      const status = exportFile(draftExportFileName(this.draft), serializeDraftExport(this.draft), 'application/json')
      if (status === true) this.$q.notify({ type: 'positive', message: 'Draft exported' })
      else this.$q.notify({ type: 'negative', message: 'Could not export the draft', caption: String(status) })
    },
    exportAll () {
      if (!this.visibleDrafts.length) return
      const status = exportFile(
        'hive-drafts-' + dayjs().format('YYYY-MM-DD') + '.json',
        serializeDraftExport(this.visibleDrafts),
        'application/json'
      )
      if (status === true) this.$q.notify({ type: 'positive', message: 'Drafts exported', caption: this.visibleDrafts.length + ' drafts backed up.' })
      else this.$q.notify({ type: 'negative', message: 'Could not export drafts', caption: String(status) })
    },
    triggerImport () {
      this.$refs.importInput?.click()
    },
    async onImportFile (event) {
      const input = event.target
      const file = input.files && input.files[0]
      input.value = ''
      if (!file) return
      try {
        const text = await file.text()
        const parsed = parseDraftExport(text, { owner: this.loggedInUser })
        if (parsed.error) {
          this.$q.notify({ type: 'negative', message: 'Import failed', caption: parsed.error })
          return
        }
        // Persist the active draft first; importing replaces the editor.
        if (this.hasUnsavedDraft() && !this.saveDraft({ silent: true })) return
        const merged = mergeImportedDrafts(this.drafts, parsed.drafts, { owner: this.loggedInUser })
        this.drafts = merged.drafts
        if (!writeDrafts(LocalStorage, this.drafts)) {
          this.$q.notify({ type: 'negative', message: 'Could not save imported drafts', caption: 'Browser storage is full or unavailable.' })
          return
        }
        this.refreshStorageUsage()
        this.$q.notify({
          type: 'positive',
          message: 'Drafts imported',
          caption: merged.added + ' added · ' + merged.updated + ' updated' + (merged.skipped ? ' · ' + merged.skipped + ' skipped' : '')
        })
        const first = this.drafts.find(item => parsed.drafts.some(imported => imported.id === item.id))
        if (first) this.setActiveDraft(first)
      } catch (error) {
        this.$q.notify({ type: 'negative', message: 'Could not read that file', caption: error.message })
        console.error('Failed to import drafts', error)
      }
    },
    draftTime (value) {
      return value ? dayjs.utc(value).fromNow() : ''
    }
  }
}
</script>
