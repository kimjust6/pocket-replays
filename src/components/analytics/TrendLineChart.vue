<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { normalizeHexColor } from '../../services/sc2Formatters'

const DEFAULT_COLORS = ['#4fd1c5', '#a3e635', '#60a5fa', '#f59e0b', '#f472b6']

const props = defineProps({
    points: { type: Array, default: () => [] }, // [{ label: string, value: number }]
    seriesLabel: { type: String, default: 'Value' },
    title: { type: String, default: '' },
    // Optional multi-series: [{ key?: string, label: string, color?: string, points: [{ label, value }] }]
    series: { type: Array, default: null },
    chartType: { type: String, default: 'line' }, // 'line' | 'bar'
    height: { type: Number, default: 220 },
    wide: { type: Boolean, default: false },
    expandable: { type: Boolean, default: true },
})

const hoveredIndex = ref(null)
const enlarged = ref(false)
const hiddenSeriesKeys = ref(new Set())

function isSeriesHidden(key) {
    return hiddenSeriesKeys.value.has(key)
}

function toggleSeries(key) {
    const next = new Set(hiddenSeriesKeys.value)
    if (next.has(key)) {
        next.delete(key)
    } else {
        const remaining = normalizedSeries.value.filter(
            (s) => s.key !== key && !next.has(s.key)
        )
        if (remaining.length === 0) {
            // Prevent hiding every series; reset to show all instead
            hiddenSeriesKeys.value = new Set()
            return
        }
        next.add(key)
    }
    hiddenSeriesKeys.value = next
}

function openEnlarged() {
    if (!props.expandable || categories.value.length === 0) return
    enlarged.value = true
}

function closeEnlarged() {
    enlarged.value = false
}

function onKeyDown(e) {
    if (e.key === 'Escape' && enlarged.value) {
        closeEnlarged()
    }
}

watch(enlarged, (open) => {
    if (typeof window === 'undefined') return
    if (open) {
        window.addEventListener('keydown', onKeyDown)
    } else {
        window.removeEventListener('keydown', onKeyDown)
    }
})

onBeforeUnmount(() => {
    if (typeof window !== 'undefined') {
        window.removeEventListener('keydown', onKeyDown)
    }
})

const width = computed(() => (props.wide ? 760 : 420))
const padLeft = 50
const padRight = 20
const padTop = 18
const padBottom = 52
const plotW = computed(() => width.value - padLeft - padRight)
const plotH = computed(() => props.height - padTop - padBottom)

function normalizeColor(raw, fallback) {
    return normalizeHexColor(raw) || fallback
}

const normalizedSeries = computed(() => {
    if (Array.isArray(props.series) && props.series.length > 0) {
        return props.series.map((s, idx) => ({
            key: s.key || `series-${idx}`,
            label: s.label || `Series ${idx + 1}`,
            color: normalizeColor(
                s.color,
                DEFAULT_COLORS[idx % DEFAULT_COLORS.length]
            ),
            points: Array.isArray(s.points) ? s.points : [],
        }))
    }
    return [
        {
            key: 'primary',
            label: props.seriesLabel,
            color: DEFAULT_COLORS[0],
            points: Array.isArray(props.points) ? props.points : [],
        },
    ]
})

const visibleSeries = computed(() => {
    const filtered = normalizedSeries.value.filter(
        (s) => !hiddenSeriesKeys.value.has(s.key)
    )
    return filtered.length > 0 ? filtered : normalizedSeries.value
})

const categories = computed(() => {
    const labels = []
    const seen = new Set()
    for (const s of normalizedSeries.value) {
        for (const p of s.points) {
            const lbl = String(p.label ?? '')
            if (!seen.has(lbl)) {
                seen.add(lbl)
                labels.push(lbl)
            }
        }
    }
    if (
        props.chartType !== 'bar' &&
        labels.length > 1 &&
        labels.every((l) => /^\d{4}-\d{2}-\d{2}/.test(l))
    ) {
        labels.sort()
    }
    return labels
})

