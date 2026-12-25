<script setup>
import { computed, ref, watch } from 'vue';
import { buildActivityCalendar } from '../../services/statsPerformance';

const props = defineProps({
    replays: { type: Array, default: () => [] },
    filters: { type: Object, default: () => ({}) },
    accountName: { type: String, default: 'ALL' },
    filterSummary: { type: String, default: '' },
});

const report = computed(() =>
    buildActivityCalendar(props.replays, props.filters, { account_name: props.accountName })
);

const selectedMonth = ref('');

watch(
    () => report.value.months,
    (months) => {
        if (months.length > 0 && !months.includes(selectedMonth.value)) {
            selectedMonth.value = months[months.length - 1];
        } else if (months.length === 0) {
            selectedMonth.value = new Date().toISOString().slice(0, 7);
        }
    },
    { immediate: true }
);

function shiftMonth(delta) {
    const [y, m] = (selectedMonth.value || new Date().toISOString().slice(0, 7)).split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
    selectedMonth.value = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

const monthLabel = computed(() => {
    const [y, m] = (selectedMonth.value || '').split('-').map(Number);
    if (!y || !m) return '';
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
    });
});

const calendarCells = computed(() => {
    const [y, m] = (selectedMonth.value || '').split('-').map(Number);
    if (!y || !m) return [];
    const firstDay = new Date(Date.UTC(y, m - 1, 1));
    const startOffset = firstDay.getUTCDay(); // 0 = Sun
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();

    const cells = [];
    for (let i = 0; i < startOffset; i++) {
        cells.push({ empty: true, key: `pad-${i}` });
    }
    for (let d = 1; d <= daysInMonth; d++) {
        const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const stat = report.value.days[iso] || null;
        cells.push({
            empty: false,
            key: iso,
            dayNum: d,
            stat,
        });
    }
    return cells;
});

function cellToneClass(stat) {
    if (!stat || stat.games === 0) return 'bg-base-100/35 border-base-content/10 text-base-content/45';
    if (stat.winRate >= 55) return 'bg-success/15 border-success/40 text-base-content';
    if (stat.winRate >= 45) return 'bg-warning/15 border-warning/40 text-base-content';
    return 'bg-error/15 border-error/40 text-base-content';
}
</script>

<template>
    <div class="space-y-4">
        <section class="glass-surface rounded-lg border border-base-content/15 px-5 py-4 flex flex-wrap items-center justify-between gap-4">
            <div>
                <h2 class="text-xl font-bold text-base-content">Activity &amp; Win-Rate Calendar</h2>
                <p v-if="filterSummary" class="text-xs text-base-content/60 mt-0.5">{{ filterSummary }}</p>
            </div>
            <div class="text-right">
                <div class="text-xs text-base-content/60">Active days</div>
                <div class="text-2xl font-bold text-base-content">{{ Object.keys(report.days).length }}</div>
                <div class="text-xs text-base-content/70">{{ report.overall.wins }}–{{ report.overall.losses }} ({{ report.overall.winRate }}%)</div>
            </div>
        </section>

        <section class="glass-surface rounded-lg border border-base-content/15 p-4 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                    <button type="button" class="btn btn-xs btn-ghost border border-base-content/15" @click="shiftMonth(-1)">
                        &larr; Prev
                    </button>
                    <span class="text-sm font-semibold min-w-[140px] text-center">{{ monthLabel }}</span>
                    <button type="button" class="btn btn-xs btn-ghost border border-base-content/15" @click="shiftMonth(1)">
                        Next &rarr;
                    </button>
                </div>
                <div class="flex items-center gap-3 text-xs text-base-content/70">
                    <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded bg-success/40 inline-block"></span> &ge;55%</span>
                    <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded bg-warning/40 inline-block"></span> 45–54%</span>
                    <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded bg-error/40 inline-block"></span> &lt;45%</span>
                </div>
            </div>

            <div class="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold uppercase tracking-wider text-base-content/60">
                <div v-for="wd in ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']" :key="wd">{{ wd }}</div>
            </div>

            <div class="grid grid-cols-7 gap-1.5">
                <div
                    v-for="cell in calendarCells"
                    :key="cell.key"
                    class="min-h-[68px] rounded-md border p-1.5 flex flex-col justify-between transition-colors"
                    :class="cell.empty ? 'border-transparent bg-transparent' : cellToneClass(cell.stat)"
                >
                    <template v-if="!cell.empty">
                        <div class="flex items-center justify-between text-xs">
                            <span class="font-semibold">{{ cell.dayNum }}</span>
                            <span v-if="cell.stat" class="font-mono text-[10px] opacity-80">{{ cell.stat.games }}g</span>
                        </div>
                        <div v-if="cell.stat" class="text-[11px] leading-tight">
                            <div class="font-bold">{{ cell.stat.wins }}-{{ cell.stat.losses }}</div>
                            <div class="opacity-75">{{ cell.stat.winRate }}%</div>
                        </div>
                    </template>
                </div>
            </div>
        </section>
    </div>
</template>
