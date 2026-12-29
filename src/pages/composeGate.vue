<template>
  <component :is="page" v-if="page" ref="page" />
  <q-page v-else class="compose-page">
    <header class="compose-header">
      <div class="compose-header__intro">
        <div class="home-eyebrow">{{ isEditing ? 'Editing a published post' : 'New post' }}</div>
        <h1 class="page-title">{{ isEditing ? 'Edit post' : 'Write a post' }}</h1>
        <p class="page-intro">
          {{ isEditing
            ? 'Update the post, then queue the edit for your posting key.'
            : 'Start with the words. Publish when you are ready.' }}
        </p>
      </div>
    </header>
    <route-loading-preview
      label="Loading editor…"
      error-label="We couldn't load the editor. Check your connection and try again."
      @retry="load"
    >
      <div class="compose-gate__skeleton" aria-hidden="true">
        <q-skeleton type="rect" height="560px" />
        <q-skeleton type="rect" height="320px" />
      </div>
    </route-loading-preview>
  </q-page>
</template>

<script>
import RouteLoadingPreview from 'components/ui/RouteLoadingPreview.vue'
import { routeGateMixin } from 'src/utils/routeGate'

// The composer module is a long main-thread task. Keep the accurate header up
// until the module has loaded, and forward the unsaved-draft guard. Vue Router
// only calls beforeRouteLeave on the route component, which is this gate.
export default {
  name: 'ComposeGate',
  components: { RouteLoadingPreview },
  mixins: [routeGateMixin(() => import('./compose.vue'))],
  computed: {
    isEditing () {
      return Boolean(this.$route.query.edit || this.$route.query.editing)
    }
  },
  beforeRouteLeave (to, from, next) {
    const child = this.$refs.page
    const guard = child && child.$options.beforeRouteLeave
    if (typeof guard === 'function') guard.call(child, to, from, next)
    else next()
  }
}
</script>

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

.compose-gate__skeleton {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 350px;
  gap: var(--space-4);
  align-items: start;
  min-height: 72vh;
}

@media (max-width: 1023px) {
  .compose-gate__skeleton {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 599px) {
  .compose-page {
    padding: var(--space-3) var(--space-2) var(--space-5);
  }
}
</style>