watch(categories, () => {
    hoveredIndex.value = null
})

const yBounds = computed(() => {
    const vals = []
    for (const s of visibleSeries.value) {
        for (const p of s.points) {
            const v = Number(p.value)
            if (Number.isFinite(v)) vals.push(v)
        }
    }
    if (vals.length === 0)
        return { min: 0, max: 10, ticks: [0, 2, 4, 6, 8, 10] }

    let min =
        props.chartType === 'bar' ? Math.min(0, ...vals) : Math.min(...vals)
    let max = Math.max(...vals)

    if (min === max) {
        min =
            props.chartType === 'bar'
                ? Math.min(0, min)
                : min >= 0
                  ? Math.max(0, min - 1)
                  : min - 1
        max = max + 1
    } else {
        const pad = (max - min) * 0.12
        const rawMin = Math.floor((min - pad) * 10) / 10
        min =
            props.chartType === 'bar'
                ? Math.min(0, rawMin)
                : min >= 0
                  ? Math.max(0, rawMin)
                  : rawMin
        max = Math.ceil((max + pad) * 10) / 10
    }
    const steps = 5
    const stepVal = (max - min) / steps
    const ticks = Array.from({ length: steps + 1 }, (_, i) => {
        const v = min + stepVal * i
        return Number.isInteger(v) ? v : Math.round(v * 10) / 10
    })
    return { min, max, ticks }
})

function yForValue(val) {
    const { min, max } = yBounds.value
    const span = max - min || 1
    return padTop + plotH.value - ((Number(val) - min) / span) * plotH.value
}

function parseDateMs(label) {
    const str = String(label || '').trim()
    if (!/^\d{4}-\d{2}-\d{2}(?:$|[T\s])/.test(str)) return null
    const ms = Date.parse(str.length === 10 ? `${str}T00:00:00Z` : str)
    return Number.isFinite(ms) ? ms : null
}

const dateScale = computed(() => {
    if (props.chartType === 'bar') return null
    const cats = categories.value
    if (cats.length <= 1) return null
    const times = cats.map(parseDateMs)
    if (times.some((t) => t === null)) return null
    const min = Math.min(...times)
    const max = Math.max(...times)
    if (max <= min) return null
    return { times, min, span: max - min }
})

function xForCategory(idx) {
    const count = categories.value.length
    if (props.chartType === 'bar') {
        const slotW = plotW.value / Math.max(1, count)
        return padLeft + slotW * idx + slotW / 2
    }
    if (count <= 1) return padLeft + plotW.value / 2
    if (dateScale.value) {
        const t = dateScale.value.times[idx]
        return (
            padLeft +
            ((t - dateScale.value.min) / dateScale.value.span) * plotW.value
        )
    }
    return padLeft + (idx / (count - 1)) * plotW.value
}

const seriesCoords = computed(() => {
    const cats = categories.value
    return visibleSeries.value.map((s) => {
        const valueMap = new Map(
            s.points.map((p) => [String(p.label ?? ''), Number(p.value) || 0])
        )
        let lastVal = 0
        const coords = cats.map((lbl, idx) => {
            const hasVal = valueMap.has(lbl)
            const val = hasVal
                ? valueMap.get(lbl)
                : props.chartType === 'bar'
                  ? 0
                  : lastVal
            if (hasVal) lastVal = val
            return {
                x: xForCategory(idx),
                y: yForValue(val),
                label: lbl,
                value: val,
            }
        })
        return { ...s, coords }
    })
})

function buildSmoothPath(pts) {
    if (pts.length === 0) return ''
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`
    let d = `M ${pts[0].x} ${pts[0].y}`
    for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i]
        const p1 = pts[i + 1]
        const cx = (p0.x + p1.x) / 2
        d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`
    }
    return d
}

