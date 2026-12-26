<script setup lang="ts">
import { computed } from 'vue'

import type { TrendPoint } from '@/types/api'

const props = defineProps<{
  points: TrendPoint[]
}>()

const WIDTH = 96
const HEIGHT = 28
const PAD = 2

const chart = computed(() => {
  if (props.points.length === 0) {
    return { path: '', cx: PAD, cy: HEIGHT / 2, hasData: false }
  }
  const values = props.points.map((p) => p.stars_count)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const stepX = (WIDTH - PAD * 2) / (values.length - 1 || 1)
  const coords = values.map((value, i) => ({
    x: PAD + i * stepX,
    y: HEIGHT - PAD - ((value - min) / span) * (HEIGHT - PAD * 2),
  }))
  const last = coords[coords.length - 1]
  return {
    path: coords
      .map((point, i) => `${i === 0 ? 'M' : 'L'}${point.x.toFixed(1)},${point.y.toFixed(1)}`)
      .join(' '),
    cx: last.x,
    cy: last.y,
    hasData: true,
  }
})

const description = computed(() => {
  if (!chart.value.hasData) return ''
  const first = props.points[0]
  const last = props.points[props.points.length - 1]
  return `${props.points.length} 个快照点，从 ${first.stars_count} 到 ${last.stars_count}`
})
</script>

<template>
  <svg
    class="sparkline"
    :width="WIDTH"
    :height="HEIGHT"
    viewBox="0 0 96 28"
    role="img"
    aria-label="30 天 Star 迷你趋势线"
  >
    <title>30 天 Star 趋势</title>
    <desc>{{ description || '暂无趋势快照' }}</desc>
    <template v-if="chart.hasData">
      <path :d="chart.path" class="sparkline-line" />
      <circle :cx="chart.cx" :cy="chart.cy" r="2.2" class="sparkline-dot" />
    </template>
  </svg>
</template>

<style scoped>
.sparkline {
  display: block;
  overflow: visible;
}

.sparkline-line {
  fill: none;
  stroke: var(--color-accent);
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.sparkline-dot {
  fill: var(--color-accent);
}
</style>
