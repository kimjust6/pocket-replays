<script setup>
defineProps({
    title: { type: String, required: true },
    filterSummary: { type: String, default: '' },
    overall: { type: Object, required: true },
    statLabel: { type: String, default: '' },
    statValue: { type: [Number, String], default: null },
    compactRecord: { type: Boolean, default: false },
})
</script>

<template>
    <section
        class="glass-surface rounded-lg border border-base-content/15 px-5 py-4 flex flex-wrap items-center justify-between gap-4"
    >
        <div>
            <h2 class="text-xl font-bold text-base-content">{{ title }}</h2>
            <p v-if="filterSummary" class="text-xs text-base-content/60 mt-0.5">
                {{ filterSummary }}
            </p>
        </div>
        <div class="flex items-center gap-4 sm:gap-6">
            <slot name="controls" />
            <div
                v-if="
                    statLabel && statValue !== null && statValue !== undefined
                "
                class="text-right"
            >
                <div class="text-xs text-base-content/60">{{ statLabel }}</div>
                <div class="text-2xl font-bold text-base-content">
                    {{ statValue }}
                </div>
                <div v-if="compactRecord" class="text-xs text-base-content/70">
                    {{ overall.wins }}–{{ overall.losses }} ({{
                        overall.winRate
                    }}%)
                </div>
            </div>
            <div v-if="!compactRecord" class="text-right">
                <div class="text-xs text-base-content/60">Overall record</div>
                <div class="text-2xl font-bold text-base-content">
                    {{ overall.wins }}–{{ overall.losses }}
                </div>
                <div class="text-xs text-base-content/70">
                    {{ overall.winRate }}% win rate
                </div>
            </div>
        </div>
    </section>
</template>
