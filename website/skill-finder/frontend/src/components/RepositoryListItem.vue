<script setup lang="ts">
import { ExternalLink } from 'lucide-vue-next'
import { computed } from 'vue'

import SparklineChart from '@/components/SparklineChart.vue'
import type { RepositoryListItem as Repo } from '@/types/api'

const props = defineProps<{
  repo: Repo
  rank?: number
}>()

const CATEGORY_COLORS: Record<string, string> = {
  AGENT: 'var(--color-accent)',
  SKILL: 'var(--color-success)',
  MCP: 'var(--color-danger)',
  PLUGIN: 'var(--color-plugin)',
}

const LANGUAGE_COLORS: Record<string, string> = {
  Python: 'var(--lang-python)',
  TypeScript: 'var(--lang-typescript)',
  JavaScript: 'var(--lang-javascript)',
  Go: 'var(--lang-go)',
  Rust: 'var(--lang-rust)',
}

const rankLabel = computed(() =>
  props.rank == null ? '' : String(props.rank).padStart(2, '0'),
)

function languageColor(language: string | null): string {
  if (!language) return 'var(--lang-default)'
  return LANGUAGE_COLORS[language] ?? 'var(--lang-default)'
}

function formatStars(value: number): string {
  return value.toLocaleString('en-US')
}

function formatGrowth(value: number | null): string {
  return value == null ? '--' : formatSigned(value)
}

function formatSigned(value: number): string {
  return value > 0 ? `+${value.toLocaleString('en-US')}` : value.toLocaleString('en-US')
}

function growthClass(value: number | null): string {
  if (value == null) return 'is-flat'
  return value > 0 ? 'is-up' : value < 0 ? 'is-down' : 'is-flat'
}

function categoryColor(category: string): string {
  return CATEGORY_COLORS[category] ?? 'var(--color-text-secondary)'
}
</script>

<template>
  <article class="repo-card" data-testid="repo-item">
    <div class="repo-rank" :class="{ 'is-top': (rank ?? 99) <= 3 }">
      {{ rankLabel }}
    </div>

    <div class="repo-main">
      <div class="repo-title-row">
        <RouterLink
          :to="`/repositories/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}`"
          class="repo-name"
          :data-testid="`repo-link-${repo.name}`"
        >
          {{ repo.owner }}/{{ repo.name }}
        </RouterLink>
        <span
          v-for="cat in repo.categories"
          :key="cat"
          class="repo-category"
          :style="{ color: categoryColor(cat) }"
        >
          {{ cat }}
        </span>
      </div>

      <p class="repo-description">{{ repo.description || '暂无项目简介' }}</p>

      <div class="repo-meta">
        <span
          v-for="topic in repo.topics.slice(0, 4)"
          :key="topic"
          class="repo-topic"
          data-testid="topic"
        >
          #{{ topic }}
        </span>
        <span class="repo-language" data-testid="language">
          <span class="language-dot" :style="{ backgroundColor: languageColor(repo.language) }"></span>
          {{ repo.language ?? '未知语言' }}
        </span>
        <span class="repo-stars">{{ formatStars(repo.stars_count) }} stars</span>
      </div>
    </div>

    <div class="repo-growth">
      <div class="growth-metrics">
        <div class="growth-metric">
          <span class="growth-label">今日</span>
          <span class="growth-value" :class="growthClass(repo.daily_stars)">{{ formatGrowth(repo.daily_stars) }}</span>
        </div>
        <div class="growth-metric">
          <span class="growth-label">7 日</span>
          <span class="growth-value" :class="growthClass(repo.weekly_stars)">{{ formatGrowth(repo.weekly_stars) }}</span>
        </div>
        <div class="growth-metric">
          <span class="growth-label">30 日</span>
          <span class="growth-value" :class="growthClass(repo.monthly_stars)">{{ formatGrowth(repo.monthly_stars) }}</span>
        </div>
      </div>
      <SparklineChart :points="repo.trend" />
      <a
        :href="repo.html_url"
        class="repo-external"
        target="_blank"
        rel="noopener noreferrer"
        :aria-label="`在 GitHub 上打开 ${repo.owner}/${repo.name}`"
        data-testid="external-link"
      >
        <ExternalLink :size="15" aria-hidden="true" />
      </a>
    </div>
  </article>
