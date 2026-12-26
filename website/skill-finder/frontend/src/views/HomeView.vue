<script setup lang="ts">
import { ArrowLeft, ArrowRight, LoaderCircle, RefreshCw } from 'lucide-vue-next'
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import FilterSidebar from '@/components/FilterSidebar.vue'
import RepositoryListItem from '@/components/RepositoryListItem.vue'
import SparklineChart from '@/components/SparklineChart.vue'
import StatePanel from '@/components/StatePanel.vue'
import { triggerCollectionRefresh } from '@/api/collections'
import { fromAxiosError } from '@/api/client'
import { fetchLanguages, fetchRepositories, fetchStats } from '@/api/repositories'
import type { Category, LanguageStat, RepositoryListResponse, RepositoryQuery, SortKey } from '@/types/api'

const route = useRoute()
const router = useRouter()
const drawerEl = ref<HTMLElement | null>(null)

const items = ref<RepositoryListResponse['items']>([])
const total = ref(0)
const loading = ref(false)
const initialLoading = ref(true)
const error = ref(false)
const lastCollectionAt = ref<string | null>(null)
const stats = ref<{ total_repositories: number; positive_growth_today: number } | null>(null)
const languages = ref<LanguageStat[]>([])
const languagesLoaded = ref(false)
const languagesCount = computed<number | null>(() => (languagesLoaded.value ? languages.value.length : null))
const page = ref(1)
const filtersVisible = ref(false)

const filters = reactive({
  sort: 'daily_stars' as SortKey,
  category: '' as Category | '',
  language: '',
  minStars: null as number | null,
  q: '',
})

const pageSize = 20

const SORT_TABS: { key: SortKey; label: string }[] = [
  { key: 'daily_stars', label: '今日增长' },
  { key: 'weekly_stars', label: '7 日增长' },
  { key: 'monthly_stars', label: '30 日增长' },
  { key: 'total_stars', label: '总 Star' },
]

const CATEGORY_SLICES: { value: Category | ''; label: string }[] = [
  { value: '', label: '全部' },
  { value: 'AGENT', label: 'Agent' },
  { value: 'SKILL', label: 'Skill' },
  { value: 'MCP', label: 'MCP' },
  { value: 'PLUGIN', label: '插件' },
]

const hasActiveFilters = computed(
  () => filters.category !== '' || filters.language !== '' || filters.minStars != null,
)

const movers = computed(() => items.value.slice(0, 10))
const signals = computed(() => items.value.filter((repo) => repo.description).slice(0, 5))
const signalIndex = ref(0)
const currentSignal = computed(() => signals.value[signalIndex.value] ?? null)

const spectrumLines = Array.from({ length: 22 }, (_, index) => {
  const points: string[] = []
  for (let x = 320; x <= 1200; x += 24) {
    const t = (x - 320) / 880
    const amplitude = (12 + index * 1.5) * (0.3 + t * 0.9)
    const y =
      122 +
      Math.sin(t * Math.PI * 2.3 + index * 0.42) * amplitude +
      (index - 10.5) * 1.6 * t
    points.push(`${x},${y.toFixed(1)}`)
  }
  return points.join(' ')
})

function formatSigned(value: number | null): string {
  if (value == null) return '--'
  return value > 0 ? `+${value.toLocaleString('en-US')}` : value.toLocaleString('en-US')
}

