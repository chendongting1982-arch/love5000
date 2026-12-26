import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { reactive } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import AppHeader from '@/components/AppHeader.vue'
import HomeView from '@/views/HomeView.vue'

import type { RepositoryListResponse } from '@/types/api'

vi.mock('@/api/repositories', () => ({
  fetchRepositories: vi.fn(),
  fetchLanguages: vi.fn(),
  fetchStats: vi.fn(),
}))

vi.mock('@/api/collections', () => ({
  triggerCollectionRefresh: vi.fn(),
}))

import { triggerCollectionRefresh } from '@/api/collections'
import { fetchLanguages, fetchRepositories, fetchStats } from '@/api/repositories'

enableAutoUnmount(afterEach)

const mockFetchRepositories = vi.mocked(fetchRepositories)
const mockFetchLanguages = vi.mocked(fetchLanguages)
const mockFetchStats = vi.mocked(fetchStats)
const mockTriggerRefresh = vi.mocked(triggerCollectionRefresh)

const mockRoute = reactive({ query: {} as Record<string, string> })
const mockRouter = {
  replace: vi.fn((to?: { query?: Record<string, string> }) => {
    mockRoute.query = { ...(to?.query ?? {}) }
    return Promise.resolve()
  }),
  push: vi.fn(),
}

vi.mock('vue-router', () => ({
  useRoute: () => mockRoute,
  useRouter: () => mockRouter,
}))

function makeResponse(overrides: Partial<RepositoryListResponse> = {}): RepositoryListResponse {
  return {
    items: [
      {
        id: 1,
        owner: 'octocat',
        name: 'agent-hub',
        description: 'An agent framework',
        html_url: 'https://github.com/octocat/agent-hub',
        language: 'Python',
        topics: ['ai-agent'],
        categories: ['AGENT'],
        stars_count: 1500,
        daily_stars: 20,
        weekly_stars: 100,
        monthly_stars: 400,
        last_synced_at: '2026-08-10T00:00:00Z',
        trend: [],
      },
    ],
    page: 1,
    page_size: 20,
    total: 1,
    last_successful_collection_at: '2026-08-10T00:00:00Z',
    ...overrides,
  }
}

async function mountHome(options: { attachTo?: HTMLElement } = {}) {
  const wrapper = mount(HomeView, {
    ...(options.attachTo ? { attachTo: options.attachTo } : {}),
    global: {
      plugins: [createPinia()],
      stubs: {
        RouterLink: { template: '<a><slot /></a>' },
        RouterView: true,
      },
    },
  })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  mockRoute.query = {}
  mockFetchLanguages.mockResolvedValue([])
  mockFetchStats.mockResolvedValue({
    total_repositories: 1,
    positive_growth_today: 1,
    last_successful_collection_at: null,
    last_run_status: 'SUCCESS',
  })
})