const barGeometry = computed(() => {
    const count = Math.max(1, categories.value.length)
    const sCount = Math.max(1, visibleSeries.value.length)
    const slotW = plotW.value / count
    const groupW = Math.min(slotW * 0.72, sCount * 42)
    const barW = Math.max(
        10,
        Math.min(38, (groupW - (sCount - 1) * 4) / sCount)
    )
    const totalGroupW = sCount * barW + (sCount - 1) * 4
    const baselineY = yForValue(
        Math.max(yBounds.value.min, Math.min(yBounds.value.max, 0))
    )
    return { barW, totalGroupW, baselineY }
})

const xAxisTicks = computed(() => {
    const cats = categories.value
    if (cats.length === 0) return []

    if (dateScale.value) {
        const { min, span } = dateScale.value
        const targetCount = props.wide ? 8 : 6
        const ticks = []
        const seenLabels = new Set()
        const minGapPx = 36
        let lastX = -Infinity

        for (let i = 0; i < targetCount; i++) {
            const ratio = targetCount === 1 ? 0.5 : i / (targetCount - 1)
            const ms = min + span * ratio
            const label = new Date(ms).toISOString().slice(0, 10)
            const x = padLeft + ratio * plotW.value
            if (seenLabels.has(label) || x - lastX < minGapPx) continue
            seenLabels.add(label)
            lastX = x
            ticks.push({ key: `dt-${i}-${label}`, label, x })
        }
        return ticks
    }

    const step = cats.length <= 14 ? 1 : Math.ceil(cats.length / 12)
    const minGapPx = props.chartType === 'bar' && cats.length <= 6 ? 40 : 28
    const ticks = []
    let lastX = -Infinity

    for (let idx = 0; idx < cats.length; idx++) {
        const isStep = idx % step === 0 || idx === cats.length - 1
        if (!isStep) continue
        const x = xForCategory(idx)
        if (x - lastX < minGapPx) continue
        lastX = x
        ticks.push({ key: `cat-${idx}-${cats[idx]}`, label: cats[idx], x })
    }
    return ticks
})

const densePoints = computed(() => categories.value.length > 35)

const tooltipEntries = computed(() => {
    if (hoveredIndex.value === null) return []
    return seriesCoords.value.map((s) => ({
        label: s.label,
        color: s.color,
        value: s.coords[hoveredIndex.value]?.value ?? 0,
    }))
})

const tooltipLeftPct = computed(() => {
    if (hoveredIndex.value === null || width.value <= 0) return 50
    const x = xForCategory(hoveredIndex.value)
    return Math.max(10, Math.min(90, (x / width.value) * 100))
})

function onSvgMouseMove(event) {
    const cats = categories.value
    if (cats.length === 0) return
    const svg = event.currentTarget
    const rect = svg?.getBoundingClientRect?.()
    if (!rect || rect.width <= 0) return
    const svgX = ((event.clientX - rect.left) / rect.width) * width.value
    if (svgX < padLeft - 8 || svgX > width.value - padRight + 8) {
        hoveredIndex.value = null
        return
    }
    let bestIdx = 0
    let bestDist = Infinity
    for (let i = 0; i < cats.length; i++) {
        const d = Math.abs(xForCategory(i) - svgX)
        if (d < bestDist) {
            bestDist = d
            bestIdx = i
        }
    }
    hoveredIndex.value = bestIdx
}
</script>