function formatShortTime(value: string | null): string {
  if (!value) return '--'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function nextSignal() {
  if (signals.value.length < 2) return
  signalIndex.value = (signalIndex.value + 1) % signals.value.length
}

function prevSignal() {
  if (signals.value.length < 2) return
  signalIndex.value = (signalIndex.value - 1 + signals.value.length) % signals.value.length
}

function queryFromRoute(): Partial<RepositoryQuery> {
  const params = route.query
  return {
    sort: (params.sort as SortKey) || 'daily_stars',
    category: ((params.category as string) || '') as Category | '',
    language: (params.language as string) || '',
    min_stars: params.min_stars ? Number(params.min_stars) : null,
    q: (params.q as string) || '',
  }
}

function writeFiltersToUrl() {
  const query: Record<string, string> = {}
  if (filters.sort !== 'daily_stars') query.sort = filters.sort
  if (filters.category) query.category = filters.category
  if (filters.language) query.language = filters.language
  if (filters.minStars != null) query.min_stars = String(filters.minStars)
  if (filters.q) query.q = filters.q
  router.replace({ query })
}

let listRequestId = 0

async function loadRepositories() {
  const requestId = ++listRequestId
  loading.value = true
  error.value = false
  try {
    const params: RepositoryQuery = {
      page: page.value,
      page_size: pageSize,
      sort: filters.sort,
      category: filters.category || undefined,
      language: filters.language || undefined,
      min_stars: filters.minStars ?? undefined,
      q: filters.q || undefined,
    }
    const data = await fetchRepositories(params)
    if (requestId !== listRequestId) return
    items.value = data.items
    total.value = data.total
    lastCollectionAt.value = data.last_successful_collection_at
    signalIndex.value = 0
  } catch {
    if (requestId !== listRequestId) return
    error.value = true
    items.value = []
    total.value = 0
    signalIndex.value = 0
  } finally {
    if (requestId === listRequestId) {
      loading.value = false
      initialLoading.value = false
    }
  }
}

function onSortChange(sort: SortKey) {
  if (filters.sort === sort) return
  filters.sort = sort
  page.value = 1
  writeFiltersToUrl()
  void loadRepositories()
}

function updateFilters(partial: Partial<typeof filters>) {
  Object.assign(filters, partial)
  page.value = 1
  writeFiltersToUrl()
  void loadRepositories()
}

function resetFilters() {
  updateFilters({ category: '', language: '', minStars: null, q: '' })
}

function onSidebarFilters(value: { category: Category | ''; language: string; minStars: number | null }) {
  const clearing = value.category === '' && value.language === '' && value.minStars == null
  updateFilters(clearing ? { ...value, q: '' } : value)
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false
}

async function goToPage(next: number) {
  const target = Math.max(1, Math.min(next, totalPages()))
  if (target === page.value && !error.value) return
  page.value = target
  writeFiltersToUrl()
  await loadRepositories()
  await nextTick()
  if (page.value !== target) return
  const board = document.getElementById('trending')
  if (board && typeof board.scrollIntoView === 'function') {
    board.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })
  }
  document.getElementById('trending-title')?.focus({ preventScroll: true })
}

const totalPages = () => Math.max(1, Math.ceil(total.value / pageSize))

function applyRouteFilters() {
  const fromRoute = queryFromRoute()
  const { min_stars: minStars, ...rest } = fromRoute
  Object.assign(filters, rest, { minStars: minStars ?? null })
}

function routeMatchesFilters(): boolean {
  const fromRoute = queryFromRoute()
  return (
    (fromRoute.sort || 'daily_stars') === filters.sort &&
    (fromRoute.category || '') === filters.category &&
    (fromRoute.language || '') === filters.language &&
    (fromRoute.min_stars ?? null) === filters.minStars &&
    (fromRoute.q || '') === filters.q
  )
}

function openFilters() {
  filtersVisible.value = true
  void nextTick(() => {
    const closeButton = drawerEl.value?.querySelector<HTMLElement>('[data-testid="close-filters"]')
    closeButton?.focus()
  })
}

function closeFilters(restoreFocus = true) {
  if (!filtersVisible.value) return
  filtersVisible.value = false
  if (restoreFocus) {
    document.querySelector<HTMLElement>('[data-testid="open-filters"]')?.focus()
  }
}