describe('HomeView', () => {
  it('shows skeleton on first load', () => {
    mockFetchRepositories.mockReturnValue(new Promise(() => {}))
    const wrapper = mount(HomeView, {
      global: { plugins: [createPinia()], stubs: { RouterLink: true, RouterView: true } },
    })
    expect(wrapper.find('[data-testid="skeleton"]').exists()).toBe(true)
  })

  it('renders repositories on success', async () => {
    mockFetchRepositories.mockResolvedValue(makeResponse())
    const wrapper = await mountHome()
    expect(wrapper.text()).toContain('agent-hub')
    expect(wrapper.text()).toContain('1,500')
  })

  it('renders empty state with reset action', async () => {
    mockFetchRepositories.mockResolvedValue(makeResponse({ items: [], total: 0 }))
    const wrapper = await mountHome()
    expect(wrapper.find('[data-testid="empty-state"]').exists()).toBe(true)
    await wrapper.find('[data-testid="reset-filters"]').trigger('click')
    expect(mockFetchRepositories).toHaveBeenCalled()
  })

  it('renders error state with retry', async () => {
    mockFetchRepositories.mockRejectedValueOnce(new Error('boom'))
    mockFetchRepositories.mockResolvedValueOnce(makeResponse())
    const wrapper = await mountHome()
    expect(wrapper.find('[data-testid="error-state"]').exists()).toBe(true)
    await wrapper.find('[data-testid="retry"]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('agent-hub')
  })

  it('re-fetches first page when sort changes', async () => {
    mockFetchRepositories.mockResolvedValue(makeResponse())
    const wrapper = await mountHome()
    vi.clearAllMocks()
    mockFetchRepositories.mockResolvedValue(makeResponse())
    const callsBefore = mockFetchRepositories.mock.calls.length
    await wrapper.find('[data-testid="sort-weekly_stars"]').trigger('click')
    await flushPromises()
    expect(mockFetchRepositories.mock.calls.length).toBe(callsBefore + 1)
    expect(mockFetchRepositories.mock.calls.at(-1)?.[0]?.page).toBe(1)
    expect(mockFetchRepositories.mock.calls.at(-1)?.[0]?.sort).toBe('weekly_stars')
  })

  it('re-fetches with monthly sort', async () => {
    mockFetchRepositories.mockResolvedValue(makeResponse())
    const wrapper = await mountHome()
    vi.clearAllMocks()
    mockFetchRepositories.mockResolvedValue(makeResponse())
    await wrapper.find('[data-testid="sort-monthly_stars"]').trigger('click')
    await flushPromises()
    expect(mockFetchRepositories.mock.calls.at(-1)?.[0]?.sort).toBe('monthly_stars')
  })

  it('starts polling and shows notice after triggering refresh', async () => {
    vi.useFakeTimers()
    try {
      mockFetchRepositories.mockResolvedValue(makeResponse())
      mockFetchStats.mockResolvedValue({
        total_repositories: 1,
        positive_growth_today: 1,
        last_successful_collection_at: null,
        last_run_status: 'RUNNING',
      })
      const wrapper = await mountHome()
      mockTriggerRefresh.mockResolvedValueOnce(undefined)

      await wrapper.find('[data-testid="refresh-data"]').trigger('click')
      await flushPromises()

      expect(mockTriggerRefresh).toHaveBeenCalledOnce()
      expect(wrapper.find('[data-testid="refresh-data"]').attributes('disabled')).toBeDefined()
      expect(wrapper.find('[data-testid="refresh-notice"]').text()).toContain('采集中')
    } finally {
      vi.useRealTimers()
    }
  })

  it('reloads data when polling detects a new successful collection', async () => {
    vi.useFakeTimers()
    try {
      mockFetchRepositories.mockResolvedValue(makeResponse())
      mockFetchStats.mockResolvedValue({
        total_repositories: 1,
        positive_growth_today: 1,
        last_successful_collection_at: null,
        last_run_status: 'SUCCESS',
      })
      const wrapper = await mountHome()
      mockTriggerRefresh.mockResolvedValueOnce(undefined)
      const completed = {
        total_repositories: 1,
        positive_growth_today: 1,
        last_successful_collection_at: '2026-08-24T00:00:00Z',
        last_run_status: 'SUCCESS',
      }
      const callsBefore = mockFetchRepositories.mock.calls.length

      await wrapper.find('[data-testid="refresh-data"]').trigger('click')
      await flushPromises()
      mockFetchStats.mockResolvedValue(completed)
      await vi.advanceTimersByTimeAsync(5000)
      await flushPromises()

      expect(wrapper.find('[data-testid="refresh-notice"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="refresh-data"]').attributes('disabled')).toBeUndefined()
      expect(mockFetchRepositories.mock.calls.length).toBeGreaterThan(callsBefore)
    } finally {
      vi.useRealTimers()
    }
  })

  it('reloads rankings and shows a warning when introductions are incomplete', async () => {
    vi.useFakeTimers()
    let wrapper: Awaited<ReturnType<typeof mountHome>> | undefined
    try {
      mockFetchRepositories.mockResolvedValue(makeResponse())
      wrapper = await mountHome()
      mockTriggerRefresh.mockResolvedValueOnce(undefined)
      await wrapper.find('[data-testid="refresh-data"]').trigger('click')
      await flushPromises()
      const callsBefore = mockFetchRepositories.mock.calls.length
      mockFetchStats.mockResolvedValue({
        total_repositories: 1, positive_growth_today: 1,
        last_successful_collection_at: '2026-10-20T07:00:00Z',
        last_run_status: 'PARTIAL', last_run_id: 5,
        last_run_warning: '榜单已更新，但部分中文介绍暂不可用。',
      })
      await vi.advanceTimersByTimeAsync(5000)
      await flushPromises()
      expect(wrapper.find('[data-testid="refresh-data"]').attributes('disabled')).toBeUndefined()
      expect(wrapper.find('[data-testid="refresh-notice"]').text()).toContain('部分中文介绍暂不可用')
      expect(mockFetchRepositories.mock.calls.length).toBeGreaterThan(callsBefore)
    } finally {
      wrapper?.unmount()
      vi.useRealTimers()
    }
  })

  it('surfaces refresh errors from the API', async () => {
    mockFetchRepositories.mockResolvedValue(makeResponse())
    const wrapper = await mountHome()
    mockTriggerRefresh.mockRejectedValueOnce(
      Object.assign(new Error('Request failed with status code 429'), {
        isAxiosError: true,
        response: {
          status: 429,
          data: { code: 'REFRESH_COOLDOWN', message: '刚触发过采集，请约 25 分钟后再试。' },
        },
      }),
    )

    await wrapper.find('[data-testid="refresh-data"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="refresh-notice"]').text()).toContain('25 分钟')
    expect(wrapper.find('[data-testid="refresh-data"]').attributes('disabled')).toBeUndefined()
  })

  it('stops waiting when a new run fails before the first poll sees RUNNING', async () => {
    vi.useFakeTimers()
    let wrapper: Awaited<ReturnType<typeof mountHome>> | undefined
    try {
      mockFetchRepositories.mockResolvedValue(makeResponse())
      const previous = {
        total_repositories: 1, positive_growth_today: 1,
        last_successful_collection_at: '2026-08-10T00:00:00Z',
        last_run_status: 'FAILED', last_run_id: 3, last_run_error: null,
      }
      mockFetchStats.mockResolvedValue(previous)
      wrapper = await mountHome()
      mockTriggerRefresh.mockResolvedValueOnce(undefined)
      await wrapper.find('[data-testid="refresh-data"]').trigger('click')
      await flushPromises()
      mockFetchStats.mockResolvedValue({
        ...previous, last_run_id: 4,
        last_run_error: '连接 GitHub 超时，请检查网络或代理后重试。',
      })
      await vi.advanceTimersByTimeAsync(5000)
      await flushPromises()
      expect(wrapper.find('[data-testid="refresh-data"]').attributes('disabled')).toBeUndefined()
      expect(wrapper.find('[data-testid="refresh-notice"]').text()).toContain('连接 GitHub 超时')
    } finally {
      wrapper?.unmount()
      vi.useRealTimers()
    }
  })

  it('ignores a previous failed run while the accepted task has not appeared yet', async () => {
    vi.useFakeTimers()
    let wrapper: Awaited<ReturnType<typeof mountHome>> | undefined
    try {
      mockFetchRepositories.mockResolvedValue(makeResponse())
      const previous = {
        total_repositories: 1, positive_growth_today: 1,
        last_successful_collection_at: null, last_run_status: 'FAILED', last_run_id: 3,
      }
      mockFetchStats.mockResolvedValue(previous)
      wrapper = await mountHome()
      mockTriggerRefresh.mockResolvedValueOnce(undefined)
      await wrapper.find('[data-testid="refresh-data"]').trigger('click')
      await flushPromises()
      await vi.advanceTimersByTimeAsync(5000)
      expect(wrapper.find('[data-testid="refresh-data"]').attributes('disabled')).toBeDefined()
      mockFetchStats.mockResolvedValue({ ...previous, last_run_id: 4 })
      await vi.advanceTimersByTimeAsync(5000)
      expect(wrapper.find('[data-testid="refresh-data"]').attributes('disabled')).toBeUndefined()
    } finally {
      wrapper?.unmount()
      vi.useRealTimers()
    }
  })

  it('filters through the inline category chips and clears filters', async () => {
    mockFetchRepositories.mockResolvedValue(makeResponse())
    const wrapper = await mountHome()
    const callsBefore = mockFetchRepositories.mock.calls.length
    mockFetchRepositories.mockResolvedValue(makeResponse({ items: [], total: 0 }))
    await wrapper.find('[data-testid="inline-category-agent"]').trigger('click')
    await flushPromises()
    expect(mockFetchRepositories.mock.calls.length).toBe(callsBefore + 1)
    expect(mockFetchRepositories.mock.calls.at(-1)?.[0]?.category).toBe('AGENT')
    expect(wrapper.find('[data-testid="inline-category-agent"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.find('[data-testid="clear-filters"]').exists()).toBe(true)

    await wrapper.find('[data-testid="clear-filters"]').trigger('click')
    await flushPromises()
    expect(mockFetchRepositories.mock.calls.at(-1)?.[0]?.category).toBeUndefined()
    expect(wrapper.find('[data-testid="inline-category-all"]').attributes('aria-pressed')).toBe('true')
  })

  it('keeps the closed filter drawer inert and returns focus on Escape', async () => {
    mockFetchRepositories.mockResolvedValue(makeResponse())
    const host = document.createElement('div')
    document.body.appendChild(host)
    let wrapper: Awaited<ReturnType<typeof mountHome>> | undefined
    try {
      wrapper = await mountHome({ attachTo: host })
      const drawer = wrapper.find('.filter-drawer')
      expect(drawer.attributes('inert')).toBeDefined()
      expect(drawer.attributes('aria-hidden')).toBe('true')

      const openButton = wrapper.find('[data-testid="open-filters"]')
      await openButton.trigger('click')
      await flushPromises()
      expect(drawer.classes()).toContain('open')
      expect(drawer.attributes('inert')).toBeUndefined()
      expect(drawer.attributes('aria-hidden')).toBe('false')
      expect(document.activeElement).toBe(wrapper.find('[data-testid="close-filters"]').element)

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      await flushPromises()
      expect(drawer.classes()).not.toContain('open')
      expect(drawer.attributes('inert')).toBeDefined()
      expect(document.activeElement).toBe(openButton.element)
    } finally {
      wrapper?.unmount()
      host.remove()
    }
  })

  it('renders no external decorative images on the home view', async () => {
    mockFetchRepositories.mockResolvedValue(makeResponse())
    const wrapper = await mountHome()
    expect(wrapper.findAll('img')).toHaveLength(0)
  })

  it('tolerates language and stats failures without blocking the ranking or showing zeroes', async () => {
    mockFetchRepositories.mockResolvedValue(makeResponse())
    mockFetchLanguages.mockRejectedValue(new Error('languages 503'))
    mockFetchStats.mockRejectedValue(new Error('stats 503'))
    const wrapper = await mountHome()
    expect(wrapper.text()).toContain('agent-hub')
    expect(wrapper.find('[data-testid="repo-item"]').exists()).toBe(true)
    const statValues = wrapper.findAll('.stat-value').map((node) => node.text())
    expect(statValues.slice(0, 3)).toEqual(['--', '--', '--'])
    expect(statValues[3]).not.toBe('0')
  })

  it('binds Escape before header data settles so the drawer can always close', async () => {
    mockFetchRepositories.mockResolvedValue(makeResponse())
    mockFetchLanguages.mockReturnValue(new Promise(() => {}))
    mockFetchStats.mockReturnValue(new Promise(() => {}))
    const host = document.createElement('div')
    document.body.appendChild(host)
    let wrapper: Awaited<ReturnType<typeof mountHome>> | undefined
    try {
      wrapper = await mountHome({ attachTo: host })
      const openButton = wrapper.find('[data-testid="open-filters"]')
      await openButton.trigger('click')
      await flushPromises()
      expect(wrapper.find('.filter-drawer').classes()).toContain('open')
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      await flushPromises()
      expect(wrapper.find('.filter-drawer').classes()).not.toContain('open')
      expect(document.activeElement).toBe(openButton.element)
    } finally {
      wrapper?.unmount()
      host.remove()
    }
  })

  it('sends one list request per filter or sort change when the route mirrors filters', async () => {
    mockFetchRepositories.mockResolvedValue(makeResponse())
    const wrapper = await mountHome()
    vi.clearAllMocks()
    mockFetchRepositories.mockResolvedValue(makeResponse())
    await wrapper.find('[data-testid="inline-category-agent"]').trigger('click')
    await flushPromises()
    expect(mockFetchRepositories).toHaveBeenCalledTimes(1)
    expect(mockRoute.query.category).toBe('AGENT')

    await wrapper.find('[data-testid="sort-weekly_stars"]').trigger('click')
    await flushPromises()
    expect(mockFetchRepositories).toHaveBeenCalledTimes(2)
    expect(mockRoute.query.sort).toBe('weekly_stars')
  })

  it('loads when the route query changes externally and resets the page', async () => {
    const items = Array.from({ length: 20 }, (_, index) => ({
      ...makeResponse().items[0],
      id: index + 1,
      name: `repo-${index + 1}`,
    }))
    mockFetchRepositories.mockResolvedValue(makeResponse({ items, total: 45 }))
    const wrapper = await mountHome()
    await wrapper.find('.page-button[aria-label="下一页"]').trigger('click')
    await flushPromises()
    expect(mockFetchRepositories.mock.calls.at(-1)?.[0]?.page).toBe(2)
    mockFetchRepositories.mockClear()
    mockRoute.query = { q: 'skill' }
    await flushPromises()
    expect(mockFetchRepositories).toHaveBeenCalledTimes(1)
    expect(mockFetchRepositories.mock.calls[0]?.[0]?.page).toBe(1)
    expect(mockFetchRepositories.mock.calls[0]?.[0]?.q).toBe('skill')
  })

  it('ignores stale responses so an older request cannot overwrite newer filters', async () => {
    mockFetchRepositories.mockResolvedValue(makeResponse())
    const wrapper = await mountHome()
    let resolveAgent!: (value: RepositoryListResponse) => void
    let resolveMcp!: (value: RepositoryListResponse) => void
    mockFetchRepositories
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveAgent = resolve
        }),
      )
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveMcp = resolve
        }),
      )
    await wrapper.find('[data-testid="inline-category-agent"]').trigger('click')
    await wrapper.find('[data-testid="inline-category-mcp"]').trigger('click')
    const mcpResponse = makeResponse({
      items: [{ ...makeResponse().items[0], id: 2, name: 'mcp-server-kit', categories: ['MCP'] }],
      total: 1,
    })
    resolveMcp(mcpResponse)
    await flushPromises()
    expect(wrapper.text()).toContain('mcp-server-kit')
    resolveAgent(makeResponse())
    await flushPromises()
    expect(wrapper.text()).toContain('mcp-server-kit')
    expect(wrapper.text()).not.toContain('agent-hub')
  })

  it('ignores a stale rejection after a newer request succeeds', async () => {
    mockFetchRepositories.mockResolvedValue(makeResponse())
    const wrapper = await mountHome()
    let rejectAgent!: (reason?: unknown) => void
    let resolveMcp!: (value: RepositoryListResponse) => void
    mockFetchRepositories
      .mockReturnValueOnce(
        new Promise((_resolve, reject) => {
          rejectAgent = reject
        }),
      )
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveMcp = resolve
        }),
      )
    await wrapper.find('[data-testid="inline-category-agent"]').trigger('click')
    await wrapper.find('[data-testid="inline-category-mcp"]').trigger('click')
    resolveMcp(
      makeResponse({
        items: [{ ...makeResponse().items[0], id: 2, name: 'mcp-server-kit', categories: ['MCP'] }],
        total: 1,
      }),
    )
    await flushPromises()
    rejectAgent(new Error('late 503'))
    await flushPromises()
    expect(wrapper.find('[data-testid="error-state"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('mcp-server-kit')
  })

  it('clears stale growth and signals when a request fails', async () => {
    mockFetchRepositories.mockResolvedValueOnce(makeResponse())
    const wrapper = await mountHome()
    expect(wrapper.find('.signals-section').exists()).toBe(true)
    expect(wrapper.find('.movers-section').exists()).toBe(true)
    mockFetchRepositories.mockRejectedValueOnce(new Error('503'))
    await wrapper.find('[data-testid="inline-category-agent"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="error-state"]').exists()).toBe(true)
    expect(wrapper.find('.signals-section').exists()).toBe(false)
    expect(wrapper.find('.movers-section').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('agent-hub')
  })

  it('scrolls to the board heading and focuses it after changing page', async () => {
    const items = Array.from({ length: 20 }, (_, index) => ({
      ...makeResponse().items[0],
      id: index + 1,
      name: `repo-${index + 1}`,
    }))
    mockFetchRepositories.mockResolvedValue(makeResponse({ items, total: 45 }))
    const host = document.createElement('div')
    document.body.appendChild(host)
    let wrapper: Awaited<ReturnType<typeof mountHome>> | undefined
    try {
      wrapper = await mountHome({ attachTo: host })
      const board = wrapper.find('#trending').element as HTMLElement
      const scrollIntoView = vi.fn()
      Object.defineProperty(board, 'scrollIntoView', { value: scrollIntoView, configurable: true })
      await wrapper.find('.page-button[aria-label="下一页"]').trigger('click')
      await flushPromises()
      expect(scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ block: 'start' }))
      expect(document.activeElement).toBe(wrapper.find('#trending-title').element)
    } finally {
      wrapper?.unmount()
      host.remove()
    }
  })

  it('keeps the header search input in sync with route query changes', async () => {
    mockRoute.query = { q: 'skill' }
    const wrapper = mount(AppHeader, {
      global: {
        plugins: [createPinia()],
        stubs: { RouterLink: { template: '<a><slot /></a>' } },
      },
    })
    await flushPromises()
    const input = wrapper.find('[data-testid="global-search"]')
    expect((input.element as HTMLInputElement).value).toBe('skill')
    mockRoute.query = {}
    await flushPromises()
    expect((input.element as HTMLInputElement).value).toBe('')
  })

  it('clearing filters keeps the header search input empty', async () => {
    mockRoute.query = { q: 'skill', category: 'AGENT' }
    mockFetchRepositories.mockResolvedValue(makeResponse())
    const pinia = createPinia()
    const header = mount(AppHeader, {
      global: { plugins: [pinia], stubs: { RouterLink: { template: '<a><slot /></a>' } } },
    })
    const home = mount(HomeView, {
      global: {
        plugins: [pinia],
        stubs: { RouterLink: { template: '<a><slot /></a>' }, RouterView: true },
      },
    })
    await flushPromises()
    expect((header.find('[data-testid="global-search"]').element as HTMLInputElement).value).toBe('skill')
    await home.find('[data-testid="clear-filters"]').trigger('click')
    await flushPromises()
    expect((header.find('[data-testid="global-search"]').element as HTMLInputElement).value).toBe('')
    expect(mockRoute.query.q).toBeUndefined()
    header.unmount()
    home.unmount()
  })

  it('renders the sparkline endpoint dot from the same computed coordinates', async () => {
    mockFetchRepositories.mockResolvedValue(
      makeResponse({
        items: [
          {
            ...makeResponse().items[0],
            trend: [
              { snapshot_date: '2026-08-01', stars_count: 1000 },
              { snapshot_date: '2026-08-02', stars_count: 1200 },
              { snapshot_date: '2026-08-03', stars_count: 1500 },
            ],
          },
        ],
      }),
    )
    const wrapper = await mountHome()
    const line = wrapper.find('.sparkline-line')
    const dot = wrapper.find('.sparkline-dot')
    const endpoint = line.attributes('d')?.split(' ').at(-1) ?? ''
    const [dx, dy] = endpoint.replace(/^[ML]/, '').split(',')
    expect(Number(dot.attributes('cx'))).toBeCloseTo(Number(dx))
    expect(Number(dot.attributes('cy'))).toBeCloseTo(Number(dy))
  })

  it('disables refresh while the trigger request is pending', async () => {
    mockFetchRepositories.mockResolvedValue(makeResponse())
    const wrapper = await mountHome()
    let resolveTrigger!: () => void
    mockTriggerRefresh.mockReturnValueOnce(new Promise<void>((resolve) => { resolveTrigger = resolve }))
    await wrapper.find('[data-testid="refresh-data"]').trigger('click')
    await flushPromises()
    const disabled = wrapper.find('[data-testid="refresh-data"]').attributes('disabled')
    resolveTrigger()
    await flushPromises()
    wrapper.unmount()
    expect(disabled).toBeDefined()
  })
})
