<script setup lang="ts">
import { Moon, Search, Sun } from 'lucide-vue-next'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { usePreferencesStore } from '@/stores/preferences'

const preferences = usePreferencesStore()
const route = useRoute()
const router = useRouter()

const isDark = computed(() => preferences.theme === 'dark')
const searchText = ref(typeof route.query.q === 'string' ? route.query.q : '')
const scrolled = ref(false)

let searchTimer: ReturnType<typeof setTimeout> | null = null

watch(
  () => route.query.q,
  (value) => {
    if (searchTimer) {
      clearTimeout(searchTimer)
      searchTimer = null
    }
    searchText.value = typeof value === 'string' ? value : ''
  },
)

function toggleTheme() {
  preferences.setTheme(isDark.value ? 'light' : 'dark')
}

function onSearchInput() {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    const query = { ...route.query }
    if (searchText.value) {
      query.q = searchText.value
    } else {
      delete query.q
    }
    if (route.name !== 'home') {
      void router.push({ name: 'home', query })
    } else {
      void router.replace({ query })
    }
  }, 300)
}

function onScroll() {
  scrolled.value = window.scrollY > 8
}

onMounted(() => {
  window.addEventListener('scroll', onScroll, { passive: true })
  onScroll()
})

onUnmounted(() => {
  window.removeEventListener('scroll', onScroll)
  if (searchTimer) clearTimeout(searchTimer)
})
</script>

<template>
  <header class="site-nav" :class="{ 'is-scrolled': scrolled }">
    <div class="site-nav-inner">
      <RouterLink to="/" class="brand" aria-label="Skill Finder 首页">
        <span class="brand-glyph" aria-hidden="true">
          <i></i><i></i><i></i><i></i><i></i>
        </span>
        <span class="brand-name">Skill Finder</span>
      </RouterLink>

      <nav class="primary-nav" aria-label="主导航">
        <RouterLink to="/" class="nav-link">榜单</RouterLink>
        <RouterLink to="/last30days" class="nav-link">近 30 天最热</RouterLink>
        <RouterLink to="/daily-reports" class="nav-link">制作操作台</RouterLink>
      </nav>

      <div class="search-box">
        <Search :size="15" class="search-icon" aria-hidden="true" />
        <input
          v-model="searchText"
          type="search"
          class="search-input"
          placeholder="搜索仓库"
          aria-label="搜索仓库"
          data-testid="global-search"
          @input="onSearchInput"
        />
      </div>

      <div class="model-picker" data-model-picker data-model-scope="skill-finder"></div>

      <button
        class="theme-toggle"
        type="button"
        :aria-label="isDark ? '切换到亮色主题' : '切换到暗色主题'"
        :title="isDark ? '切换到亮色主题' : '切换到暗色主题'"
        data-testid="theme-toggle"
        @click="toggleTheme"
      >
        <Sun v-if="isDark" :size="16" aria-hidden="true" />
        <Moon v-else :size="16" aria-hidden="true" />
      </button>
    </div>
  </header>
</template>

<style scoped>
.site-nav {
  position: sticky;
  top: 0;
  z-index: 60;
  width: 100%;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-header);
  backdrop-filter: blur(14px) saturate(130%);
  -webkit-backdrop-filter: blur(14px) saturate(130%);
  transition: border-color 200ms ease, box-shadow 200ms ease;
}

.site-nav.is-scrolled {
  border-bottom-color: var(--color-border-strong);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.14);
}

.site-nav-inner {
  display: flex;
  align-items: center;
  gap: 18px;
  width: min(1240px, calc(100% - 48px));
  min-height: 60px;
  margin: 0 auto;
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  flex: 0 0 auto;
  font-size: 15px;
  font-weight: 800;
  letter-spacing: -0.01em;
  color: var(--color-text-primary);
}

.brand-glyph {
  display: inline-flex;
  align-items: flex-end;
  gap: 2px;
  height: 16px;
}

.brand-glyph i {
  display: block;
  width: 2px;
  border-radius: 1px;
  background: var(--color-accent);
}

.brand-glyph i:nth-child(1) {
  height: 5px;
}

.brand-glyph i:nth-child(2) {
  height: 10px;
}

.brand-glyph i:nth-child(3) {
  height: 16px;
}

.brand-glyph i:nth-child(4) {
  height: 12px;
}

.brand-glyph i:nth-child(5) {
  height: 7px;
}

.primary-nav {
  display: flex;
  align-items: center;
  gap: 2px;
  flex: 0 0 auto;
}

.nav-link {
  position: relative;
  display: inline-flex;
  align-items: center;
  min-height: 38px;
  padding: 0 12px;
  border-radius: 8px;
  color: var(--color-text-secondary);
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  transition: color 160ms ease, background 160ms ease;
}

.nav-link:hover {
  color: var(--color-text-primary);
  background: var(--surface-glass);
}

.nav-link.router-link-active {
  color: var(--color-text-primary);
}

.nav-link.router-link-active::after {
  content: '';
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 4px;
  height: 2px;
  border-radius: 1px;
  background: var(--color-accent);
}

.search-box {
  position: relative;
  flex: 1 1 auto;
  min-width: 0;
  max-width: 320px;
  margin-left: auto;
}

.search-icon {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--color-text-muted);
  pointer-events: none;
}

.search-input {
  width: 100%;
  min-height: 38px;
  padding: 0 12px 0 34px;
  border: 1px solid var(--color-border);
  border-radius: 9px;
  background: var(--surface-glass);
  color: var(--color-text-primary);
  font-size: 13px;
  transition: border-color 160ms ease, background 160ms ease;
}

.search-input::placeholder {
  color: var(--color-text-muted);
}

.search-input:hover {
  border-color: var(--color-border-strong);
}

.search-input:focus {
  outline: none;
  border-color: var(--color-accent);
  background: var(--color-canvas);
  box-shadow: 0 0 0 2px var(--color-focus-ring);
}

.model-picker {
  display: flex;
  align-items: center;
  flex: 0 1 auto;
  min-width: 0;
  max-width: 200px;
}

.theme-toggle {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border: 1px solid var(--color-border);
  border-radius: 9px;
  background: transparent;
  color: var(--color-text-primary);
  transition: border-color 160ms ease, background 160ms ease;
}

.theme-toggle:hover {
  border-color: var(--color-accent);
  background: var(--surface-glass);
}

@media (max-width: 860px) {
  .site-nav {
    position: relative;
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }

  .site-nav-inner {
    flex-wrap: wrap;
    row-gap: 10px;
    column-gap: 10px;
    width: calc(100% - 32px);
    padding: 12px 0;
  }

  .brand {
    order: 1;
  }

  .model-picker {
    order: 2;
    flex: 0 1 auto;
    max-width: min(48vw, 190px);
    margin-left: auto;
  }

  .theme-toggle {
    order: 3;
  }

  .search-box {
    order: 4;
    flex: 1 1 100%;
    max-width: none;
    margin-left: 0;
  }

  .primary-nav {
    order: 5;
    flex: 1 1 100%;
    gap: 4px;
    padding: 3px;
    border: 1px solid var(--color-border);
    border-radius: 10px;
    background: var(--surface-glass);
  }

  .nav-link {
    flex: 1 1 0;
    justify-content: center;
    min-height: 36px;
    padding: 0 6px;
    font-size: 12.5px;
  }

  .nav-link.router-link-active {
    background: var(--color-accent-emphasis);
    color: var(--color-accent-ink);
  }

  .nav-link.router-link-active::after {
    display: none;
  }
}
</style>