function onKeydown(event: KeyboardEvent) {
  if (!filtersVisible.value) return
  if (event.key === 'Escape') {
    event.preventDefault()
    closeFilters()
    return
  }
  if (event.key !== 'Tab') return
  const drawer = drawerEl.value
  if (!drawer) return
  const focusables = Array.from(
    drawer.querySelectorAll<HTMLElement>('button, select, input, a[href], [tabindex]:not([tabindex="-1"])'),
  ).filter((el) => !el.hasAttribute('disabled'))
  if (focusables.length === 0) return
  const first = focusables[0]
  const last = focusables[focusables.length - 1]
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

watch(
  () => route.query,
  () => {
    if (routeMatchesFilters()) return
    applyRouteFilters()
    page.value = 1
    void loadRepositories()
  },
)

onMounted(async () => {
  document.addEventListener('keydown', onKeydown)
  applyRouteFilters()
  void loadRepositories()
  await loadHeaderData()
})

async function loadHeaderData() {
  const [languagesResult, statsResult] = await Promise.allSettled([fetchLanguages(), fetchStats()])
  if (languagesResult.status === 'fulfilled') {
    languages.value = languagesResult.value
    languagesLoaded.value = true
  } else {
    languages.value = []
    languagesLoaded.value = false
  }
  if (statsResult.status === 'fulfilled') {
    stats.value = statsResult.value
    lastCollectionAt.value = statsResult.value.last_successful_collection_at
  } else {
    stats.value = null
  }
}

const POLL_INTERVAL_MS = 5000
const POLL_TIMEOUT_MS = 15 * 60 * 1000

const refreshing = ref(false)
const refreshNotice = ref('')
let pollTimer: ReturnType<typeof setInterval> | null = null
let pollElapsedMs = 0
let pollSawRunning = false
let pollBaseline: string | null = null
let pollBaselineRunId: number | null = null
let pollInFlight = false
let refreshDisposed = false

async function onRefreshData() {
  if (refreshing.value) return
  refreshing.value = true
  refreshNotice.value = '正在提交采集请求…'
  try {
    const baseline = await fetchStats()
    if (refreshDisposed) return
    pollBaseline = baseline.last_successful_collection_at
    pollBaselineRunId = baseline.last_run_id ?? null
    await triggerCollectionRefresh()
    if (refreshDisposed) return
  } catch (cause: unknown) {
    if (refreshDisposed) return
    refreshing.value = false
    refreshNotice.value = cause instanceof Error ? fromAxiosError(cause).userMessage : '触发采集失败，请稍后重试。'
    return
  }
  refreshing.value = true
  pollSawRunning = false
  pollElapsedMs = 0
  refreshNotice.value = '采集中，通常需要几分钟，完成后自动刷新榜单。'
  pollTimer = setInterval(() => {
    void pollCollectionStatus()
  }, POLL_INTERVAL_MS)
}

async function pollCollectionStatus() {
  if (pollInFlight || !refreshing.value || refreshDisposed) return
  pollInFlight = true
  pollElapsedMs += POLL_INTERVAL_MS
  try {
    const statsData = await fetchStats()
    if (refreshDisposed || !refreshing.value) return
    const isNewRun = statsData.last_run_id != null && statsData.last_run_id !== pollBaselineRunId
    if (statsData.last_run_status === 'RUNNING' && (isNewRun || statsData.last_run_id == null)) {
      pollSawRunning = true
    }
    const succeededAt = statsData.last_successful_collection_at
    if (succeededAt && succeededAt !== pollBaseline) {
      finishRefresh(statsData.last_run_status === 'PARTIAL'
        ? statsData.last_run_warning || '榜单已更新，部分内容未完成。'
        : '', true)
      return
    }
    if ((isNewRun || pollSawRunning) && statsData.last_run_status === 'FAILED') {
      finishRefresh(statsData.last_run_error || '采集执行失败，请检查网络后重试。')
      return
    }
  } catch {
    // 轮询中的瞬时网络错误不中断等待
  } finally {
    pollInFlight = false
  }
  if (pollElapsedMs >= POLL_TIMEOUT_MS) {
    finishRefresh('采集超时，请稍后手动刷新页面查看结果。')
  }
}

function finishRefresh(notice: string, reload = false) {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
  refreshing.value = false
  refreshNotice.value = notice
  if (!notice || reload) {
    void loadRepositories()
    void loadHeaderData()
  }
}

onUnmounted(() => {
  refreshDisposed = true
  document.removeEventListener('keydown', onKeydown)
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
})
</script>

<template>
  <div class="home">
    <div
      v-if="filtersVisible"
      class="drawer-backdrop"
      data-testid="drawer-backdrop"
      @click="closeFilters()"
    ></div>
    <aside
      ref="drawerEl"
      class="filter-drawer"
      :class="{ open: filtersVisible }"
      :aria-hidden="!filtersVisible"
      :inert="!filtersVisible ? true : undefined"
      role="dialog"
      aria-label="筛选条件"
    >
      <FilterSidebar
        :model-value="{ category: filters.category, language: filters.language, minStars: filters.minStars }"
        :languages="languages"
        @update:model-value="onSidebarFilters"
        @close="closeFilters()"
      />
    </aside>

    <section class="desk-head" aria-labelledby="desk-title">
      <svg class="desk-pattern" viewBox="0 0 1200 240" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="desk-spectrum" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stop-color="currentColor" stop-opacity="0" />
            <stop offset="0.22" stop-color="currentColor" stop-opacity="0.28" />
            <stop offset="0.58" stop-color="currentColor" stop-opacity="0.7" />
            <stop offset="1" stop-color="currentColor" stop-opacity="0.12" />
          </linearGradient>
        </defs>
        <polyline
          v-for="(line, index) in spectrumLines"
          :key="index"
          :points="line"
          fill="none"
          stroke="url(#desk-spectrum)"
          stroke-width="1"
        />
      </svg>

      <div class="shell desk-head-inner">
        <div class="desk-intro">
          <p class="desk-kicker">
            <span class="kicker-mark" aria-hidden="true"></span>
            趋势编辑台 · GITHUB TRENDING
          </p>
          <h1 id="desk-title" class="desk-title">今日 AI 项目榜</h1>
          <p class="desk-lede">追踪 Agent、Skill、MCP 与插件的真实 Star 增量。</p>
        </div>

        <div class="desk-ops">
          <dl class="desk-stats" aria-label="数据概览">
            <div class="stat-cell">
              <dt class="stat-label">追踪仓库</dt>
              <dd class="stat-value">{{ stats ? stats.total_repositories : '--' }}</dd>
            </div>
            <div class="stat-cell">
              <dt class="stat-label">今日正增长</dt>
              <dd class="stat-value">{{ stats ? stats.positive_growth_today : '--' }}</dd>
            </div>
            <div class="stat-cell">
              <dt class="stat-label">覆盖语言</dt>
              <dd class="stat-value">{{ languagesCount ?? '--' }}</dd>
            </div>
            <div class="stat-cell">
              <dt class="stat-label">最近采集</dt>
              <dd class="stat-value is-time">{{ formatShortTime(lastCollectionAt) }}</dd>
            </div>
          </dl>

          <div class="desk-actions">
            <button
              type="button"
              class="cta-primary"
              data-testid="refresh-data"
              :disabled="refreshing"
              @click="onRefreshData"
            >
              <LoaderCircle v-if="refreshing" :size="16" class="spinner" aria-hidden="true" />
              <RefreshCw v-else :size="16" aria-hidden="true" />
              {{ refreshing ? '采集中…' : '刷新数据' }}
            </button>
            <p v-if="refreshNotice" class="desk-notice" role="status" data-testid="refresh-notice">
              {{ refreshNotice }}
            </p>
          </div>
        </div>
      </div>
    </section>

    <section id="trending" class="board" aria-labelledby="trending-title">
      <div class="shell">
        <header class="board-head">
          <div class="board-heading">
            <h2 id="trending-title" class="board-title" tabindex="-1">今日榜单</h2>
            <p class="board-caption">
              <template v-if="error">暂时无法读取仓库数据</template>
              <template v-else-if="initialLoading">正在读取榜单…</template>
              <template v-else>
                共 {{ total }} 个仓库 · 最近采集 {{ formatShortTime(lastCollectionAt) }}
              </template>
            </p>
          </div>
          <div class="sort-tabs" role="tablist" aria-label="排序方式">
            <button
              v-for="tab in SORT_TABS"
              :key="tab.key"
              type="button"
              role="tab"
              class="sort-tab"
              :class="{ active: filters.sort === tab.key }"
              :aria-selected="filters.sort === tab.key"
              :data-testid="`sort-${tab.key}`"
              @click="onSortChange(tab.key)"
            >
              {{ tab.label }}
            </button>
          </div>
        </header>

        <div class="board-controls">
          <div class="category-row" role="group" aria-label="分类筛选">
            <button
              v-for="slice in CATEGORY_SLICES"
              :key="slice.value || 'all'"
              type="button"
              class="category-chip"
              :class="{ active: filters.category === slice.value }"
              :aria-pressed="filters.category === slice.value"
              :data-testid="`inline-category-${(slice.value || 'all').toLowerCase()}`"
              @click="updateFilters({ category: slice.value })"
            >
              {{ slice.label }}
            </button>
          </div>

          <div class="toolbar-filters">
            <select
              class="toolbar-select"
              :value="filters.language"
              aria-label="按语言筛选"
              data-testid="language-select"
              @change="updateFilters({ language: ($event.target as HTMLSelectElement).value })"
            >
              <option value="">全部语言</option>
              <option v-for="lang in languages" :key="lang.language" :value="lang.language">
                {{ lang.language }} ({{ lang.count }})
              </option>
            </select>
            <select
              class="toolbar-select"
              :value="String(filters.minStars ?? '')"
              aria-label="按最低 Star 筛选"
              data-testid="min-stars-select"
              @change="
                updateFilters({
                  minStars:
                    ($event.target as HTMLSelectElement).value === ''
                      ? null
                      : Number(($event.target as HTMLSelectElement).value),
                })
              "
            >
              <option value="">不限 Star</option>
              <option value="1000">≥ 1,000</option>
              <option value="5000">≥ 5,000</option>
              <option value="10000">≥ 10,000</option>
            </select>
            <button
              v-if="hasActiveFilters"
              type="button"
              class="toolbar-reset"
              data-testid="clear-filters"
              @click="resetFilters"
            >
              清除筛选
            </button>
            <button
              type="button"
              class="mobile-filter-button"
              data-testid="open-filters"
              aria-haspopup="dialog"
              :aria-expanded="filtersVisible"
              @click="openFilters"
            >
              筛选
            </button>
          </div>
        </div>

        <StatePanel v-if="initialLoading" variant="skeleton" title="加载中" />

        <StatePanel
          v-else-if="error"
          variant="error"
          title="加载失败"
          message="无法获取仓库数据，请检查网络后重试。"
          @action="loadRepositories"
        />

        <StatePanel
          v-else-if="items.length === 0"
          variant="empty"
          title="没有匹配的仓库"
          message="试试调整筛选条件或清空搜索。"
          @action="resetFilters"
        />

        <template v-else>
          <div class="ranking-list" :class="{ 'is-loading': loading }" role="list">
            <RepositoryListItem
              v-for="(repo, index) in items"
              :key="repo.id"
              :repo="repo"
              :rank="(page - 1) * pageSize + index + 1"
              :class="{ 'is-lead': index < 3 }"
            />
          </div>
          <nav v-if="totalPages() > 1" class="pagination" aria-label="分页">
            <button
              type="button"
              class="page-button"
              :disabled="loading || page <= 1"
              aria-label="上一页"
              @click="goToPage(page - 1)"
            >
              上一页
            </button>
            <span class="page-info">第 {{ page }} / {{ totalPages() }} 页</span>
            <button
              type="button"
              class="page-button"
              :disabled="loading || page >= totalPages()"
              aria-label="下一页"
              @click="goToPage(page + 1)"
            >
              下一页
            </button>
          </nav>
        </template>
      </div>
    </section>

    <section v-if="movers.length" class="section movers-section" aria-labelledby="movers-title">
      <div class="shell movers-layout">
        <div class="movers-intro">
          <p class="section-kicker">MOVERS</p>
          <h2 id="movers-title" class="section-title">增长最快</h2>
          <p class="section-caption">
            按当前排序取前十。点进仓库详情，可以查看 30 天 Star 曲线与项目介绍。
          </p>
        </div>
        <ol class="movers-list">
          <li v-for="(repo, index) in movers" :key="repo.id" class="mover-row">
            <span class="mover-rank">{{ String(index + 1).padStart(2, '0') }}</span>
            <RouterLink
              class="mover-name"
              :to="`/repositories/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}`"
            >
              {{ repo.owner }}/{{ repo.name }}
            </RouterLink>
            <SparklineChart :points="repo.trend" />
            <span class="mover-value">{{ formatSigned(repo.daily_stars) }}</span>
          </li>
        </ol>
      </div>
    </section>

    <section v-if="currentSignal" class="section signals-section" aria-label="趋势信号">
      <div class="shell">
        <div class="signals-panel">
          <div class="signals-head">
            <p class="signals-eyebrow">TRENDING SIGNAL · 榜单信号</p>
            <div class="signal-controls">
              <span class="signal-count">{{ signalIndex + 1 }} / {{ signals.length }}</span>
              <button type="button" aria-label="上一条信号" :disabled="signals.length < 2" @click="prevSignal">
                <ArrowLeft :size="16" aria-hidden="true" />
              </button>
              <button type="button" aria-label="下一条信号" :disabled="signals.length < 2" @click="nextSignal">
                <ArrowRight :size="16" aria-hidden="true" />
              </button>
            </div>
          </div>

          <blockquote class="signal-quote">{{ currentSignal.description }}</blockquote>

          <div class="signal-foot">
            <RouterLink
              class="signal-author"
              :to="`/repositories/${encodeURIComponent(currentSignal.owner)}/${encodeURIComponent(currentSignal.name)}`"
            >
              {{ currentSignal.owner }}/{{ currentSignal.name }}
            </RouterLink>
            <span class="signal-metrics">
              今日 {{ formatSigned(currentSignal.daily_stars) }} · {{ currentSignal.stars_count.toLocaleString('en-US') }} stars
            </span>
          </div>

          <div class="signal-index" role="group" aria-label="选择信号">
            <button
              v-for="(signal, index) in signals"
              :key="signal.id"
              type="button"
              class="signal-index-button"
              :class="{ active: index === signalIndex }"
              :aria-label="`查看第 ${index + 1} 条信号：${signal.owner}/${signal.name}`"
              :aria-pressed="index === signalIndex"
              @click="signalIndex = index"
            >
              {{ String(index + 1).padStart(2, '0') }}
            </button>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.home {
  position: relative;
  padding-bottom: 40px;
}

.shell {
  width: min(1240px, calc(100% - 48px));
  margin: 0 auto;
}

.desk-head {
  position: relative;
  overflow: hidden;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-canvas);
}

