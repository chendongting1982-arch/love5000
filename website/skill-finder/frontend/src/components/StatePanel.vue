<script setup lang="ts">
import { AlertTriangle, Inbox, RotateCw } from 'lucide-vue-next'

defineProps<{
  variant: 'skeleton' | 'empty' | 'error'
  title: string
  message?: string
  actionLabel?: string
}>()

const emit = defineEmits<{
  action: []
}>()
</script>

<template>
  <section
    v-if="variant === 'skeleton'"
    class="state-panel"
    data-testid="skeleton"
    aria-busy="true"
    aria-label="正在加载"
  >
    <div v-for="n in 5" :key="n" class="skeleton-row">
      <div class="skeleton-rank"></div>
      <div class="skeleton-main">
        <div class="skeleton-line is-title"></div>
        <div class="skeleton-line is-short"></div>
      </div>
      <div class="skeleton-metrics">
        <div class="skeleton-line is-metric"></div>
        <div class="skeleton-line is-metric"></div>
      </div>
    </div>
  </section>

  <section
    v-else
    class="state-panel state-centered"
    :class="`is-${variant}`"
    :data-testid="`${variant}-state`"
  >
    <span class="state-icon-wrap" aria-hidden="true">
      <Inbox v-if="variant === 'empty'" :size="22" />
      <AlertTriangle v-else :size="22" />
    </span>
    <div class="state-copy">
      <h2 class="state-title">{{ title }}</h2>
      <p v-if="message" class="state-message">{{ message }}</p>
    </div>
    <button
      v-if="variant === 'empty' || variant === 'error'"
      type="button"
      class="state-action"
      :data-testid="variant === 'empty' ? 'reset-filters' : 'retry'"
      @click="emit('action')"
    >
      <RotateCw :size="14" aria-hidden="true" />
      {{ actionLabel ?? (variant === 'empty' ? '清空筛选条件' : '重试') }}
    </button>
  </section>
</template>

<style scoped>
.state-panel {
  display: flex;
  flex-direction: column;
}

.skeleton-row {
  display: grid;
  grid-template-columns: 52px minmax(0, 1fr) 220px;
  align-items: center;
  column-gap: 18px;
  padding: 22px 4px;
  border-bottom: 1px solid var(--color-border);
}

.skeleton-rank {
  width: 24px;
  height: 16px;
  border-radius: 4px;
  background: var(--color-skeleton);
  animation: pulse 1.4s ease-in-out infinite;
}

.skeleton-main {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.skeleton-line {
  height: 12px;
  border-radius: 4px;
  background: var(--color-skeleton);
  animation: pulse 1.4s ease-in-out infinite;
}

.skeleton-line.is-title {
  width: min(260px, 62%);
  height: 15px;
}

.skeleton-line.is-short {
  width: min(380px, 86%);
}

.skeleton-metrics {
  display: flex;
  justify-content: flex-end;
  gap: 16px;
}

.skeleton-line.is-metric {
  width: 48px;
}

.state-centered {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 18px;
  min-height: 200px;
  padding: 36px 28px;
  border: 1px solid var(--color-border);
  border-left: 3px solid var(--color-accent);
  border-radius: 12px;
  background: linear-gradient(180deg, var(--surface-glass), transparent 70%), var(--color-canvas);
  color: var(--color-text-secondary);
}

.state-centered.is-error {
  border-left-color: var(--color-danger);
}

.state-icon-wrap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 46px;
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background: var(--surface-glass);
  color: var(--color-accent);
}

.state-centered.is-error .state-icon-wrap {
  color: var(--color-danger);
}

.state-copy {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.state-title {
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 800;
  color: var(--color-text-primary);
}

.state-message {
  max-width: 460px;
  font-size: 13px;
  line-height: 1.65;
}

.state-action {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 42px;
  padding: 0 18px;
  border: 0;
  border-radius: 9px;
  background: var(--color-accent-emphasis);
  color: var(--color-accent-ink);
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
  transition: opacity 160ms ease;
}

.state-action:hover {
  opacity: 0.88;
}

@keyframes pulse {
  0%,
  100% {
    opacity: 1;
  }

  50% {
    opacity: 0.45;
  }
}

@media (max-width: 640px) {
  .skeleton-row {
    grid-template-columns: 34px minmax(0, 1fr);
    row-gap: 10px;
    column-gap: 10px;
    padding: 18px 0;
  }

  .skeleton-metrics {
    grid-column: 2;
    justify-content: flex-start;
  }

  .state-centered {
    grid-template-columns: minmax(0, 1fr);
    justify-items: start;
    gap: 14px;
    min-height: 0;
    padding: 26px 20px;
  }

  .state-action {
    justify-self: start;
  }
}

@media (prefers-reduced-motion: reduce) {
  .skeleton-rank,
  .skeleton-line {
    animation: none;
  }
}
</style>
