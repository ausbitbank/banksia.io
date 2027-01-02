<template>
  <q-page class="post-page">
    <div class="post-shell">
      <div class="post-reading-progress" aria-hidden="true">
        <span :style="{ width: readingProgress + '%' }"></span>
      </div>
      <div class="post-error" v-if="error !== null">
        <q-card flat bordered class="post-state-card">
          <q-icon name="error_outline" size="2.2em" color="orange" aria-hidden="true" />
          <h1 class="post-state-card__title">Post not available</h1>
          <p class="post-state-card__text">
            This post may have been deleted, moved to a different link, or the address may be mistyped.
          </p>
          <details v-if="error.name || error.message || error.data" class="post-state-card__details">
            <summary>Technical details</summary>
            <p v-if="error.name || error.message" class="post-state-card__text">{{ error.name }}: {{ error.message }}</p>
            <p v-if="typeof error.data === 'string'" class="post-state-card__text">{{ error.data }}</p>
          </details>
          <q-btn
            v-if="error.cause && error.cause.code === -31999 && typeof error.cause.data === 'string' && error.cause.data.startsWith('Post ')"
            class="q-mb-md"
            label="Find the transaction"
            color="primary"
            icon="search"
            no-caps
            @click="findDeletedPost(error.data)"
          />
          <div class="row q-gutter-sm justify-center">
            <q-btn outline no-caps color="primary" icon="arrow_back" label="Back to browse" to="/created" />
            <q-btn flat no-caps color="primary" icon="refresh" label="Retry" @click="init" />
          </div>
        </q-card>
      </div>

      <div v-else-if="isRevisionView && revisionError" class="post-error">
        <q-card flat bordered class="post-state-card">
          <q-icon name="history" size="2.2em" color="primary" aria-hidden="true" />
          <h1 class="post-state-card__title">Revision not available</h1>
          <p class="post-state-card__text">{{ revisionError }}</p>
          <div class="row q-gutter-sm justify-center">
            <q-btn unelevated no-caps color="primary" icon="article" :label="'Read the current ' + contentNoun" :to="postLink" />
            <q-btn outline no-caps color="primary" icon="history" label="All revisions" :to="revisionLink" />
            <q-btn flat no-caps color="primary" icon="refresh" label="Retry" @click="retryRevision" />
          </div>
        </q-card>
      </div>

      <div
        v-else-if="!post || (isRevisionView && !activeRevision)"
        class="post-loading"
        :aria-label="isRevisionView ? 'Loading archived revision' : 'Loading post'"
        role="status"
        aria-busy="true"
      >
        <div class="post-loading__article">
          <q-skeleton type="rect" height="30px" width="68%" />
          <q-skeleton type="rect" height="16px" width="42%" class="q-mt-md" />
          <q-skeleton type="rect" height="16px" width="30%" class="q-mt-sm" />
          <q-skeleton type="rect" height="420px" class="q-mt-lg" />
        </div>
        <aside class="post-loading__sidebar" aria-hidden="true">
          <q-skeleton type="rect" height="190px" />
          <q-skeleton type="rect" height="230px" />
        </aside>
      </div>

      <profile-skin v-else :account="account" :author="author" context="post" :reputation="post && post.author_reputation">
      <div v-if="postModeration.primary" class="post-moderation">
        <moderation-notice
          :decision="postModeration"
          :show-disclosure="moderationStore && moderationStore.shouldDisclose"
          @dismiss-disclosure="moderationMarkDisclosure"
          @show="moderationShowItem(postModeration)"
          @show-author="moderationShowAuthor(postModeration)"
          @hide-author="moderationHideAuthor(postModeration)"
          @ignore-voter="moderationToggleIgnoredVoter"
        />
      </div>
      <div v-if="isRevisionView && activeRevision" class="post-revision-banner" role="status">
        <div class="post-revision-banner__copy">
          <div class="post-revision-banner__eyebrow">
            <q-icon name="history" size="16px" aria-hidden="true" />
            Archived revision {{ activeRevision.version }} of {{ revisionHistory.versions.length }}
          </div>
          <p class="post-revision-banner__text">
            This is an earlier version of the {{ contentNoun }}, recorded on the Hive blockchain on
            <time :datetime="activeRevision.timestamp">{{ formatRevisionDate(activeRevision.timestamp) }}</time>.
            Votes, replies and the current text apply to the latest version.
          </p>
          <p
            v-if="revisionHistory.verification && revisionHistory.verification.checked && !revisionHistory.verification.matches"
            class="post-revision-banner__warn"
          >
            History may be incomplete: the latest indexed revision does not match the current {{ contentNoun }}.
          </p>
        </div>
        <div class="post-revision-banner__actions">
          <q-btn unelevated no-caps color="primary" icon="article" label="Read latest" :to="postLink" />
          <q-btn outline no-caps color="primary" icon="history" label="All revisions" :to="revisionLink" />
        </div>
      </div>
      <div class="post-grid">
          <article class="post-article">
            <q-card flat bordered class="post-article-card">
              <header class="post-hero">
                <div class="post-hero__eyebrow">
                  <router-link v-if="communityTitle" :to="linkCommunity(communityName)">
                    {{ communityTitle }}
                  </router-link>
                  <router-link v-else-if="post.category" :to="linkDetect(post.category)">
                    {{ post.category }}
                  </router-link>
                  <span class="post-hero__dot">·</span>
                  <time :datetime="post.created">{{ formattedCreated }}</time>
                  <template v-if="isRevisionView && activeRevision">
                    <span class="post-hero__dot">·</span>
                    <span class="post-hero__muted">revision {{ activeRevision.version }} · {{ formatRevisionDate(activeRevision.timestamp) }}</span>
                  </template>
                  <template v-else-if="isEdited">
                    <span class="post-hero__dot">·</span>
                    <span class="post-hero__muted">
                      edited {{ timeDelta(post.last_update) }}
                      <template v-if="revisionLink"> · <router-link :to="revisionLink">history</router-link></template>
                    </span>
                  </template>
                </div>

                <h1 class="post-hero__title" :lang="contentLanguage || null" dir="auto">{{ stripHtml(displayTitle) || ('Comment by @' + author) }}</h1>

                <div class="post-reply-to" v-if="post.parent_author">
                  Reply to
                  <router-link :to="linkAccount(post.parent_author)">{{ post.parent_author }}</router-link> /
                  <router-link :to="linkPost(post.parent_author, post.parent_permlink)">{{ post.parent_permlink }}</router-link>
                </div>

                <div v-if="crossPostSource" class="post-crosspost">
                  <q-icon name="repeat" size="15px" aria-hidden="true" />
                  <span>Cross-post of</span>
                  <router-link :to="linkPost(crossPostSource.author, crossPostSource.permlink)">
                    @{{ crossPostSource.author }}/{{ crossPostSource.permlink }}
                  </router-link>
                </div>

                <div v-if="!isRevisionView && (hasAiDisclosure || hasHumanDisclosure || isPortfolio || isCollection || countdownLabel || isPoll)" class="post-badges">
                  <a
                    v-if="isPoll"
                    href="#post-poll"
                    class="post-badge post-badge--poll"
                    aria-label="Jump to the poll on this post"
                    @click.prevent="jumpToPoll"
                  >
                    <q-icon name="how_to_vote" size="14px" aria-hidden="true" />
                    Poll
                  </a>
                  <span v-if="hasAiDisclosure" class="post-badge post-badge--ai" tabindex="0">
                    <q-icon name="smart_toy" size="14px" aria-hidden="true" />
                    AI-assisted
                    <q-tooltip>{{ aiToolLabels.join(' · ') }}</q-tooltip>
                  </span>
                  <span v-if="hasHumanDisclosure" class="post-badge post-badge--human" tabindex="0">
                    <q-icon name="eco" size="14px" aria-hidden="true" />
                    100% human
                    <q-tooltip>Author declares no AI tools were used.</q-tooltip>
                  </span>
                  <span v-if="isPortfolio" class="post-badge">
                    <q-icon name="collections" size="14px" aria-hidden="true" />
                    Portfolio
                  </span>
                  <span v-if="isCollection" class="post-badge">
                    <q-icon name="library_books" size="14px" aria-hidden="true" />
                    Collection
                  </span>
                  <span v-if="countdownLabel" class="post-badge post-badge--countdown">
                    <q-icon name="timer" size="14px" aria-hidden="true" />
                    {{ countdownLabel }}
                  </span>
                </div>

                <div class="post-hero__meta">
                  <router-link :to="linkAccount(author)" class="post-author">
                    <q-avatar size="32px">
                      <profile-avatar :account="account" :username="author" :alt="'Avatar of @' + author" />
                    </q-avatar>
                    <span class="post-author__name">@{{ author }}</span>
                    <span class="post-author__rep" :title="'Reputation ' + reputation">{{ reputation }}</span>
                  </router-link>
                  <span class="post-hero__dot">·</span>
                  <span>{{ readingTime }} min read</span>
                  <span class="post-hero__dot">·</span>
                  <span>{{ tidyNumber(wordCount) }} words</span>
                  <template v-if="!isRevisionView">
                    <span class="post-hero__dot">·</span>
                    <button type="button" class="post-hero__linkbtn" @click="scrollToComments">{{ commentCount }} comments</button>
                    <template v-if="reblogCount">
                      <span class="post-hero__dot">·</span>
                      <span>{{ reblogCount }} reblogs</span>
                    </template>
                  </template>
                </div>

                <div v-if="!isRevisionView" class="post-hero__actions">
                  <vote
                    v-if="loggedInUser"
                    quick-vote
                    :author="author"
                    :permlink="permlink"
                    :votes="post.active_votes || []"
                    @Voted="refreshPost"
                  />
                  <q-btn
                    v-else
                    class="vote-control__btn vote-control__btn--up"
                    size="sm"
                    dense
                    flat
                    no-caps
                    icon="thumb_up_off_alt"
                    :label="voteCount + ' votes'"
                    aria-label="View votes on this post"
                    @click="showVotes = true"
                  />
                  <q-btn class="post-action-btn" v-if="loggedInUser" flat dense no-caps icon="comment" label="Reply" @click="showReply = true" />
                  <q-btn class="post-action-btn" flat dense no-caps icon="share" label="Share" @click="showShareDialog = true" />
                  <reader-tools
                    class="post-action-btn"
                    :post-key="postKey"
                    :text="speechText"
                    :language="contentLanguage"
                    @highlights-changed="rerenderHighlights"
                    @show-highlight="showPostHighlight"
                  />
                  <bookmark-button class="post-action-btn" :post="post" label />
                  <save-offline-button class="post-action-btn" :post="post" label />
                  <reblog class="post-action-btn" v-if="loggedInUser" label="Reblog this post" :author="author" :permlink="permlink" :reblogged="alreadyReblogged" />
                </div>
              </header>

              <nav v-if="headings.length > 1" class="post-toc" aria-label="Post contents">
                <details open>
                  <summary>
                    Contents
                    <span class="post-toc__count">{{ headings.length }}</span>
                  </summary>
                  <ol class="post-toc__list" dir="auto">
                    <li
                      v-for="item in headings"
                      :key="item.id"
                      class="post-toc__item"
                      :class="'post-toc__item--h' + item.level"
                    >
                      <a :href="'#' + item.id" @click.prevent="jumpToHeading(item.id)">{{ item.text }}</a>
                    </li>
                  </ol>
                </details>
              </nav>

              <div class="post-body-section" :style="readerBodyStyle" :lang="contentLanguage || null" :dir="contentDirection">
                <render v-if="bodyVisible && displayBody && richBody" :input="displayBody" class="postbody" preload :links-disabled="postQuarantine" :hide-media="postQuarantine" @headings="onHeadings" @rendered="onBodyRendered" />
                <p v-else-if="bodyVisible && displayBody" class="postbody postbody--plain">{{ plainBody }}</p>
                <VaultTieredSections
                  v-if="!isRevisionView && vaultMetadata && Array.isArray(vaultMetadata.sections)"
                  :metadata="vaultMetadata"
                  :sections="vaultSections"
                  :state="vaultState"
                  :plan="vaultPlan"
                  :plans="vaultPlans"
                  :blog="blogAccountName"
                  :reader-account="readerAccount"
                  :owner="isPostOwner"
                  :permlink="post ? post.permlink : ''"
                  @subscribe="onVaultSubscribe"
                  @use-device="onVaultUseDevice"
                  @restore="onVaultRestore"
                  @retry="onVaultRetry"
                  @unlock-reader="onVaultUnlockReader"
                />
                <VaultLockedSection
                  v-else-if="!isRevisionView && vaultMetadata"
                  :metadata="vaultMetadata"
                  :plaintext="vaultPlaintext"
                  :state="vaultState"
                  :plan="vaultPlan"
                  :plans="vaultPlans"
                  :blog="blogAccountName"
                  :reader-account="readerAccount"
                  :owner="isPostOwner"
                  :permlink="post ? post.permlink : ''"
                  @subscribe="onVaultSubscribe"
                  @use-device="onVaultUseDevice"
                  @restore="onVaultRestore"
                  @retry="onVaultRetry"
                  @unlock-reader="onVaultUnlockReader"
                />
                <q-skeleton v-if="!displayBody && !vaultMetadata && !isRevisionView" type="rect" height="220px" />
              </div>

              <!-- The poll closes the article: readers finish the post, then vote.
                   The hero badge links down to this anchor. -->
              <PollCard v-if="isPoll && !isRevisionView" :post="post" :metadata="postMeta" anchor-id="post-poll" />

              <!-- The plain-text fallback is shorter than the rich article. Keep the
                   content below the body out of layout until the rich render lands
                   so the swap cannot push visible cards down the page (CLS). -->
              <footer v-if="richBody && postTags.length" class="post-tags" aria-label="Post tags">
                <span v-for="tag in postTags" :key="tag" class="post-tag-item">
                  <router-link v-if="linkTag(tag)" :to="linkTag(tag)" class="post-tag">#{{ tag }}</router-link>
                  <span v-else class="post-tag" :title="'#' + tag + ' is not a valid Hive tag'">#{{ tag }}</span>
                  <button
                    type="button"
                    class="post-tag-toggle"
                    :class="{ 'is-active': isTagIgnored(tag) }"
                    :aria-label="(isTagIgnored(tag) ? 'Stop ignoring' : 'Ignore') + ' #' + tag + ' in feeds'"
                    :title="(isTagIgnored(tag) ? 'Stop ignoring' : 'Ignore') + ' #' + tag + ' in feeds'"
                    @click="toggleTag(tag)"
                  >
                    <q-icon :name="isTagIgnored(tag) ? 'visibility' : 'visibility_off'" size="12px" aria-hidden="true" />
                  </button>
                </span>
              </footer>
            </q-card>

            <section v-if="richBody && !isRevisionView" class="post-after home-card" aria-labelledby="post-after-title">
              <div class="post-after__head">
                <div>
                  <div class="home-eyebrow">Before you go</div>
                  <h2 id="post-after-title" class="home-panel__title">Keep reading, keep in touch</h2>
                </div>
                <bookmark-button :post="post" label />
              </div>

              <div class="post-after__author">
                <q-avatar size="44px" class="post-after__avatar">
                  <profile-avatar :account="account" :username="author" :alt="'Avatar of @' + author" />
                </q-avatar>
                <div class="post-after__author-text">
                  <router-link :to="linkAccount(author)" class="post-after__author-name">@{{ author }}</router-link>
                  <span class="post-after__author-meta">{{ reputation }} reputation · {{ readingTime }} min read</span>
                </div>
                <follow-button :username="author" />
              </div>

              <div class="post-after__actions">
                <q-btn
                  v-if="loggedInUser"
                  outline
                  no-caps
                  color="primary"
                  icon="edit"
                  label="Write a reply"
                  @click="inlineComposerOpen = !inlineComposerOpen"
                />
                <q-btn
                  v-else
                  outline
                  no-caps
                  color="primary"
                  icon="login"
                  label="Sign in to reply"
                  @click="openLogin"
                />
                <q-btn flat no-caps icon="forum" :label="commentCount + ' comments'" @click="scrollToComments" />
                <div class="post-after__tip">
                  <tip-button :account="author" :permlink="permlink" />
                </div>
              </div>

              <div v-if="inlineComposerOpen" class="post-after__composer">
                <comment-form
                  heading="Join the conversation"
                  :context="'Replying to @' + author"
                  submit-label="Reply"
                  :parent-author="author"
                  :parent-permlink="permlink"
                  @cancel="inlineComposerOpen = false"
                  @posted="onCommentPosted"
                />
              </div>

              <div v-if="moreFromAuthor.length" class="post-after__more">
                <h3 class="post-after__more-title">More from @{{ author }}</h3>
                <ul class="post-after__more-list">
                  <li v-for="item in moreFromAuthor" :key="item.permlink">
                    <router-link :to="'/@' + item.author + '/' + item.permlink">
                      {{ item.title || item.permlink }}
                    </router-link>
                  </li>
                </ul>
              </div>
            </section>
          </article>

        <aside class="post-sidebar" aria-label="Post information">
          <div class="post-sidebar__inner">
            <q-card flat bordered class="home-card post-side-card post-author-card">
              <div class="post-side-card__head">
                <h2 class="post-side-card__title">Author</h2>
              </div>
              <div class="post-side-card__body">
                <div class="post-author-card__top">
                  <q-avatar size="48px" class="post-author-card__avatar">
                    <profile-avatar :account="account" :username="author" :alt="'Avatar of @' + author" />
                  </q-avatar>
                  <div class="post-author-card__ident">
                    <span v-if="displayAuthor" class="post-author-card__display">{{ displayAuthor }}</span>
                    <router-link :to="linkAccount(author)" class="post-author-card__name" :title="'@' + author">@{{ author }}</router-link>
                    <span class="post-author-card__rep">Reputation <strong>{{ reputation }}</strong></span>
                  </div>
                </div>
                <p v-if="authorAbout" class="post-author-card__about">{{ authorAbout }}</p>
                <q-btn outline no-caps color="primary" icon="person" label="Open profile" :to="linkAccount(author)" class="post-side-card__action" />
                <follow-button :username="author" block class="post-author-card__follow" />
              </div>
            </q-card>

            <q-card flat bordered class="home-card post-side-card">
              <div class="post-side-card__head">
                <h2 class="post-side-card__title">Post details</h2>
                <span class="post-side-card__hint">On-chain</span>
              </div>
              <div class="post-side-card__body">
                <dl class="post-facts">
                  <div class="post-fact">
                    <dt><q-icon name="calendar_today" aria-hidden="true" /><span>Published</span></dt>
                    <dd><time :datetime="post.created">{{ formattedCreated }}</time></dd>
                  </div>
                  <div class="post-fact" v-if="isEdited">
                    <dt><q-icon name="edit" aria-hidden="true" /><span>Edited</span></dt>
                    <dd>
                      <router-link v-if="revisionLink" :to="revisionLink">{{ timeDelta(post.last_update) }}</router-link>
                      <span v-else>{{ timeDelta(post.last_update) }}</span>
                    </dd>
                  </div>
                  <div class="post-fact" v-if="communityTitle">
                    <dt><q-icon name="forum" aria-hidden="true" /><span>Community</span></dt>
                    <dd :title="communityTitle"><router-link :to="linkCommunity(communityName)">{{ communityTitle }}</router-link></dd>
                  </div>
                  <div class="post-fact" v-if="post.category && post.category !== communityName">
                    <dt><q-icon name="label" aria-hidden="true" /><span>Tag</span></dt>
                    <dd :title="post.category">
                      <router-link v-if="linkDetect(post.category)" :to="linkDetect(post.category)">{{ post.category }}</router-link>
                      <span v-else :title="'#' + post.category + ' is not a valid Hive tag'">{{ post.category }}</span>
                    </dd>
                  </div>
                  <div class="post-fact" v-if="postMeta && postMeta.app">
                    <dt><q-icon name="fingerprint" aria-hidden="true" /><span>App</span></dt>
                    <dd :title="postMeta.app">{{ postMeta.app }}</dd>
                  </div>
                  <div class="post-fact">
                    <dt><q-icon name="thumb_up" aria-hidden="true" /><span>Votes</span></dt>
                    <dd><button type="button" class="post-fact__button" @click="showVotes = true">{{ tidyNumber(voteCount) }}</button></dd>
                  </div>
                  <div class="post-fact" v-if="payoutDisplay">
                    <dt><q-icon name="monetization_on" aria-hidden="true" /><span>Payout</span></dt>
                    <dd>{{ payoutDisplay }}</dd>
                  </div>
                  <div
                    class="post-fact"
                    v-for="bene in post.beneficiaries || []"
                    :key="bene.account + '-' + bene.weight"
                  >
                    <dt><q-icon name="alt_route" aria-hidden="true" /><span>Beneficiary</span></dt>
                    <dd :title="'@' + bene.account">@{{ bene.account }} {{ bene.weight / 100 }}%</dd>
                  </div>
                </dl>

                <ul v-if="postNotices.length" class="post-notices" aria-label="Post reward notices">
                  <li v-for="notice in postNotices" :key="notice.text" class="post-notice">
                    <q-icon :name="notice.icon" size="16px" aria-hidden="true" />
                    <span>{{ notice.text }}</span>
                  </li>
                </ul>
              </div>
            </q-card>

            <q-card flat bordered class="home-card post-side-card">
              <div class="post-side-card__head">
                <h2 class="post-side-card__title">Actions</h2>
              </div>
              <div class="post-side-card__body post-side-card__actions">
                <tip-button v-if="!isRevisionView" :account="post.author" :permlink="post.permlink" />
                <template v-if="isOwnPost && !isRevisionView">
                  <q-btn outline no-caps color="primary" icon="edit" label="Edit post" class="post-side-card__action" :to="editLink" />
                  <q-btn outline no-caps color="negative" icon="delete_outline" label="Delete post" class="post-side-card__action" :disable="hasReplies" @click="deleteOpen = true" />
                  <span v-if="hasReplies" class="post-side-card__hint">Replies must be removed before this post can be deleted.</span>
                </template>
                <q-btn outline no-caps color="primary" icon="history" label="Revision history" class="post-side-card__action" :to="revisionLink" />
                <q-btn outline no-caps color="primary" icon="code" :label="isRevisionView ? 'Current ' + contentNoun + ' metadata' : 'Full post metadata'" class="post-side-card__action">
                  <q-popup-proxy>
                    <q-card class="post-meta-card">
                      <json-viewer :data="post" :deep="1" title="Post metadata" />
                    </q-card>
                  </q-popup-proxy>
                </q-btn>
              </div>
            </q-card>

            <nav class="post-external" aria-label="View this post on other Hive front ends">
              <span class="post-external__label">View on</span>
              <a :href="linkHiveBlogPost(author, permlink)" target="_blank" rel="noopener noreferrer">Hive.blog</a>
              <span class="post-external__dot" aria-hidden="true">·</span>
              <a :href="linkPeakdPost(author, permlink)" target="_blank" rel="noopener noreferrer">PeakD</a>
              <span class="post-external__dot" aria-hidden="true">·</span>
              <a :href="linkEcencyPost(author, permlink)" target="_blank" rel="noopener noreferrer">Ecency</a>
            </nav>
          </div>
        </aside>

        <comments v-if="richBody && !isRevisionView" ref="comments" class="post-comments" :author="author" :permlink="permlink" :comment-count="commentCount" :refresh-token="commentRefreshToken" />

        <section v-if="similarPosts.length && !isRevisionView" class="home-card home-panel post-similar" aria-labelledby="post-similar-title">
          <div class="home-panel__head">
            <div>
              <div class="home-eyebrow">Semantic</div>
              <h2 id="post-similar-title" class="home-panel__title">Similar posts</h2>
            </div>
          </div>
          <div class="home-panel__body post-similar__body">
            <ul class="post-similar__list">
              <li v-for="item in similarPosts" :key="item.author + '/' + item.permlink">
                <router-link :to="'/@' + item.author + '/' + item.permlink" class="post-similar__link">
                  <span class="post-similar__title">{{ item.title || excerpt(item.body) || 'Untitled post' }}</span>
                  <span class="post-similar__meta">@{{ item.author }} · {{ item.created ? createdLabel(item.created) : 'Hive' }}</span>
                </router-link>
              </li>
            </ul>
          </div>
        </section>
      </div>
      </profile-skin>
    </div>

    <div
      v-if="highlightSelection"
      class="post-highlight-toolbar"
      :style="highlightToolbarStyle"
      role="toolbar"
      aria-label="Selected text actions"
      @mousedown.prevent
    >
      <q-btn flat dense no-caps icon="highlight" label="Highlight" @click="saveHighlightSelection" />
      <q-btn flat dense no-caps icon="content_copy" label="Copy" @click="copyHighlightSelection" />
    </div>

    <q-dialog v-model="showVotes">
      <votes-dialog v-if="post" :votes="post.active_votes || []" :author="post.author" :permlink="post.permlink" :post="post" />
    </q-dialog>

    <q-dialog v-model="showReply">
      <q-card class="post-dialog-card post-comment-card">
        <comment-form
          v-if="post"
          heading="Reply to post"
          :context="'Replying to @' + author"
          submit-label="Reply"
          :parent-author="post.author"
          :parent-permlink="post.permlink"
          @cancel="showReply = false"
          @posted="onCommentPosted"
        />
      </q-card>
    </q-dialog>

    <q-dialog v-model="showShareDialog" aria-labelledby="post-share-title">
      <q-card class="post-share-card">
        <q-card-section>
          <h2 id="post-share-title" class="post-share-card__title">Share this post</h2>
          <shareButtons v-if="post" :title="shareTitle" :url="shareUrl" />
        </q-card-section>
      </q-card>
    </q-dialog>

    <q-dialog v-model="deleteOpen" aria-labelledby="post-delete-title">
      <q-card class="post-delete-card">
        <q-card-section>
          <div class="home-eyebrow">Delete</div>
          <h2 id="post-delete-title" class="home-panel__title">Delete this post?</h2>
          <p class="post-delete-card__text">
            This queues a <code>delete_comment</code> operation for
            @{{ author }}/{{ permlink }}. Deletion is permanent on chain, and the
            URL stops resolving.
          </p>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" @click="deleteOpen = false" />
          <q-btn unelevated no-caps color="negative" icon="delete_forever" label="Delete" @click="confirmDelete" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <reader-playback-bar />
  </q-page>