.desk-pattern {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  color: var(--color-accent);
  opacity: 0.5;
  pointer-events: none;
  mask-image: linear-gradient(to bottom, transparent, #000 26%, #000 74%, transparent);
  -webkit-mask-image: linear-gradient(to bottom, transparent, #000 26%, #000 74%, transparent);
}

[data-theme='light'] .desk-pattern {
  opacity: 0.38;
}

.desk-head-inner {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 28px;
  padding: 34px 0 28px;
}

.desk-intro {
  min-width: 0;
}

.desk-kicker {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--color-text-secondary);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
}

.kicker-mark {
  width: 8px;
  height: 8px;
  border-radius: 2px;
  background: var(--color-accent);
}

.desk-title {
  margin-top: 10px;
  font-family: var(--font-display);
  font-size: clamp(1.75rem, 2.8vw, 2.35rem);
  font-weight: 800;
  line-height: 1.16;
  letter-spacing: -0.01em;
  color: var(--color-text-primary);
}

.desk-lede {
  max-width: 560px;
  margin-top: 8px;
  color: var(--color-text-secondary);
  font-size: 13px;
  line-height: 1.7;
}

.desk-ops {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 14px;
  flex: 0 0 auto;
}

.desk-stats {
  display: flex;
  align-items: stretch;
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background: var(--surface-glass);
}

.stat-cell {
  display: flex;
  flex-direction: column-reverse;
  gap: 2px;
  min-width: 96px;
  padding: 10px 14px;
  border-right: 1px solid var(--color-border);
}

.stat-cell:last-child {
  border-right: 0;
}

.stat-value {
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 800;
  line-height: 1.2;
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.stat-value.is-time {
  font-family: var(--font-mono);
  font-size: 13px;
  line-height: 24px;
}

.stat-label {
  color: var(--color-text-muted);
  font-size: 11px;
  line-height: 1.4;
  white-space: nowrap;
}

.desk-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10px 12px;
}

.cta-primary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 38px;
  padding: 0 16px;
  border: 0;
  border-radius: 9px;
  background: var(--color-accent-emphasis);
  color: var(--color-accent-ink);
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
  transition: opacity 160ms ease;
}