<template>
    <div class="w-full select-none">
        <div
            v-if="categories.length === 0"
            class="flex h-48 items-center justify-center text-sm text-base-content/50"
        >
            No data for selected filters
        </div>
        <div
            v-else
            class="relative group"
            :class="expandable ? 'cursor-zoom-in' : ''"
            :role="expandable ? 'button' : undefined"
            :tabindex="expandable ? 0 : undefined"
            :aria-label="
                expandable ? `Enlarge ${title || seriesLabel} chart` : undefined
            "
            :title="expandable ? 'Click to enlarge chart' : undefined"
            @click="openEnlarged"
            @keydown.enter.self.prevent="openEnlarged"
            @keydown.space.self.prevent="openEnlarged"
        >
            <button
                v-if="expandable"
                type="button"
                class="btn btn-ghost btn-xs absolute right-1 top-0 z-10 opacity-60 group-hover:opacity-100 focus:opacity-100 text-base-content/70 hover:text-primary dark:hover:text-secondary"
                aria-label="Expand chart"
                title="Expand chart"
                @click.stop="openEnlarged"
            >
                ⤢
            </button>

            <svg
                :viewBox="`0 0 ${width} ${height}`"
                class="w-full h-auto overflow-visible"
                @mousemove="onSvgMouseMove"
                @mouseleave="hoveredIndex = null"
            >
                <!-- Horizontal Gridlines & Y Ticks -->
                <g v-for="tick in yBounds.ticks" :key="tick">
                    <line
                        :x1="padLeft"
                        :x2="width - padRight"
                        :y1="yForValue(tick)"
                        :y2="yForValue(tick)"
                        class="stroke-base-content/15"
                        stroke-width="1"
                    />
                    <text
                        :x="padLeft - 8"
                        :y="yForValue(tick) + 3.5"
                        text-anchor="end"
                        class="fill-base-content/60 text-[10px]"
                    >
                        {{ tick }}
                    </text>
                </g>

                <!-- Vertical Crosshair -->
                <line
                    v-if="
                        hoveredIndex !== null &&
                        categories[hoveredIndex] !== undefined
                    "
                    :x1="xForCategory(hoveredIndex)"
                    :x2="xForCategory(hoveredIndex)"
                    :y1="padTop"
                    :y2="height - padBottom"
                    class="stroke-base-content/30"
                    stroke-width="1"
                    stroke-dasharray="3 3"
                />

                <!-- X Axis Labels -->
                <g v-for="tick in xAxisTicks" :key="tick.key">
                    <text
                        :x="tick.x"
                        :y="height - padBottom + 14"
                        :text-anchor="
                            chartType === 'bar' && categories.length <= 6
                                ? 'middle'
                                : 'end'
                        "
                        :transform="
                            chartType === 'bar' && categories.length <= 6
                                ? undefined
                                : `rotate(-35 ${tick.x} ${height - padBottom + 14})`
                        "
                        class="fill-base-content/60 text-[10px]"
                    >
                        {{ tick.label }}
                    </text>
                </g>

                <!-- Bar Chart Mode -->
                <template v-if="chartType === 'bar'">
                    <g
                        v-for="(lbl, catIdx) in categories"
                        :key="'bar-cat-' + catIdx"
                    >
                        <rect
                            v-for="(s, sIdx) in seriesCoords"
                            :key="s.key + '-' + catIdx"
                            :x="
                                xForCategory(catIdx) -
                                barGeometry.totalGroupW / 2 +
                                sIdx * (barGeometry.barW + 4)
                            "
                            :y="
                                Math.min(
                                    s.coords[catIdx].y,
                                    barGeometry.baselineY
                                )
                            "
                            :width="barGeometry.barW"
                            :height="
                                Math.max(
                                    1,
                                    Math.abs(
                                        barGeometry.baselineY -
                                            s.coords[catIdx].y
                                    )
                                )
                            "
                            :fill="s.color"
                            rx="2"
                            class="cursor-pointer transition-opacity"
                            :class="
                                hoveredIndex !== null && hoveredIndex !== catIdx
                                    ? 'opacity-60'
                                    : 'opacity-95'
                            "
                            @mouseenter="hoveredIndex = catIdx"
                            @mouseleave="hoveredIndex = null"
                        />
                    </g>
                </template>

                <!-- Line Chart Mode -->
                <template v-else>
                    <g v-for="s in seriesCoords" :key="'line-' + s.key">
                        <path
                            :d="buildSmoothPath(s.coords)"
                            fill="none"
                            :stroke="s.color"
                            stroke-width="2.5"
                            stroke-linecap="round"
                            stroke-linejoin="round"
                        />
                        <circle
                            v-for="(pt, idx) in s.coords"
                            :key="s.key + '-dot-' + idx"
                            :cx="pt.x"
                            :cy="pt.y"
                            :r="
                                hoveredIndex === idx ? 5 : densePoints ? 1.5 : 3
                            "
                            :fill="s.color"
                            :opacity="
                                densePoints && hoveredIndex !== idx ? 0.35 : 1
                            "
                            class="cursor-pointer transition-all"
                            @mouseenter="hoveredIndex = idx"
                            @mouseleave="hoveredIndex = null"
                        />
                    </g>
                </template>
            </svg>

            <!-- Auto-Sized HTML Overlay Tooltip -->
            <div
                v-if="
                    hoveredIndex !== null &&
                    categories[hoveredIndex] !== undefined
                "
                class="pointer-events-none absolute top-1 z-20 -translate-x-1/2 rounded-lg border border-base-content/20 bg-base-300/95 px-2.5 py-1.5 text-[11px] shadow-lg backdrop-blur-sm whitespace-nowrap"
                :style="{ left: `${tooltipLeftPct}%` }"
            >
                <div class="font-semibold text-base-content mb-0.5">
                    {{ categories[hoveredIndex] }}
                </div>
                <div
                    v-for="entry in tooltipEntries"
                    :key="entry.label"
                    class="flex items-center justify-between gap-3 text-base-content/85"
                >
                    <span class="inline-flex items-center gap-1.5">
                        <span
                            class="inline-block h-2 w-2 rounded-full shrink-0"
                            :style="{ backgroundColor: entry.color }"
                        ></span>
                        <span>{{ entry.label }}</span>
                    </span>
                    <span class="font-mono font-semibold text-base-content">{{
                        entry.value
                    }}</span>
                </div>
            </div>

            <!-- Interactive Legend -->
            <div
                class="mt-1 flex flex-wrap items-center justify-center gap-2 text-xs text-base-content/75"
            >
                <button
                    v-for="s in normalizedSeries"
                    :key="'leg-' + s.key"
                    type="button"
                    class="inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 transition-opacity hover:bg-base-content/10"
                    :class="
                        isSeriesHidden(s.key) ? 'opacity-40 line-through' : ''
                    "
                    :aria-pressed="!isSeriesHidden(s.key)"
                    :title="
                        normalizedSeries.length > 1
                            ? 'Click to toggle series'
                            : undefined
                    "
                    @click.stop="
                        normalizedSeries.length > 1 && toggleSeries(s.key)
                    "
                >
                    <span
                        class="inline-block h-2.5 w-2.5 rounded-full"
                        :style="{ backgroundColor: s.color }"
                    ></span>
                    <span>{{ s.label }}</span>
                </button>
            </div>
        </div>

        <!-- Enlarged Chart Modal -->
        <Teleport to="body">
            <div
                v-if="enlarged"
                class="fixed inset-0 z-50 flex items-center justify-center bg-base-300/70 dark:bg-black/70 backdrop-blur-sm p-4"
                role="dialog"
                aria-modal="true"
                :aria-label="`${title || seriesLabel} enlarged chart`"
                @click.self="closeEnlarged"
            >
                <div
                    class="glass-panel w-full max-w-6xl rounded-xl p-5 shadow-2xl space-y-3"
                >
                    <div
                        class="flex flex-wrap items-center justify-between gap-2 border-b border-base-content/10 pb-2"
                    >
                        <div class="flex flex-wrap items-center gap-2">
                            <h3
                                class="text-base font-bold text-base-content mr-1"
                            >
                                {{ title || seriesLabel }}
                            </h3>
                            <slot name="controls" />
                        </div>
                        <button
                            type="button"
                            class="btn btn-ghost btn-xs sm:btn-sm"
                            aria-label="Close enlarged chart"
                            @click="closeEnlarged"
                        >
                            Close ✕
                        </button>
                    </div>
                    <TrendLineChart
                        :points="points"
                        :series-label="seriesLabel"
                        :series="series"
                        :chart-type="chartType"
                        :height="380"
                        wide
                        :expandable="false"
                    />
                </div>
            </div>
        </Teleport>
    </div>
</template>