</template>

<style scoped>
.post-page {
  min-width: 0;
}

.post-shell {
  width: 100%;
  max-width: 1120px;
  margin: 0 auto;
  padding: var(--space-4) var(--space-4) var(--space-6);
}

.post-reading-progress {
  position: fixed;
  top: 48px;
  left: 0;
  right: 0;
  z-index: 900;
  height: 2px;
  background: color-mix(in srgb, var(--c-text) 6%, transparent);
  pointer-events: none;
}

.post-reading-progress span {
  display: block;
  height: 100%;
  background: var(--c-link);
  transition: width 0.08s linear;
}

.post-toc {
  margin: 0 1.5rem 0.75rem;
  padding: 0.55rem 0.75rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.post-toc summary {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  cursor: pointer;
}

.post-toc__count {
  padding: 0 0.35rem;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 8%, transparent);
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  letter-spacing: 0;
}

.post-toc__list {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  margin: 0.55rem 0 0;
  padding: 0;
  list-style: none;
}

.post-toc__item a {
  display: block;
  padding: 0.2rem 0.35rem;
  border-radius: var(--radius-sm);
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  line-height: 1.4;
  text-decoration: none;
}

.post-toc__item--h3 a {
  padding-left: 1.2rem;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
}

.post-toc__item a:hover,
.post-toc__item a:focus-visible {
  background: color-mix(in srgb, var(--c-link) 9%, transparent);
  color: var(--c-link-hover);
}