.cta-primary:hover:not(:disabled) {
  opacity: 0.88;
}

.cta-primary:disabled {
  opacity: 0.72;
  cursor: wait;
}

.spinner {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.desk-notice {
  max-width: 320px;
  padding: 7px 11px;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background: var(--color-bg);
  color: var(--color-text-secondary);
  font-size: 12px;
  line-height: 1.5;
}

.board {
  padding: 28px 0 8px;
  scroll-margin-top: 76px;
}

.board-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 14px 20px;
  margin-bottom: 16px;
}

.board-title {
  font-family: var(--font-display);
  font-size: clamp(1.35rem, 2vw, 1.65rem);
  font-weight: 800;
  line-height: 1.2;
  color: var(--color-text-primary);
}

.board-title:focus {
  outline: none;
}

.board-title:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 4px;
}

.board-caption {
  margin-top: 4px;
  color: var(--color-text-secondary);
  font-size: 12.5px;
}

.sort-tabs {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 3px;
  padding: 3px;
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background: var(--surface-glass);
}

.sort-tab {
  min-height: 34px;
  padding: 0 13px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  transition: background 160ms ease, color 160ms ease;
}

.sort-tab:hover {
  color: var(--color-text-primary);
  background: var(--surface-glass-strong);
}

.sort-tab.active {
  background: var(--color-accent-emphasis);
  color: var(--color-accent-ink);
}

