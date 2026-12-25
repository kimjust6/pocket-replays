<script setup>
import { computed, ref } from 'vue';

const props = defineProps({
    points: { type: Array, default: () => [] }, // [{ label: string, value: number }]
    seriesLabel: { type: String, default: 'Value' },
    height: { type: Number, default: 210 },
});

const hoveredIndex = ref(null);

const width = 420;
const padLeft = 46;
const padRight = 18;
const padTop = 18;
const padBottom = 52;
const plotW = width - padLeft - padRight;
const plotH = computed(() => props.height - padTop - padBottom);

const yBounds = computed(() => {
    const vals = props.points.map((p) => Number(p.value) || 0);
    if (vals.length === 0) return { min: 0, max: 10, ticks: [0, 2, 4, 6, 8, 10] };
    let min = Math.min(...vals);
    let max = Math.max(...vals);
    if (min === max) {
        min = Math.max(0, min - 1);
        max = max + 1;
    } else {
        const pad = (max - min) * 0.12;
        min = Math.max(0, Math.floor((min - pad) * 10) / 10);
        max = Math.ceil((max + pad) * 10) / 10;
    }
    const steps = 5;
    const stepVal = (max - min) / steps;
    const ticks = Array.from({ length: steps + 1 }, (_, i) => {
        const v = min + stepVal * i;
        return Number.isInteger(v) ? v : Math.round(v * 10) / 10;
    });
    return { min, max, ticks };
});

const coords = computed(() => {
    const pts = props.points;
    if (pts.length === 0) return [];
    const { min, max } = yBounds.value;
    const span = max - min || 1;
    return pts.map((p, idx) => {
        const x = pts.length === 1 ? padLeft + plotW / 2 : padLeft + (idx / (pts.length - 1)) * plotW;
        const y = padTop + plotH.value - ((Number(p.value) - min) / span) * plotH.value;
        return { x, y, label: p.label, value: p.value };
    });
});

function buildSmoothPath(pts) {
    if (pts.length === 0) return '';
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        const cx = (p0.x + p1.x) / 2;
        d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
    }
    return d;
}

const linePath = computed(() => buildSmoothPath(coords.value));

function yForTick(val) {
    const { min, max } = yBounds.value;
    const span = max - min || 1;
    return padTop + plotH.value - ((val - min) / span) * plotH.value;
}
</script>

<template>
    <div class="w-full select-none">
        <div v-if="points.length === 0" class="flex h-48 items-center justify-center text-sm text-base-content/50">
            No data for selected filters
        </div>
        <div v-else class="relative">
            <svg :viewBox="`0 0 ${width} ${height}`" class="w-full h-auto overflow-visible">
                <!-- Horizontal Gridlines & Y Ticks -->
                <g v-for="tick in yBounds.ticks" :key="tick">
                    <line
                        :x1="padLeft"
                        :x2="width - padRight"
                        :y1="yForTick(tick)"
                        :y2="yForTick(tick)"
                        class="stroke-base-content/15"
                        stroke-width="1"
                    />
                    <text
                        :x="padLeft - 8"
                        :y="yForTick(tick) + 3.5"
                        text-anchor="end"
                        class="fill-base-content/60 text-[10px]"
                    >
                        {{ tick }}
                    </text>
                </g>

                <!-- X Axis Labels -->
                <g v-for="(pt, idx) in coords" :key="pt.label + idx">
                    <text
                        :x="pt.x"
                        :y="height - padBottom + 14"
                        text-anchor="end"
                        :transform="`rotate(-35 ${pt.x} ${height - padBottom + 14})`"
                        class="fill-base-content/60 text-[10px]"
                    >
                        {{ pt.label }}
                    </text>
                </g>

                <!-- Smooth Line -->
                <path
                    :d="linePath"
                    fill="none"
                    stroke="#4fd1c5"
                    stroke-width="2.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                />

                <!-- Interactive Points -->
                <g v-for="(pt, idx) in coords" :key="'dot-' + idx">
                    <circle
                        :cx="pt.x"
                        :cy="pt.y"
                        :r="hoveredIndex === idx ? 5 : 3"
                        fill="#4fd1c5"
                        class="cursor-pointer transition-all"
                        @mouseenter="hoveredIndex = idx"
                        @mouseleave="hoveredIndex = null"
                    />
                </g>

                <!-- Hover Tooltip -->
                <g v-if="hoveredIndex !== null && coords[hoveredIndex]">
                    <rect
                        :x="Math.min(width - 110, Math.max(padLeft, coords[hoveredIndex].x - 48))"
                        :y="Math.max(2, coords[hoveredIndex].y - 32)"
                        width="96"
                        height="24"
                        rx="4"
                        class="fill-base-300 stroke-base-content/20"
                    />
                    <text
                        :x="Math.min(width - 62, Math.max(padLeft + 48, coords[hoveredIndex].x))"
                        :y="Math.max(17, coords[hoveredIndex].y - 17)"
                        text-anchor="middle"
                        class="fill-base-content text-[10px] font-semibold"
                    >
                        {{ coords[hoveredIndex].label }}: {{ coords[hoveredIndex].value }}
                    </text>
                </g>
            </svg>

            <!-- Legend -->
            <div class="mt-1 flex items-center justify-center gap-2 text-xs text-base-content/75">
                <span class="inline-block h-2.5 w-2.5 rounded-full bg-[#4fd1c5]"></span>
                <span>{{ seriesLabel }}</span>
            </div>
        </div>
    </div>
</template>