.post-after {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin-top: var(--space-3);
  padding: var(--space-4);
  border-radius: var(--radius-card);
}

.post-after__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.post-after__head .home-panel__title {
  margin: 0.15rem 0 0;
}

.post-after__author {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  padding: var(--space-2) 0;
  border-top: 1px solid var(--border-subtle);
  border-bottom: 1px solid var(--border-subtle);
}

.post-after__avatar {
  flex: none;
  border: 1px solid var(--border-subtle);
}

.post-after__author-text {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  flex: 1;
  min-width: 0;
}

.post-after__author-name {
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
  text-decoration: none;
}

.post-after__author-name:hover {
  color: var(--c-link-hover);
}

.post-after__author-meta {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.post-after__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.post-after__tip {
  flex: 1 1 220px;
  min-width: 180px;
}

.post-after__composer {
  padding-top: var(--space-2);
  border-top: 1px solid var(--border-subtle);
}

.post-after__more-title {
  margin: 0 0 0.4rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.post-after__more-list {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.post-after__more-list a {
  display: block;
  padding: 0.2rem 0.35rem;
  border-radius: var(--radius-sm);
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
  line-height: 1.4;
  text-decoration: none;
}

.post-after__more-list a:hover,
.post-after__more-list a:focus-visible {
  background: color-mix(in srgb, var(--c-link) 8%, transparent);
  color: var(--c-link-hover);
}

.post-author-card__follow {
  margin-top: var(--space-2);
}

.post-moderation {
  width: 100%;
  max-width: 960px;
  margin: var(--space-3) auto 0;
  padding: 0 var(--space-3);
}

.post-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 312px;
  grid-template-areas:
    "article sidebar"
    "comments sidebar"
    "similar similar";
  align-items: start;
  gap: var(--space-4);
}

.post-similar {
  grid-area: similar;
}

.post-article {
  grid-area: article;
  min-width: 0;
}

.post-grid .post-comments {
  grid-area: comments;
  margin-top: 0;
}

.post-article-card {
  overflow: hidden;
}

.post-hero {
  padding: 1.3rem 1.5rem 1rem;
}

.post-hero__eyebrow {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.post-hero__eyebrow a {
  color: var(--c-link);
  font-weight: 600;
  text-decoration: none;
}

.post-hero__dot {
  color: var(--c-text-faint);
}

.post-hero__muted {
  letter-spacing: 0;
  text-transform: none;
}

.post-hero__title {
  margin: 0.55rem 0 0.7rem;
  font-size: clamp(1.5rem, 3vw, 2.05rem);
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.015em;
  overflow-wrap: anywhere;
}

.post-hero__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem 0.5rem;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.post-author {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-weight: 600;
}

.post-author__name {
  color: var(--c-text);
}

.post-author__rep {
  padding: 0 0.35rem;
  border-radius: 3px;
  background: color-mix(in srgb, var(--c-text) 8%, transparent);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  font-weight: 500;
}

.post-hero__linkbtn {
  padding: 0;
  border: 0;
  background: none;
  color: var(--c-link);
  font: inherit;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 0.14em;
}

.post-hero__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.9rem;
  padding-top: 0.7rem;
  border-top: 1px solid var(--border-subtle);
}

.post-hero__actions > * {
  flex: none;
}

.post-hero__actions :deep(.post-action-btn.q-btn) {
  min-height: 30px;
  padding: 0 10px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.post-hero__actions :deep(.post-action-btn.q-btn:hover) {
  border-color: color-mix(in srgb, var(--c-text) 22%, transparent);
  background: color-mix(in srgb, var(--c-text) 7%, transparent);
  color: var(--c-text-strong);
}

.post-body-section {
  padding: 1.25rem 1.5rem 1.6rem;
  font-size: var(--reader-font-size, var(--fs-base));
  line-height: var(--reader-line-height, 1.7);
}

.post-body-section :deep(.postbody) {
  max-width: var(--reader-measure, 100%);
  margin-right: auto;
  margin-left: auto;
  font-size: inherit;
  line-height: inherit;
}

.post-body-section .postbody--plain {
  overflow-wrap: anywhere;
  white-space: pre-line;
}

.post-body-section :deep(mark.reader-highlight) {
  padding: 0 1px;
  border-radius: 2px;
  background: color-mix(in srgb, var(--c-warning) 26%, transparent);
  color: inherit;
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
}

.post-body-section :deep(mark.reader-highlight--active) {
  background: color-mix(in srgb, var(--c-warning) 42%, transparent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--c-warning) 35%, transparent);
}

.post-body-section :deep(mark.reader-speech-word) {
  border-radius: 2px;
  background: color-mix(in srgb, var(--c-link) 22%, transparent);
  color: inherit;
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--c-link) 18%, transparent);
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
}

.post-highlight-toolbar {
  position: fixed;
  z-index: 1200;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-pill);
  background: var(--c-surface-1);
  box-shadow: var(--shadow-pop);
  transform: translate(-50%, -100%);
}