.board-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  padding: 10px 0 14px;
  border-top: 1px solid var(--color-border);
}

.category-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
}

.category-chip {
  min-height: 34px;
  padding: 0 12px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  transition: border-color 160ms ease, color 160ms ease, background 160ms ease;
}

.category-chip:hover {
  border-color: var(--color-border);
  color: var(--color-text-primary);
}

.category-chip.active {
  border-color: var(--color-border-strong);
  background: var(--surface-glass-strong);
  color: var(--color-accent);
}

.toolbar-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.toolbar-select {
  min-height: 36px;
  padding: 0 10px;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background: var(--color-canvas);
  color: var(--color-text-primary);
  font-size: 12.5px;
  max-width: 170px;
}

.toolbar-select:hover {
  border-color: var(--color-border-strong);
}

.toolbar-select:focus {
  outline: none;
  border-color: var(--color-accent);
  box-shadow: 0 0 0 2px var(--color-focus-ring);
}

.toolbar-reset {
  min-height: 36px;
  padding: 0 12px;
  border: 1px solid var(--color-border-strong);
  border-radius: 8px;
  background: transparent;
  color: var(--color-text-primary);
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
}

.toolbar-reset:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

.mobile-filter-button {
  display: none;
  min-height: 38px;
  padding: 0 16px;
  border: 1px solid var(--color-border-strong);
  border-radius: 8px;
  background: transparent;
  color: var(--color-text-primary);
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
}

