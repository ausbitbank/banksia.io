<template>
  <header class="panel-head">
    <div class="panel-copy">
      <div class="panel-eyebrow">
        <q-icon v-if="icon" :name="icon" size="15px" aria-hidden="true" />
        <span>{{ eyebrow }}</span>
        <span v-if="scope" class="panel-scope">{{ scope }}</span>
      </div>
      <h1 class="panel-title">{{ title }}</h1>
      <p class="panel-lede"><slot>{{ lede }}</slot></p>
    </div>
    <div v-if="$slots.actions" class="panel-actions">
      <slot name="actions" />
    </div>
  </header>
</template>

<style scoped>
.panel-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-4);
}

.panel-copy {
  min-width: 0;
  flex: 1 1 420px;
}

.panel-eyebrow {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.panel-scope {
  padding: 0.05rem 0.4rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-pill);
  color: var(--c-text-muted);
  font-size: 0.65rem;
  letter-spacing: 0.04em;
}

.panel-title {
  margin: 0.3rem 0;
  font-size: clamp(1.7rem, 3.2vw, 2.2rem);
  font-weight: 650;
  letter-spacing: -0.025em;
}

.panel-lede {
  max-width: 72ch;
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.6;
}

.panel-lede :deep(code) {
  padding: 0.05rem 0.3rem;
  border-radius: 4px;
  background: var(--c-surface-2);
  color: var(--c-text);
}

.panel-actions {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}
</style>

<script>
export default {
  name: 'CustomisePanelHeader',
  props: {
    icon: { type: String, default: '' },
    eyebrow: { type: String, default: '' },
    scope: { type: String, default: '' },
    title: { type: String, required: true },
    lede: { type: String, default: '' }
  }
}
</script>