.post-highlight-toolbar :deep(.q-btn) {
  min-height: 28px;
  padding: 0 9px;
  border-radius: var(--radius-pill);
  color: var(--c-text);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.post-highlight-toolbar :deep(.q-btn:hover) {
  background: color-mix(in srgb, var(--c-link) 12%, transparent);
  color: var(--c-link-hover);
}

.post-reply-to {
  margin-bottom: 0.7rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.post-crosspost {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
  margin-bottom: 0.7rem;
  padding: 0.25rem 0.6rem;
  border: 1px solid color-mix(in srgb, var(--c-link) 28%, transparent);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-link) 6%, transparent);
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.post-crosspost a {
  color: var(--c-link-hover);
  overflow-wrap: anywhere;
}

.post-badges {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
  margin-bottom: 0.7rem;
}

.post-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.2rem 0.55rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 4%, transparent);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.post-badge--ai {
  border-color: color-mix(in srgb, var(--c-link) 35%, transparent);
  background: color-mix(in srgb, var(--c-link) 8%, transparent);
  color: var(--c-link-hover);
  cursor: help;
}

.post-badge--human {
  border-color: color-mix(in srgb, var(--c-positive) 35%, transparent);
  background: color-mix(in srgb, var(--c-positive) 8%, transparent);
  color: var(--c-positive);
  font-weight: 700;
  cursor: help;
}

.post-badge--countdown {
  border-color: color-mix(in srgb, var(--c-warning) 30%, transparent);
  background: transparent;
  color: var(--c-warning-soft);
  font-variant-numeric: tabular-nums;
}

.post-badge--poll {
  border-color: color-mix(in srgb, var(--c-link) 35%, transparent);
  background: color-mix(in srgb, var(--c-link) 8%, transparent);
  color: var(--c-link-hover);
  font-weight: 600;
  text-decoration: none;
}

.post-badge--poll:hover {
  border-color: var(--c-link);
}

.post-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  padding: 0.8rem 1.5rem 1rem;
  border-top: 1px solid var(--border-subtle);
}

.post-tag-item {
  display: inline-flex;
  align-items: center;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-text) 6%, transparent);
}

.post-tag {
  padding: 0.12rem 0.5rem;
  border-radius: var(--radius-pill);
  color: var(--c-text-muted) !important;
  font-size: var(--fs-2xs);
  text-decoration: none;
}

.post-tag-item:hover,
.post-tag-item:focus-within {
  background: color-mix(in srgb, var(--c-link) 16%, transparent);
}

.post-tag-item:hover .post-tag,
.post-tag-item:focus-within .post-tag {
  color: var(--c-link-hover) !important;
}

.post-tag-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.15rem;
  height: 1.15rem;
  margin-right: 0.15rem;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--c-text-faint);
  cursor: pointer;
  opacity: 0.7;
}

.post-tag-toggle:hover,
.post-tag-toggle:focus-visible,
.post-tag-toggle.is-active {
  color: var(--c-warning);
  opacity: 1;
}

.post-tag-toggle:focus-visible {
  outline: 2px solid var(--c-link);
  outline-offset: 1px;
}

.post-sidebar {
  grid-area: sidebar;
  align-self: stretch;
  min-width: 0;
}

.post-sidebar__inner {
  position: sticky;
  top: 64px;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  max-height: calc(100vh - 88px);
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
}

.post-side-card {
  overflow: hidden;
  flex: none;
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.post-side-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: 10px var(--space-3);
  border-bottom: 1px solid var(--border-subtle);
}

.post-side-card__title {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.06em;
  line-height: 1.3;
  text-transform: uppercase;
}

.post-side-card__hint {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.3;
  text-decoration: none;
  white-space: nowrap;
}

.post-side-card__body {
  padding: var(--space-3);
}

.post-author-card__top {
  display: flex;
  align-items: center;
  gap: 10px;
}

.post-author-card__avatar {
  flex: none;
  border: 1px solid var(--border-subtle);
}

.post-author-card__ident {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.post-author-card__name {
  display: block;
  overflow: hidden;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
  line-height: 1.25;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.post-author-card__display {
  display: block;
  overflow: hidden;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.post-author-card__name:hover {
  color: var(--c-link-hover);
  text-decoration: underline;
}

.post-author-card__rep {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.3;
}

.post-author-card__rep strong {
  color: var(--c-text-muted);
  font-weight: 600;
}

.post-author-card__about {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin: 10px 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.post-side-card__action.q-btn {
  width: 100%;
  min-height: 38px;
  margin-top: var(--space-3);
}

.post-facts {
  margin: 0;
}

.post-fact {
  display: grid;
  grid-template-columns: 108px minmax(0, 1fr);
  align-items: baseline;
  gap: var(--space-2);
  padding: 7px 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.35;
}

.post-fact + .post-fact {
  border-top: 1px solid color-mix(in srgb, var(--c-text) 5%, transparent);
}

.post-fact dt {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.post-fact dt .q-icon {
  flex: none;
  color: var(--c-text-faint);
  font-size: 15px;
}

.post-fact dd {
  min-width: 0;
  margin: 0;
  overflow: hidden;
  color: var(--c-text-soft);
  font-variant-numeric: tabular-nums;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.post-fact dd a {
  color: var(--c-link);
  text-decoration: none;
}

.post-fact dd a:hover {
  color: var(--c-link-hover);
  text-decoration: underline;
}

.post-fact__button {
  padding: 0;
  border: 0;
  background: none;
  color: var(--c-link);
  font: inherit;
  font-variant-numeric: inherit;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 0.14em;
}

.post-fact__button:hover {
  color: var(--c-link-hover);
}

.post-notices {
  margin: var(--space-2) 0 0;
  padding: var(--space-2) 0 0;
  border-top: 1px solid var(--border-subtle);
  list-style: none;
}

.post-notice {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 3px 0;
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.35;
}

.post-notice .q-icon {
  flex: none;
  margin-top: 1px;
  color: var(--c-warning);
}

.post-side-card__actions {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.post-side-card__actions :deep(.q-btn) {
  width: 100%;
  min-height: 38px;
  border-radius: var(--radius-pill);
  border-color: color-mix(in srgb, var(--c-text) 14%, transparent);
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.post-side-card__actions :deep(.q-btn:hover) {
  border-color: color-mix(in srgb, var(--c-link) 45%, transparent);
  background: color-mix(in srgb, var(--c-link) 8%, transparent);
}

.post-side-card__actions :deep(.post-side-card__action) {
  margin-top: 0;
}

.post-meta-card {
  width: min(720px, 92vw);
  max-height: 80vh;
  overflow: auto;
}

.post-external {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 4px 8px;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.post-external__label {
  color: var(--c-text-faint);
}

.post-external__dot {
  color: var(--c-text-faint);
}

.post-external a {
  color: var(--c-link);
  text-decoration: none;
}

.post-external a:hover {
  color: var(--c-link-hover);
  text-decoration: underline;
}

.post-state-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  padding: var(--space-6) var(--space-4);
  text-align: center;
}

.post-loading {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 312px;
  align-items: start;
  gap: var(--space-4);
  width: 100%;
  min-height: 72vh;
}

.post-loading__article,
.post-loading__sidebar {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.post-loading__article {
  padding: var(--space-4);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

@media (max-width: 1023px) {
  .post-loading {
    grid-template-columns: minmax(0, 1fr);
  }

  .post-loading__sidebar {
    display: none;
  }
}

.post-state-card__title {
  margin: 0;
  font-size: var(--fs-lg);
}

.post-state-card__text {
  margin: 0;
  color: var(--c-text-muted);
  overflow-wrap: anywhere;
}

.post-state-card__details {
  margin: 0.35rem 0 0.75rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  text-align: left;
}

.post-state-card__details summary {
  cursor: pointer;
  color: var(--c-text-muted);
}

.post-state-card__details p {
  margin: 0.3rem 0 0;
  padding: 0.35rem 0.5rem;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--c-text) 5%, transparent);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--fs-2xs);
}

.post-error {
  max-width: 680px;
  margin: 2rem auto;
}

.post-dialog-card {
  width: min(720px, 94vw);
}

.post-comment-card {
  max-height: 90vh;
  overflow: auto;
}

.post-share-card {
  width: min(540px, 94vw);
}

.post-share-card__title {
  margin: 0 0 var(--space-2);
  font-size: inherit;
  font-weight: 600;
}

.post-side-card__hint {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.post-delete-card {
  width: 430px;
  max-width: 94vw;
  background: var(--c-surface-1);
}

.post-delete-card__text {
  margin: 0.5rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.55;
  overflow-wrap: anywhere;
}

@media (max-width: 1023px) {
  .post-grid {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas:
      "article"
      "comments"
      "sidebar"
      "similar";
  }

  .post-sidebar {
    align-self: auto;
  }

  .post-sidebar__inner {
    position: static;
    max-height: none;
    overflow: visible;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
  }

  .post-author-card {
    grid-column: 1 / -1;
  }

  .post-external {
    grid-column: 1 / -1;
  }
}

@media (max-width: 640px) {
  .post-sidebar__inner {
    display: flex;
    flex-direction: column;
    align-items: stretch;
  }
}

@media (max-width: 599px) {
  .post-shell {
    padding: var(--space-2) var(--space-2) var(--space-5);
  }

  .post-hero {
    padding: 1rem 0.9rem 0.8rem;
  }

  .post-toc {
    margin-left: 0.9rem;
    margin-right: 0.9rem;
  }

  .post-after {
    padding: var(--space-3);
  }

  .post-after__head {
    align-items: stretch;
  }

  .post-body-section {
    padding: 0.9rem 0.85rem 1.2rem;
  }

  .post-tags {
    padding: 0.7rem 0.85rem 0.9rem;
  }

  .post-hero__actions .q-btn {
    font-size: var(--fs-xs);
  }

  .post-hero__meta {
    gap: 0.25rem 0.65rem;
  }

  .post-hero__meta .post-hero__dot {
    display: none;
  }
}

.post-similar__body {
  padding-top: 0.4rem;
}

.post-similar__list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr));
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.post-similar__link {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.5rem 0.65rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-text) 2%, transparent);
  text-decoration: none;
}

.post-similar__link:hover {
  border-color: color-mix(in srgb, var(--c-link) 40%, transparent);
}

.post-similar__title {
  color: var(--c-text);
  font-size: var(--fs-xs);
  font-weight: 600;
  line-height: 1.35;
}

.post-similar__meta {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.post-revision-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
  padding: 0.85rem 1rem;
  border: 1px solid color-mix(in srgb, var(--c-link) 32%, var(--border-subtle));
  border-left: 3px solid var(--c-link);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--c-link) 7%, transparent);
}

.post-revision-banner__copy {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  min-width: 0;
  flex: 1 1 420px;
}

.post-revision-banner__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--c-text);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.post-revision-banner__text {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.post-revision-banner__text time {
  color: var(--c-text);
  font-weight: 600;
}

.post-revision-banner__warn {
  margin: 0;
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.post-revision-banner__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
}

@media (max-width: 640px) {
  .post-revision-banner {
    padding: 0.75rem;
  }

  .post-revision-banner__actions {
    width: 100%;
  }
}
</style>

<script>
import { openLogin } from 'src/utils/openLogin'
import dayjs from 'src/utils/dayjs'
import { defineAsyncComponent } from 'vue'
import tipButton from 'components/TipButton.vue'
import BookmarkButton from 'components/BookmarkButton.vue'
import SaveOfflineButton from 'components/offline/SaveOfflineButton.vue'
import FollowButton from 'components/FollowButton.vue'
import ReaderTools from 'components/ReaderTools.vue'
import ReaderPlaybackBar from 'components/tts/ReaderPlaybackBar.vue'
import { stripHtml, stripTags, safeJsonParse } from 'src/utils/safeHtml'
import { markdownToText } from 'src/utils/media'
import { readerStyle as buildReaderStyle } from 'src/services/readerPrefs'
import { speechReader } from 'src/services/tts/reading'
import {
  addHighlight,
  applyHighlights,
  findRenderedHighlight,
  highlightState,
  selectionOffsets,
  setHighlightScope
} from 'src/services/highlights'
import reblog from 'components/Reblog.vue'
import { deleteCommentQueueItem, formatReputation } from 'src/services/comments'
import { readCrossPostMetadata } from 'src/services/publish'
import { isPollPost } from 'src/services/polls'
import { aiDisclosureKind, postAiToolLabels } from 'src/utils/aiDisclosure'
import { fetchAccount, fetchAccountPosts, fetchPostContent } from 'src/services/chain/chainData'
import { fetchHiveSenseSimilar } from 'src/services/hive/hiveSenseSearch'
import { fetchPostRevisions, revisionHistoryErrorMessage } from 'src/services/hive/revisions'
import { setPageMeta, stripHtml as stripHtmlForMeta, buildBreadcrumbList, BASE_URL, SITE_NAME } from 'src/utils/pageMeta'
import { scrollToElement } from 'src/utils/scroll'
import { formatNumber } from 'src/i18n'
import { isValidTag } from 'src/utils/hiveTag'
import { isTagIgnored as tagIsIgnored } from 'src/services/tagFilters'
import { postPayoutValue } from 'src/services/post/posts'
import { apexCanonicalUrl } from 'src/services/blog/blogPostPolicy'
import { vaultPublicBody, vaultSummary } from 'src/services/blog/blogPosts'
import { contentLanguage as resolveContentLanguage, languageDirection } from 'src/utils/contentLanguage'
import ProfileSkin from 'components/theme/ProfileSkin.vue'
import ProfileAvatar from 'components/ProfileAvatar.vue'
import render from 'components/Render.vue'
import { CONTENT_LAYER } from 'src/services/moderation/moderationContent'
import PollCard from 'components/PollCard.vue'
import moderation from 'src/mixins/moderation'

// The renderer component is small; the very large render-helper library it
// uses is still imported lazily inside the component. Keeping the wrapper
// synchronous lets the article skeleton reserve space in the same frame as the
// post header instead of mounting after an async chunk load (a layout shift).
const comments = defineAsyncComponent(() => import('components/Comments.vue'))
const vote = defineAsyncComponent(() => import('components/Vote.vue'))
const CommentForm = defineAsyncComponent(() => import('components/CommentForm.vue'))
const shareButtons = defineAsyncComponent(() => import('components/ShareButtons.vue'))
const votesDialog = defineAsyncComponent(() => import('components/VotesDialog.vue'))
const jsonViewer = defineAsyncComponent(() => import('components/JsonViewer.vue'))

function parseRevisionVersion (value) {
  if (Array.isArray(value)) value = value[0]
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1) return value
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) ? parsed : null
}