.mobile-filter-button:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

.ranking-list {
  border-top: 1px solid var(--color-border);
  transition: opacity 180ms ease;
}

.ranking-list.is-loading {
  opacity: 0.55;
}

.ranking-list :deep(.repo-card) {
  animation: row-in 240ms ease-out both;
}

.ranking-list :deep(.repo-card:nth-child(2)) {
  animation-delay: 30ms;
}

.ranking-list :deep(.repo-card:nth-child(3)) {
  animation-delay: 60ms;
}

.ranking-list :deep(.repo-card:nth-child(n + 4)) {
  animation-delay: 80ms;
}

@keyframes row-in {
  from {
    opacity: 0;
    transform: translateY(6px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

.pagination {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding: 28px 0 0;
}

.page-button {
  min-height: 40px;
  padding: 0 18px;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background: transparent;
  color: var(--color-text-primary);
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  transition: border-color 160ms ease;
}

.page-button:hover:not(:disabled) {
  border-color: var(--color-accent);
}

.page-button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.page-info {
  color: var(--color-text-secondary);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

.section {
  padding: 56px 0 0;
}

.section-kicker {
  color: var(--color-accent);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.1em;
}

.section-title {
  margin-top: 6px;
  font-family: var(--font-display);
  font-size: clamp(1.3rem, 2vw, 1.6rem);
  font-weight: 800;
  line-height: 1.25;
  color: var(--color-text-primary);
}

.section-caption {
  max-width: 380px;
  margin-top: 8px;
  color: var(--color-text-secondary);
  font-size: 13px;
  line-height: 1.7;
}

.movers-layout {
  display: grid;
  grid-template-columns: minmax(240px, 0.72fr) minmax(0, 1.28fr);
  gap: clamp(28px, 5vw, 72px);
  align-items: start;
  padding-top: 28px;
  border-top: 1px solid var(--color-border);
}

.movers-list {
  display: flex;
  flex-direction: column;
  list-style: none;
  border-top: 1px solid var(--color-border);
}

.mover-row {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 4px;
  border-bottom: 1px solid var(--color-border);
  transition: background 160ms ease;
}

.mover-row:hover {
  background: var(--surface-glass);
}

.mover-rank {
  flex: 0 0 auto;
  width: 28px;
  color: var(--color-text-muted);
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.mover-row:nth-child(-n + 3) .mover-rank {
  color: var(--color-accent);
}

.mover-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--color-text-primary);
}

.mover-name:hover {
  color: var(--color-accent);
}

.mover-value {
  flex: 0 0 auto;
  min-width: 62px;
  text-align: right;
  color: var(--color-accent);
  font-family: var(--font-mono);
  font-size: 12.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.signals-panel {
  padding: 26px 28px 22px;
  border: 1px solid var(--color-border);
  border-left: 3px solid var(--color-accent);
  border-radius: 12px;
  background: linear-gradient(135deg, var(--surface-glass), transparent 62%), var(--color-canvas);
}

.signals-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.signals-eyebrow {
  color: var(--color-accent);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
}

.signal-controls {
  display: flex;
  align-items: center;
  gap: 8px;
}

.signal-count {
  margin-right: 4px;
  color: var(--color-text-muted);
  font-family: var(--font-mono);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.signal-controls button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background: transparent;
  color: var(--color-text-primary);
  transition: border-color 160ms ease;
}

.signal-controls button:hover:not(:disabled) {
  border-color: var(--color-accent);
}

.signal-controls button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.signal-quote {
  max-width: 900px;
  margin-top: 16px;
  font-family: var(--font-display);
  font-size: clamp(1.15rem, 2vw, 1.5rem);
  font-weight: 600;
  line-height: 1.55;
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
}

.signal-quote::before {
  content: '“';
  color: var(--color-accent);
}

.signal-quote::after {
  content: '”';
  color: var(--color-accent);
}

.signal-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 18px;
  margin-top: 16px;
}

.signal-author {
  color: var(--color-text-primary);
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.signal-author:hover {
  color: var(--color-accent);
}

.signal-metrics {
  color: var(--color-text-secondary);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}

.signal-index {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--color-border);
}

.signal-index-button {
  min-width: 36px;
  min-height: 32px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: var(--color-text-muted);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 700;
}

.signal-index-button:hover {
  color: var(--color-text-primary);
  border-color: var(--color-border);
}

.signal-index-button.active {
  border-color: var(--color-border-strong);
  background: var(--surface-glass-strong);
  color: var(--color-accent);
}

.filter-drawer {
  display: none;
}

.drawer-backdrop {
  display: none;
}

@media (max-width: 1040px) {
  .desk-head-inner {
    flex-direction: column;
    align-items: flex-start;
    gap: 18px;
    padding: 26px 0 22px;
  }

  .desk-ops {
    align-items: flex-start;
    width: 100%;
  }

  .desk-stats {
    flex-wrap: wrap;
  }
}

@media (max-width: 860px) {
  .shell {
    width: calc(100% - 32px);
  }

  .desk-head-inner {
    padding: 16px 0 14px;
    gap: 12px;
  }

  .desk-pattern {
    inset: 0 0 auto 0;
    height: 96px;
    opacity: 0.22;
    transform: translateY(-4px);
    mask-image: linear-gradient(to bottom, transparent, #000 22%, #000 68%, transparent);
    -webkit-mask-image: linear-gradient(to bottom, transparent, #000 22%, #000 68%, transparent);
  }

  .desk-title {
    margin-top: 8px;
  }

  .desk-ops {
    gap: 10px;
  }

  .desk-stats {
    width: 100%;
  }

  .stat-cell {
    flex: 1 1 50%;
    min-width: 0;
    padding: 7px 11px;
    border-right: 0;
    border-bottom: 1px solid var(--color-border);
  }

  .stat-value {
    font-size: 18px;
  }

  .stat-cell:nth-child(odd) {
    border-right: 1px solid var(--color-border);
  }

  .stat-cell:nth-child(n + 3) {
    border-bottom: 0;
  }

  .desk-actions {
    justify-content: flex-start;
  }

  .board {
    padding-top: 18px;
    scroll-margin-top: 12px;
  }

  .board-head {
    margin-bottom: 12px;
  }

  .sort-tabs {
    width: 100%;
  }

  .sort-tab {
    flex: 1 1 0;
    padding: 0 6px;
  }

  .board-controls {
    padding: 8px 0 12px;
    align-items: center;
  }

  .category-row {
    flex: 1 1 auto;
    width: auto;
  }

  .toolbar-filters {
    flex: 0 0 auto;
    width: auto;
    margin-left: auto;
  }

  .toolbar-filters .toolbar-select {
    display: none;
  }

  .mobile-filter-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .movers-layout {
    grid-template-columns: 1fr;
    gap: 18px;
    padding-top: 20px;
  }

  .signals-panel {
    padding: 20px 18px 18px;
  }

  .filter-drawer {
    display: block;
    position: fixed;
    top: 0;
    bottom: 0;
    left: 0;
    z-index: 100;
    width: 320px;
    max-width: 88vw;
    padding: 20px 18px;
    border-right: 1px solid var(--color-border);
    background: var(--color-canvas);
    box-shadow: 0 0 40px rgba(0, 0, 0, 0.28);
    overflow-y: auto;
    transform: translateX(-104%);
    visibility: hidden;
    transition: transform 220ms ease, visibility 0s linear 220ms;
  }

  .filter-drawer.open {
    transform: none;
    visibility: visible;
    transition: transform 220ms ease, visibility 0s;
  }

  .drawer-backdrop {
    position: fixed;
    inset: 0;
    z-index: 99;
    display: block;
    background: rgba(4, 6, 5, 0.55);
  }
}

@media (max-width: 640px) {
  .desk-title {
    font-size: 1.6rem;
  }

  .desk-lede {
    font-size: 12.5px;
  }

  .sort-tab {
    font-size: 12px;
    padding: 0 4px;
  }

  .category-chip {
    padding: 0 10px;
  }

  .section {
    padding-top: 40px;
  }

  .mover-row {
    gap: 10px;
  }

  .mover-row :deep(.sparkline) {
    width: 72px;
  }

  .signals-head {
    align-items: flex-start;
  }

  .signal-foot {
    flex-direction: column;
    align-items: flex-start;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ranking-list :deep(.repo-card) {
    animation: none;
  }

  .spinner {
    animation: none;
  }

  .filter-drawer {
    transition: none;
  }
}
</style>