</template>

<style scoped>
.repo-card {
  position: relative;
  display: grid;
  grid-template-columns: 52px minmax(0, 1fr) auto;
  align-items: start;
  column-gap: 18px;
  padding: 20px 6px 20px 2px;
  border-bottom: 1px solid var(--color-border);
  transition: background-color 160ms ease;
}

.repo-card::before {
  content: '';
  position: absolute;
  left: -1px;
  top: 14px;
  bottom: 14px;
  width: 2px;
  border-radius: 1px;
  background: transparent;
  transition: background-color 160ms ease;
}

.repo-card:hover {
  background: var(--surface-glass);
}

.repo-card:hover::before {
  background: var(--color-accent);
}

.repo-rank {
  padding-top: 2px;
  font-family: var(--font-mono);
  font-size: 18px;
  font-weight: 700;
  line-height: 1.3;
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
}

.repo-rank.is-top {
  color: var(--color-accent);
}

.repo-main {
  min-width: 0;
}

.repo-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 10px;
  min-width: 0;
}

.repo-name {
  min-width: 0;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.35;
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
  transition: color 160ms ease;
}

.repo-name:hover {
  color: var(--color-accent);
}

.repo-category {
  flex: 0 0 auto;
  padding: 1px 0 1px 8px;
  border-left: 2px solid currentColor;
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 700;
  line-height: 1.4;
  letter-spacing: 0.04em;
}

.repo-description {
  display: -webkit-box;
  margin-top: 5px;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  color: var(--color-text-secondary);
  font-size: 13px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.repo-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 12px;
  margin-top: 9px;
}

.repo-topic {
  color: var(--color-text-muted);
  font-size: 11px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.repo-topic:hover {
  color: var(--color-text-secondary);
}

.repo-language {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--color-text-secondary);
  font-size: 11px;
}

.language-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.repo-stars {
  color: var(--color-text-muted);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.repo-growth {
  display: flex;
  align-items: center;
  gap: 16px;
  padding-top: 2px;
}

.growth-metrics {
  display: flex;
  align-items: center;
  gap: 16px;
}

.growth-metric {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 50px;
}

.growth-label {
  color: var(--color-text-muted);
  font-size: 10px;
  line-height: 1.4;
}

.growth-value {
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 700;
  line-height: 1.3;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.growth-value.is-up {
  color: var(--color-accent);
}

.growth-value.is-down {
  color: var(--color-danger);
}

.growth-value.is-flat {
  color: var(--color-text-muted);
}

.repo-growth :deep(.sparkline) {
  flex: 0 0 auto;
}

.repo-external {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  color: var(--color-text-secondary);
  transition: border-color 160ms ease, color 160ms ease;
}

.repo-external:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

@media (max-width: 1040px) {
  .repo-card {
    grid-template-columns: 44px minmax(0, 1fr);
    row-gap: 12px;
  }

  .repo-growth {
    grid-column: 2;
    flex-wrap: wrap;
    gap: 12px 16px;
  }

  .repo-external {
    margin-left: auto;
  }
}

@media (max-width: 640px) {
  .repo-card {
    grid-template-columns: 34px minmax(0, 1fr);
    column-gap: 10px;
    padding: 16px 2px 16px 0;
  }

  .repo-rank {
    font-size: 15px;
  }

  .repo-name {
    font-size: 15px;
  }

  .growth-metrics {
    gap: 14px;
  }

  .growth-metric {
    min-width: 44px;
  }

  .repo-growth {
    gap: 10px 12px;
  }

  .repo-growth :deep(.sparkline) {
    width: 84px;
  }
}
</style>