function routeRevisionState (route) {
  const params = (route && route.params) || {}
  const rawVersion = params.version
  return {
    revisionRoute: Boolean(rawVersion) || Boolean(route && route.name === 'post-revision'),
    revisionVersion: parseRevisionVersion(rawVersion)
  }
}

export default {
  name: 'postView',
  mixins: [moderation],
  components: {
    ProfileAvatar,
    ModerationNotice: defineAsyncComponent(() => import('components/moderation/ModerationNotice.vue')),
    render,
    comments,
    vote,
    jsonViewer,
    tipButton,
    BookmarkButton,
    SaveOfflineButton,
    FollowButton,
    ReaderTools,
    ReaderPlaybackBar,
    CommentForm,
    shareButtons,
    reblog,
    votesDialog,
    ProfileSkin,
    PollCard,
    VaultLockedSection: defineAsyncComponent(() => import('components/blog/VaultLockedSection.vue')),
    VaultTieredSections: defineAsyncComponent(() => import('components/blog/VaultTieredSections.vue'))
  },
  data () {
    return {
      ...routeRevisionState(this.$route),
      post: null,
      author: this.$route.params.author,
      permlink: this.$route.params.permlink,
      showVotes: false,
      showShareDialog: false,
      showReply: false,
      deleteOpen: false,
      commentRefreshToken: 0,
      similarPosts: [],
      rebloggers: [],
      speechText: '',
      error: null,
      nowMs: Date.now(),
      countdownTimer: null,
      headings: [],
      readingProgress: 0,
      scrollFrame: 0,
      inlineComposerOpen: false,
      moreFromAuthor: [],
      highlightSelection: null,
      vaultMetadata: null,
      vaultPlan: null,
      vaultPlans: [],
      vaultPlanError: '',
      vaultSettings: null,
      publicBody: '',
      vaultRequestId: 0,
      postToken: 0,
      vaultStateData: { status: 'locked', message: '' },
      vaultStoreRef: null,
      vaultApexRequired: false,
      richBody: false,
      deferredFor: null,
      richTimer: 0,
      richIdleHandle: 0,
      revisionHistory: null,
      revisionError: '',
      revisionRequestId: 0
    }
  },
  watch: {
    '$route.path' () {
      this.init()
    },
    readerAccount (value, previous) {
      if (value === previous) return
      if (this.vaultStoreRef) {
        this.vaultStoreRef.lockAll()
        this.vaultStateData = { status: 'locked', message: '' }
      }
      // Signing in or switching accounts should reconsider that account's own
      // reader key and grant instead of keeping the previous account's state.
      if (value && this.post && this.vaultMetadata) this.prepareVault(this.post)
    }
  },
  computed: {
    isRevisionView () {
      return this.revisionRoute === true
    },
    isComment () {
      return Boolean(this.post && this.post.parent_author)
    },
    contentNoun () {
      return this.isComment ? 'comment' : 'post'
    },
    postLink () {
      return '/@' + this.author + '/' + this.permlink
    },
    revisionLink () {
      return this.postLink + '/revisions'
    },
    activeRevision () {
      if (!this.isRevisionView || !this.revisionHistory || !this.revisionVersion) return null
      const versions = this.revisionHistory.versions || []
      return versions.find(item => item.version === this.revisionVersion) || null
    },
    displayTitle () {
      if (this.isRevisionView) return (this.activeRevision && this.activeRevision.title) || ''
      return (this.post && this.post.title) || ''
    },
    postModeration () {
      if (!this.post) return { display: 'show', primary: null, reasons: [], overrides: [] }
      return this.moderationDecision({
        author: this.post.author || this.author,
        post: this.post,
        surface: 'post',
        itemKey: (this.post.author || this.author) + '/' + this.post.permlink
      })
    },
    postQuarantine () {
      return (this.postModeration.reasons || []).some(reason =>
        reason.layer === CONTENT_LAYER.SAFETY_FLOOR
      )
    },
    bodyVisible () {
      return this.postModeration.display !== 'collapse' && this.postModeration.display !== 'hide'
    },
    account () {
      return this.$hiveStore.accounts[this.author]
    },
    communityInfo () {
      const category = this.post && this.post.category
      if (!category) return null
      return this.$hiveStore.$state.communityInfo[category] || null
    },
    communityName () {
      if (!this.post) return ''
      if (this.post.community) return this.post.community
      return this.post.category && this.post.category.startsWith('hive-') ? this.post.category : ''
    },
    communityTitle () {
      if (!this.post) return ''
      return this.post.community_title || (this.communityInfo && this.communityInfo.title) || ''
    },
    loggedInUser () {
      return this.$hiveStore.user.username
    },
    isOwnPost () {
      return Boolean(this.loggedInUser) && this.loggedInUser === this.author
    },
    alreadyReblogged () {
      if (!this.loggedInUser) return false
      if (this.rebloggers.length) return this.rebloggers.includes(this.loggedInUser)
      const list = this.post && Array.isArray(this.post.reblogged_by) ? this.post.reblogged_by : []
      return list.includes(this.loggedInUser)
    },
    hasReplies () {
      return Number(this.post && this.post.children) > 0
    },
    editLink () {
      return { name: 'compose', query: { edit: '@' + this.author + '/' + this.permlink } }
    },
    /** Original post this one credits, from cross_post metadata. */
    crossPostSource () {
      if (!this.post) return null
      return readCrossPostMetadata(this.postMeta)
    },
    postPastPayout () {
      if (!this.post) return false
      return dayjs.utc() > dayjs.utc(this.post.cashout_time)
    },
    postMeta () {
      if (this.isRevisionView) return (this.activeRevision && this.activeRevision.metadata) || {}
      return this.getPostMeta(this.post)
    },
    aiToolLabels () {
      return postAiToolLabels(this.post)
    },
    hasAiDisclosure () {
      return aiDisclosureKind(this.post) === 'ai'
    },
    hasHumanDisclosure () {
      return aiDisclosureKind(this.post) === 'human'
    },
    countdownAt () {
      const time = Date.parse(this.postMeta && this.postMeta.countdown)
      return Number.isFinite(time) ? time : 0
    },
    countdownLabel () {
      if (!this.countdownAt) return ''
      const remaining = this.countdownAt - this.nowMs
      return remaining > 0 ? this.formatCountdown(remaining) : 'Countdown ended'
    },
    isPortfolio () {
      return this.postMeta && this.postMeta.portfolio === true
    },
    isCollection () {
      if (this.postMeta && this.postMeta.collection === true) return true
      const tags = this.postMeta && this.postMeta.tags
      return Array.isArray(tags) && tags.includes('c-c-c')
    },
    isPoll () {
      return isPollPost(this.postMeta)
    },
    displayAuthor () {
      const value = this.postMeta && this.postMeta.author
      return typeof value === 'string' ? value.trim().slice(0, 80) : ''
    },
    authorMeta () {
      return safeJsonParse(this.account && this.account.posting_json_metadata)
    },
    authorAbout () {
      return stripHtml((this.authorMeta.profile && this.authorMeta.profile.about) || '')
    },
    reputation () {
      return formatReputation(this.post && this.post.author_reputation)
    },
    postTags () {
      const tags = this.postMeta && this.postMeta.tags
      if (!Array.isArray(tags)) return []
      return tags.filter(tag => typeof tag === 'string' && tag.length > 0).slice(0, 8)
    },
    wordCount () {
      const body = this.isRevisionView
        ? ((this.activeRevision && this.activeRevision.body) || '')
        : (this.post && this.post.body) || ''
      if (!body) return 0
      return stripTags(body).split(/\s+/).filter(Boolean).length
    },
    readingTime () {
      return Math.max(1, Math.ceil(this.wordCount / 200))
    },
    formattedCreated () {
      if (!this.post || !this.post.created) return ''
      return dayjs.utc(this.post.created).format('D MMM YYYY')
    },
    isEdited () {
      if (!this.post || !this.post.last_update || !this.post.created) return false
      return Math.abs(dayjs.utc(this.post.last_update).diff(dayjs.utc(this.post.created), 'minutes')) > 1
    },
    voteCount () {
      return (this.post && this.post.active_votes && this.post.active_votes.length) || 0
    },
    commentCount () {
      return Number(this.post && this.post.children) || 0
    },
    reblogCount () {
      return Number(this.post && this.post.reblogs) || 0
    },
    payoutDisplay () {
      if (!this.post) return ''
      const value = postPayoutValue(this.post)
      return value > 0 ? value.toFixed(3) + ' HBD' : ''
    },
    shareUrl () {
      if (!this.author || !this.permlink) return ''
      return BASE_URL + '/@' + this.author + '/' + this.permlink
    },
    shareTitle () {
      return stripHtml((this.post && this.post.title) || '')
    },
    postKey () {
      const post = this.post
      if (post && post.author && post.permlink) return post.author + '/' + post.permlink
      return (this.author || '') + '/' + (this.permlink || '')
    },
    readerBodyStyle () {
      return buildReaderStyle()
    },
    highlightToolbarStyle () {
      const selection = this.highlightSelection
      if (!selection) return {}
      return {
        top: selection.top + 'px',
        left: selection.left + 'px'
      }
    },
    maxPayoutCapped () {
      if (!this.post || typeof this.post.max_accepted_payout !== 'string') return false
      const max = parseFloat(this.post.max_accepted_payout)
      return Number.isFinite(max) && max > 0 && max < 100
    },
    postNotices () {
      if (!this.post) return []
      const notices = []
      if (this.postPastPayout && this.loggedInUser) {
        notices.push({ icon: 'schedule', text: 'Payout window ended' })
      }
      if (this.post.max_accepted_payout === '0.000 HBD') {
        notices.push({ icon: 'money_off', text: 'Author declined payout' })
      }
      if (this.post.percent_hbd === 0) {
        notices.push({ icon: 'bolt', text: 'Rewards 100% powered up' })
      }
      if (this.maxPayoutCapped) {
        notices.push({ icon: 'money_off', text: 'Rewards capped at ' + this.post.max_accepted_payout })
      }
      return notices
    },
    blogAccountName () {
      return (this.post && this.post.author) || this.author || ''
    },
    readerAccount () {
      return this.loggedInUser || ''
    },
    isPostOwner () {
      const reader = String(this.readerAccount || '').trim().toLowerCase()
      const author = String(this.blogAccountName || '').trim().toLowerCase()
      return Boolean(reader && author && reader === author)
    },
    displayBody () {
      if (this.isRevisionView) return (this.activeRevision && this.activeRevision.body) || ''
      if (this.vaultMetadata) return this.publicBody
      return (this.post && this.post.body) || ''
    },
    plainBody () {
      return markdownToText(this.displayBody)
    },
    contentLanguage () {
      return resolveContentLanguage(this.post)
    },
    contentDirection () {
      return this.contentLanguage ? languageDirection(this.contentLanguage) : 'auto'
    },
    vaultState () {
      if (!this.vaultMetadata || !this.post) return { status: 'locked', message: '' }
      const state = this.vaultStoreRef
        ? this.vaultStoreRef.postState(this.blogAccountName, this.post.permlink)
        : this.vaultStateData
      if (state && state.status === 'unlocked' &&
        (state.plaintext || (Array.isArray(state.sections) && state.sections.length))) return state
      if (this.vaultPlanError) {
        return { status: 'error', code: 'no-plan', message: this.vaultPlanError }
      }
      return state || { status: 'locked', message: '' }
    },
    vaultSections () {
      return Array.isArray(this.vaultState.sections) ? this.vaultState.sections : []
    },
    vaultPlaintext () {
      return this.vaultState.plaintext || ''
    }
  },
  methods: {
    scheduleRichBody () {
      // Markdown, comment images and the article meta tags are long main-thread
      // tasks. Plain text is shown first, but the rich render has to follow the
      // first paint closely: a fixed multi-second wait leaves readers staring
      // at the fallback. Run at the next idle slot (or shortly after) instead.
      const enable = () => this.enableRichBody()
      if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
        this.richIdleHandle = window.requestIdleCallback(enable, { timeout: 1200 })
        return
      }
      this.richTimer = setTimeout(enable, 250)
    },
    enableRichBody () {
      if (this.richBody) return
      this.richBody = true
      this.runDeferredPostWork()
      if (this.$route.hash === '#comments') this.$nextTick(() => this.scrollToComments())
    },
    runDeferredPostWork () {
      const post = this.post
      if (!post || this.deferredFor === post) return
      this.deferredFor = post
      this.updatePageMeta(post)
      if (this.isRevisionView) return
      this.applyApexCanonical(post)
      this.loadRebloggedBy()
      this.loadSimilarPosts()
      this.loadMoreFromAuthor()
    },
    loadRebloggedBy () {
      if (!this.loggedInUser || !this.author || !this.permlink) {
        this.rebloggers = []
        return
      }
      this.$hive.api.callAsync('condenser_api.get_reblogged_by', [this.author, this.permlink])
        .then(list => { this.rebloggers = Array.isArray(list) ? list : [] })
        .catch(() => { this.rebloggers = [] })
    },
    async loadRevision (token = this.postToken, force = false) {
      if (!this.isRevisionView) return
      this.revisionError = ''
      const version = this.revisionVersion
      if (!version) {
        this.revisionError = 'That revision number is not valid. Choose a version from the revision history.'
        return
      }
      if (!this.post) return
      const requestId = ++this.revisionRequestId
      try {
        const history = await fetchPostRevisions(this.author, this.permlink, {
          expectedBody: this.post.body || '',
          expectedTitle: this.post.title || '',
          force
        })
        if (token !== this.postToken || requestId !== this.revisionRequestId) return
        this.revisionHistory = history
        if (!history.versions.length) {
          this.revisionError = history.totalOperations > 0
            ? 'The revision index returned activity for this post, but no usable comment edits. Try again in a moment.'
            : 'No revision history is indexed for this post yet. Indexing can lag right after publishing, and this does not mean the post was never edited.'
          return
        }
        if (!history.versions.some(item => item.version === version)) {
          const count = history.versions.length
          this.revisionError = `Revision ${version} is not available. This post has ${count} indexed ${count === 1 ? 'revision' : 'revisions'}.`
          return
        }
        this.updatePageMeta(this.post)
      } catch (error) {
        if (token !== this.postToken || requestId !== this.revisionRequestId) return
        this.revisionError = revisionHistoryErrorMessage(error)
      }
    },
    retryRevision () {
      this.loadRevision(this.postToken, true)
    },
    getPost (author, permlink, token = this.postToken) {
      fetchPostContent(author, permlink)
        .then(post => {
          if (token !== this.postToken) return
          this.error = null
          this.setPost(post)
        })
        .catch(error => {
          if (token !== this.postToken) return
          this.error = error
          this.setNotFoundMeta()
          console.error(error)
        })
    },
    setPost (post) {
      if (!post || !post.author || !post.permlink) {
        this.post = null
        this.setNotFoundMeta()
        return
      }
      this.post = post
      setHighlightScope(this.postKey)
      if (this.richBody) this.runDeferredPostWork()
      if (this.isRevisionView) {
        this.loadRevision(this.postToken)
      } else {
        this.prepareVault(post).catch(() => {})
        this.startCountdownTimer()
      }
      const category = post && post.category
      if (category && category.startsWith('hive-') && !this.$hiveStore.$state.communityInfo[category]) {
        this.$hiveStore.getCommunityInfo(category)
      }
      this.$nextTick(this.rerenderHighlights)
    },
    loadSimilarPosts () {
      this.similarPosts = []
      if (!this.author || !this.permlink) return
      fetchHiveSenseSimilar(this.author, this.permlink, { limit: 6 })
        .then(response => {
          if (response?.ok) {
            this.similarPosts = (response.posts || [])
              .filter(item => !(item.author === this.author && item.permlink === this.permlink))
              .slice(0, 6)
          }
        })
        .catch(() => {})
    },
    loadMoreFromAuthor () {
      this.moreFromAuthor = []
      if (!this.author || !this.permlink) return
      fetchAccountPosts({ account: this.author, sort: 'blog', limit: 8 })
        .then(rows => {
          this.moreFromAuthor = (Array.isArray(rows) ? rows : [])
            .filter(item => item && item.permlink !== this.permlink && !item.parent_author)
            .slice(0, 3)
        })
        .catch(() => {})
    },
    onHeadings (headings) {
      this.headings = Array.isArray(headings) ? headings : []
    },
    onBodyRendered () {
      this.rerenderHighlights()
    },
    jumpToHeading (id) {
      if (!id) return
      scrollToElement(id, { block: 'start' })
      this.$router.replace({ hash: '#' + id }).catch(() => {})
    },
    jumpToPoll () {
      if (!this.isPoll) return
      scrollToElement('post-poll', { block: 'start' })
      this.$router.replace({ hash: '#post-poll' }).catch(() => {})
    },
    postBodyRoot () {
      return this.$el?.querySelector?.('.post-body-section .postbody') || null
    },
    rerenderHighlights () {
      const root = this.postBodyRoot()
      if (!root) {
        speechReader.setRoot(null)
        this.speechText = ''
        return
      }
      applyHighlights(root, highlightState.items)
      // The speech document must be rebuilt after highlights change the text
      // nodes; its text is unchanged, so an active reading session keeps going.
      this.speechText = speechReader.setRoot(root)
    },
    onSelectionChange (event) {
      const target = event?.target
      if (target instanceof Element && target.closest('input, textarea, [contenteditable="true"], .comment-form, .reader-menu, .post-highlight-toolbar')) {
        return
      }
      const root = this.postBodyRoot()
      const selection = typeof window !== 'undefined' ? window.getSelection() : null
      const offsets = selectionOffsets(root, selection)
      if (!offsets) {
        this.highlightSelection = null
        return
      }
      const range = selection.getRangeAt(0)
      const rect = range.getBoundingClientRect()
      const left = Math.min(window.innerWidth - 90, Math.max(90, rect.left + rect.width / 2))
      const top = Math.min(window.innerHeight - 52, Math.max(60, rect.top - 8))
      this.highlightSelection = { ...offsets, top, left }
    },
    onDocumentPointerDown (event) {
      const target = event.target
      if (target instanceof Element && target.closest('.post-highlight-toolbar, .reader-menu')) return
      this.highlightSelection = null
    },
    saveHighlightSelection () {
      const selection = this.highlightSelection
      if (!selection) return
      const overlap = highlightState.items.some(item =>
        selection.start < item.end && selection.end > item.start
      )
      if (overlap) {
        this.$q.notify({ type: 'info', message: 'That text is already highlighted', timeout: 1800 })
        return
      }
      const record = addHighlight(this.postKey, selection)
      if (!record) {
        this.$q.notify({ type: 'negative', message: 'Could not save that highlight', timeout: 2200 })
        return
      }
      this.rerenderHighlights()
      window.getSelection()?.removeAllRanges()
      this.highlightSelection = null
      this.$q.notify({ type: 'positive', message: 'Highlight saved', caption: 'It stays in this browser.', timeout: 1800 })
    },
    async copyHighlightSelection () {
      const text = this.highlightSelection?.text
      if (!text) return
      try {
        await navigator.clipboard.writeText(text)
        this.$q.notify({ type: 'positive', message: 'Selected text copied', timeout: 1600 })
      } catch {
        this.$q.notify({ type: 'negative', message: 'Could not copy the selection', timeout: 2200 })
      }
    },
    showPostHighlight (id) {
      const root = this.postBodyRoot()
      const mark = findRenderedHighlight(root, id)
      if (!mark) return
      scrollToElement(mark, { block: 'center', focus: false })
      mark.classList.add('reader-highlight--active')
      setTimeout(() => mark.classList.remove('reader-highlight--active'), 1600)
    },
    onScroll () {
      if (this.scrollFrame) return
      this.scrollFrame = requestAnimationFrame(() => {
        this.scrollFrame = 0
        this.updateReadingProgress()
      })
    },
    updateReadingProgress () {
      const article = this.$el?.querySelector?.('.post-article-card')
      if (!article) {
        this.readingProgress = 0
        return
      }
      const rect = article.getBoundingClientRect()
      const articleTop = rect.top + window.scrollY
      const articleHeight = rect.height
      const viewport = window.innerHeight || document.documentElement.clientHeight
      const range = Math.max(articleHeight - viewport * 0.25, 1)
      const progress = ((window.scrollY - articleTop + viewport * 0.25) / range) * 100
      this.readingProgress = Math.min(100, Math.max(0, Math.round(progress)))
    },
    createdLabel (created) {
      return created ? dayjs.utc(created).format('D MMM YYYY') : 'Hive'
    },
    excerpt (body) {
      if (!body) return ''
      const text = String(body).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
      return text.length > 90 ? text.slice(0, 87).trimEnd() + '…' : text
    },
    getPostMeta (post) {
      if (!post || !post.json_metadata) return {}
      return safeJsonParse(post.json_metadata)
    },
    setNotFoundMeta () {
      setPageMeta({
        title: 'Post @' + this.author + '/' + this.permlink + ' not found — banksia.io',
        description: 'This Hive post does not exist or has been removed.',
        noindex: true
      })
    },
    /**
     * Defer the apex canonical to the author's claimed blog when that blog
     * publishes this post. The origin metadata service makes the same decision
     * for crawlers; this keeps a client-side navigation from overwriting the
     * server's canonical with the self-referential apex URL.
     */
    async applyApexCanonical (post) {
      if (!post || !post.author || this.isRevisionView) return
      const token = this.postToken
      let account
      try {
        account = await fetchAccount(post.author)
      } catch {
        return
      }
      if (token !== this.postToken || this.post !== post) return
      const canonical = apexCanonicalUrl(post, account)
      if (canonical) this.updatePageMeta(post, canonical)
    },
    updatePageMeta (post, canonical = '') {
      const author = (post && post.author) || this.author
      const permlink = (post && post.permlink) || this.permlink
      const revisionView = Boolean(this.isRevisionView)
      const revision = revisionView ? this.activeRevision : null
      const revisionVersion = this.revisionVersion
      const metadata = revisionView
        ? ((revision && revision.metadata) || {})
        : this.getPostMeta(post)
      const title = revisionView
        ? stripHtmlForMeta((revision && revision.title) || '', 120)
        : (post && post.title ? stripHtmlForMeta(post.title, 120) : '')
      const contentNoun = post && post.parent_author ? 'comment' : 'post'
      const basePageTitle = title || ('Hive ' + contentNoun + ' by @' + author)
      const pageTitle = revisionView
        ? `Revision ${revisionVersion || 'unavailable'} · ${basePageTitle}`
        : basePageTitle
      const vault = revisionView ? null : vaultSummary(metadata)
      const publicBody = revisionView
        ? ((revision && revision.body) || '')
        : (vault && post && post.body
            ? vaultPublicBody(post.body, vault.mode)
            : (post && post.body) || '')
      const body = publicBody ? stripHtmlForMeta(publicBody.slice(0, 4000), 160) : ''
      const metaDescription = typeof metadata.description === 'string'
        ? stripHtmlForMeta(metadata.description, 160)
        : ''
      const description = metaDescription || body || ('Read @' + author + "'s " + contentNoun + ' on the Hive blockchain — blocks, accounts, posts and tools at banksia.io.')
      const image = Array.isArray(metadata.image) ? metadata.image[0] : metadata.image
      const pageUrl = revisionView
        ? (BASE_URL + '/@' + author + '/' + permlink + (revisionVersion ? '/v/' + revisionVersion : '/revisions'))
        : (canonical || (BASE_URL + '/@' + author + '/' + permlink))
      // Posts keep their author's language; never fall back to the interface
      // language. Unknown stays unknown so the head does not claim English.
      const language = post ? resolveContentLanguage(post) : ''
      const section = Array.isArray(metadata.tags)
        ? metadata.tags.find(tag => typeof tag === 'string' && tag.trim() && !/^hive-\d+$/i.test(tag))
        : ''
      const breadcrumbs = buildBreadcrumbList([
        { name: 'Home', url: BASE_URL + '/' },
        { name: '@' + author, url: BASE_URL + '/@' + author },
        { name: (title || permlink).slice(0, 90), url: pageUrl }
      ])
      const articleJsonLd = post && !revisionView
        ? {
            '@context': 'https://schema.org',
            '@type': 'Article',
            headline: title || pageTitle,
            description,
            inLanguage: language || undefined,
            ...(typeof image === 'string' && image ? { image: [image] } : {}),
            datePublished: post.created || undefined,
            dateModified: post.last_update || post.created || undefined,
            author: { '@type': 'Person', name: '@' + author, url: BASE_URL + '/@' + author },
            publisher: { '@type': 'Organization', name: SITE_NAME, url: BASE_URL },
            mainEntityOfPage: { '@type': 'WebPage', '@id': pageUrl },
            url: pageUrl,
            ...(vault
              ? {
                  isAccessibleForFree: false,
                  hasPart: {
                    '@type': 'WebPageElement',
                    isAccessibleForFree: false,
                    cssSelector: '.banksia-locked'
                  }
                }
              : {})
          }
        : null
      setPageMeta({
        title: pageTitle,
        description,
        image: typeof image === 'string' ? image : undefined,
        imageAlt: title || pageTitle,
        url: pageUrl,
        type: 'article',
        language: language || null,
        publishedTime: post && post.created ? post.created : undefined,
        modifiedTime: revisionView
          ? ((revision && revision.timestamp) || undefined)
          : (post ? (post.last_update || post.created || undefined) : undefined),
        authorUrl: BASE_URL + '/@' + author,
        section: section || undefined,
        jsonLd: articleJsonLd ? [articleJsonLd, breadcrumbs] : breadcrumbs,
        ...(revisionView ? { noindex: true } : {})
      })
    },
    resetVault () {
      this.vaultRequestId += 1
      this.vaultMetadata = null
      this.vaultPlan = null
      this.vaultPlans = []
      this.vaultPlanError = ''
      this.vaultSettings = null
      this.publicBody = ''
      this.vaultStateData = { status: 'locked', message: '' }
      this.vaultApexRequired = false
    },
    async prepareVault (post) {
      if (!vaultSummary(post && post.json_metadata)) return
      const requestId = ++this.vaultRequestId
      const [
        { parseVaultMetadata, splitVaultBody },
        { readVaultSettings, vaultPlanList },
        { deriveVaultPlan },
        { requiresApex, mayAutoUnlock },
        { useVaultStore }
      ] = await Promise.all([
        import('src/services/vault/vaultPayload'),
        import('src/services/vault/vaultSettings'),
        import('src/services/vault/vaultProduct'),
        import('src/services/vault/vaultUnlock'),
        import('src/stores/vault')
      ])
      if (requestId !== this.vaultRequestId) return
      const metadata = parseVaultMetadata(post && post.json_metadata)
      if (!metadata) return

      this.vaultMetadata = metadata
      this.vaultPlanError = ''
      this.publicBody = splitVaultBody(post.body, metadata.mode).publicBody
      this.vaultApexRequired = requiresApex()
      if (this.readerAccount && !this.isPostOwner && !this.vaultApexRequired) {
        this.vaultStateData = { status: 'checking', message: '' }
      }

      let account
      try {
        account = await fetchAccount(post.author)
      } catch {
        account = null
      }
      if (requestId !== this.vaultRequestId) return
      const settings = readVaultSettings(account).settings
      this.vaultSettings = settings
      this.vaultPlans = vaultPlanList(settings)
      const ref = metadata.product || settings.product
      if (!ref || typeof ref !== 'string' || !ref.includes('/')) {
        this.vaultPlanError = 'The membership plan could not be loaded.'
      } else {
        const [productAuthor, productPermlink] = ref.split('/')
        try {
          const productPost = await fetchPostContent(productAuthor, productPermlink)
          if (requestId !== this.vaultRequestId) return
          const plan = deriveVaultPlan(productPost, {
            fallback: { executions: settings.executions }
          })
          if (!plan) throw new Error('The membership product is not available.')
          this.vaultPlan = plan
        } catch {
          if (requestId === this.vaultRequestId) {
            this.vaultPlanError = 'The membership plan could not be loaded.'
          }
        }
      }

      if (requestId !== this.vaultRequestId) return
      if (!this.post || this.post.permlink !== post.permlink) return
      if (this.vaultApexRequired) return

      const store = useVaultStore()
      this.vaultStoreRef = store
      if (this.isPostOwner) {
        const { getCreatorVault } = await import('src/services/vault/vaultSession')
        const vault = getCreatorVault(this.readerAccount)
        if (!vault) {
          this.vaultStateData = {
            status: 'owner-locked',
            message: 'Unlock your vault in the dashboard to preview the members-only section of your own post.'
          }
          return
        }
        await store.unlockAsOwner({
          blog: this.blogAccountName,
          permlink: post.permlink,
          metadata,
          vault
        }).catch(() => {})
        if (requestId !== this.vaultRequestId) return
        this.vaultStateData = store.postState(post.author, post.permlink)
        return
      }
      let existing
      try {
        existing = await store.readerKey(post.author, this.readerAccount)
      } catch {
        existing = null
      }
      if (!existing) {
        this.vaultStateData = { status: 'locked', message: '' }
        return
      }
      if (!mayAutoUnlock({ readerAccount: this.readerAccount, keyAccount: existing.account })) {
        this.vaultStateData = { status: 'locked', message: '' }
        return
      }

      this.vaultStateData = store.postState(post.author, post.permlink)
      await store.unlockPost({
        blog: post.author,
        author: post.author,
        permlink: post.permlink,
        metadata,
        settings,
        readerAccount: this.readerAccount
      }).catch(() => {})
      this.vaultStateData = store.postState(post.author, post.permlink)
    },
    vaultUnlockArguments () {
      if (!this.post || !this.vaultMetadata) return null
      return {
        blog: this.blogAccountName,
        author: this.post.author,
        permlink: this.post.permlink,
        metadata: this.vaultMetadata,
        settings: this.vaultSettings || {},
        readerAccount: this.readerAccount
      }
    },
    onVaultSubscribe () {
      if (!this.vaultPlan) return
      const product = this.vaultPlan.product ||
        (this.vaultPlan.author && this.vaultPlan.permlink
          ? this.vaultPlan.author + '/' + this.vaultPlan.permlink
          : '')
      if (!product) return
      this.$router.push({
        path: '/subscribe',
        query: { blog: this.blogAccountName, product, redirect: this.$route.fullPath }
      })
    },
    async onVaultUseDevice () {
      if (!this.vaultPlan || !this.readerAccount || this.vaultApexRequired) return
      const args = this.vaultUnlockArguments()
      if (!args) return
      try {
        const [{ useVaultStore }, { requestReaderDevice }] = await Promise.all([
          import('src/stores/vault'),
          import('src/services/vault/vaultDevices')
        ])
        const store = useVaultStore()
        this.vaultStoreRef = store
        const reader = await store.ensureReaderKey(this.blogAccountName, { account: this.readerAccount })
        if (!reader || !reader.publicKeyB64) throw new Error('A reader key could not be created on this device.')
        const result = await requestReaderDevice({
          account: this.readerAccount,
          blog: this.blogAccountName,
          readerKey: reader.publicKeyB64,
          fetchAccount
        })
        if (!result.ok) throw new Error(result.error)
        if (result.changed && result.operation) {
          this.$hiveStore.addToQueue([this.readerAccount, 'posting', result.operation])
          this.$q.notify({
            type: 'info',
            message: 'Device request queued. Approve it in your signing queue; @' + this.blogAccountName + ' will then grant access.'
          })
        } else {
          this.$q.notify({ type: 'info', message: 'This device is already registered. Checking for the grant…' })
        }
        await store.unlockPost({ ...args, force: true, poll: true, device: true })
        this.vaultStateData = store.postState(this.blogAccountName, this.post.permlink)
      } catch (error) {
        this.$q.notify({
          type: 'negative',
          message: error && error.message ? error.message : 'This device could not be added.'
        })
      }
    },
    async onVaultRestore () {
      if (!this.readerAccount) {
        this.$q.notify({ type: 'info', message: 'Sign in with the Hive account you subscribed with to restore access.' })
        openLogin()
        return
      }
      const args = this.vaultUnlockArguments()
      if (!args) return
      const { useVaultStore } = await import('src/stores/vault')
      const store = useVaultStore()
      this.vaultStoreRef = store
      await store.restoreAccess(args).catch(() => {})
      this.vaultStateData = store.postState(this.blogAccountName, this.post.permlink)
    },
    async onVaultRetry () {
      const args = this.vaultUnlockArguments()
      if (!args) return
      const { useVaultStore } = await import('src/stores/vault')
      const store = useVaultStore()
      this.vaultStoreRef = store
      await store.unlockPost({ ...args, force: true }).catch(() => {})
      this.vaultStateData = store.postState(this.blogAccountName, this.post.permlink)
    },
    async onVaultUnlockReader () {
      if (!this.readerAccount) {
        this.$q.notify({ type: 'info', message: 'Sign in with the Hive account you subscribed with to unlock this device key.' })
        openLogin()
        return
      }
      const args = this.vaultUnlockArguments()
      if (!args) return
      const previous = this.vaultStateData
      this.vaultStateData = { ...(previous || {}), status: 'reader-unlocking', message: 'Waiting for your passkey…' }
      let store
      try {
        const module = await import('src/stores/vault')
        store = module.useVaultStore()
        this.vaultStoreRef = store
        await store.unlockReaderKeyPasskey(this.blogAccountName, { account: this.readerAccount })
        await store.unlockPost({ ...args, force: true }).catch(() => {})
        this.vaultStateData = store.postState(this.blogAccountName, this.post.permlink)
      } catch (error) {
        const message = error && error.message ? error.message : 'Could not unlock this device key with a passkey.'
        this.vaultStateData = { ...(previous || {}), status: 'reader-locked', message }
        this.$q.notify({ type: 'negative', message })
        if (store) this.vaultStoreRef = store
      }
    },
    linkHiveBlogPost (author, permlink) {
      return 'https://hive.blog/@' + author + '/' + permlink
    },
    linkPeakdPost (author, permlink) {
      return 'https://peakd.com/@' + author + '/' + permlink + '?ref=ausbitbank'
    },
    linkEcencyPost (author, permlink) {
      return 'https://ecency.com/@' + author + '/' + permlink
    },
    linkAccount (username) {
      return '/@' + username
    },
    linkPost (author, permlink) {
      return '/@' + author + '/' + permlink
    },
    linkCommunity (community) {
      return '/c/' + community + '/trending'
    },
    linkTag (tag) {
      return isValidTag(tag) ? '/trending/' + tag : null
    },
    linkDetect (link) {
      return link.startsWith('hive-') ? this.linkCommunity(link) : this.linkTag(link)
    },
    isTagIgnored (tag) {
      return tagIsIgnored(tag, this.moderationIgnoredTags)
    },
    toggleTag (tag) {
      this.moderationToggleIgnoredTag(tag)
    },
    timeDelta (timestamp) {
      const now = dayjs.utc()
      const stamp = dayjs.utc(timestamp)
      const diff = stamp.diff(now, 'minutes')
      return dayjs.duration(diff, 'minutes').humanize(true)
    },
    formatRevisionDate (timestamp) {
      return timestamp ? dayjs.utc(timestamp).format('D MMM YYYY, HH:mm') + ' UTC' : ''
    },
    formatDate (timestamp) {
      return dayjs.utc(timestamp).format('D MMM YYYY')
    },
    formatCountdown (remainingMs) {
      const total = Math.max(0, Math.floor(remainingMs / 1000))
      const days = Math.floor(total / 86400)
      const hours = Math.floor((total % 86400) / 3600)
      const minutes = Math.floor((total % 3600) / 60)
      const seconds = total % 60
      if (days > 0) return days + 'd ' + hours + 'h ' + minutes + 'm'
      if (hours > 0) return hours + 'h ' + minutes + 'm ' + seconds + 's'
      return minutes + 'm ' + seconds + 's'
    },
    startCountdownTimer () {
      this.stopCountdownTimer()
      if (!this.countdownAt) return
      this.nowMs = Date.now()
      this.countdownTimer = setInterval(() => {
        this.nowMs = Date.now()
        if (this.countdownAt <= this.nowMs) this.stopCountdownTimer()
      }, 1000)
    },
    stopCountdownTimer () {
      if (this.countdownTimer) clearInterval(this.countdownTimer)
      this.countdownTimer = null
    },
    tidyNumber (value) {
      const number = Number(value)
      if (!Number.isFinite(number)) return '0'
      return formatNumber(number)
    },
    stripHtml,
    scrollToComments () {
      // The discussion is lazy by design, so clicking the count has to do the
      // thing the label promises: start the read and then bring it into view.
      // The hash keeps the location shareable and makes the intent explicit.
      if (!this.richBody) {
        this.richBody = true
        this.runDeferredPostWork()
      }
      this.$refs.comments?.start?.()
      if (this.$route.hash !== '#comments') {
        this.$router.replace({ hash: '#comments' }).catch(() => {})
      }
      this.$nextTick(() => {
        scrollToElement('comments', { block: 'start' })
      })
    },
    refreshPost () {
      this.getPost(this.author, this.permlink)
    },
    onCommentPosted () {
      this.showReply = false
      this.inlineComposerOpen = false
      this.commentRefreshToken += 1
      if (this.post) this.post.children = (Number(this.post.children) || 0) + 1
    },
    confirmDelete () {
      this.deleteOpen = false
      try {
        this.$hiveStore.addToQueue(deleteCommentQueueItem({
          username: this.loggedInUser,
          author: this.author,
          permlink: this.permlink
        }))
        this.$q.notify({
          type: 'positive',
          message: 'Delete queued for broadcast',
          caption: 'The post is removed after the transaction is confirmed.'
        })
      } catch (error) {
        console.error('Failed to queue delete', error)
        this.$q.notify({ type: 'negative', message: 'Could not queue the delete' })
      }
    },
    init () {
      if (this.post && this.vaultStoreRef) {
        this.vaultStoreRef.lockPost(this.blogAccountName, this.post.permlink)
      }
      this.resetVault()
      this.stopCountdownTimer()
      const revisionState = routeRevisionState(this.$route)
      this.revisionRoute = revisionState.revisionRoute
      this.revisionVersion = revisionState.revisionVersion
      this.revisionHistory = null
      this.revisionError = ''
      this.revisionRequestId += 1
      this.post = null
      this.error = null
      this.deferredFor = null
      this.rebloggers = []
      this.headings = []
      this.readingProgress = 0
      this.inlineComposerOpen = false
      this.moreFromAuthor = []
      this.highlightSelection = null
      if (this.scrollFrame) {
        cancelAnimationFrame(this.scrollFrame)
        this.scrollFrame = 0
      }
      this.author = this.$route.params.author
      this.permlink = this.$route.params.permlink
      setHighlightScope(this.author + '/' + this.permlink)
      const token = ++this.postToken
      this.updatePageMeta(null)
      if (this.author) this.$hiveStore.getAccount(this.author)
      this.getPost(this.author, this.permlink, token)
    },
    findDeletedPost (data) {
      const author = data.split(' ')[1].split('/')[0]
      this.$router.push({ path: '/@' + author + '?filter=comment,delete_comment' })
    }
  },
  mounted () {
    this.init()
    this.scheduleRichBody()
    window.addEventListener('scroll', this.onScroll, { passive: true })
    this.$el.addEventListener('mouseup', this.onSelectionChange)
    this.$el.addEventListener('touchend', this.onSelectionChange)
    this.$el.addEventListener('keyup', this.onSelectionChange)
    document.addEventListener('mousedown', this.onDocumentPointerDown)
    this.$nextTick(this.onScroll)
  },
  beforeUnmount () {
    if (this.post && this.vaultStoreRef) {
      this.vaultStoreRef.lockPost(this.blogAccountName, this.post.permlink)
    }
    this.stopCountdownTimer()
    window.removeEventListener('scroll', this.onScroll)
    this.$el?.removeEventListener('mouseup', this.onSelectionChange)
    this.$el?.removeEventListener('touchend', this.onSelectionChange)
    this.$el?.removeEventListener('keyup', this.onSelectionChange)
    document.removeEventListener('mousedown', this.onDocumentPointerDown)
    if (this.scrollFrame) cancelAnimationFrame(this.scrollFrame)
    if (this.richTimer) clearTimeout(this.richTimer)
    if (this.richIdleHandle && window.cancelIdleCallback) window.cancelIdleCallback(this.richIdleHandle)
    speechReader.reset()
  }
}
</script>
