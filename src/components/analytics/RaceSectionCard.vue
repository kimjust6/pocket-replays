<script setup>
defineProps({
    race: { type: String, required: true },
    subtitle: { type: String, default: '' },
    wins: { type: Number, default: 0 },
    losses: { type: Number, default: 0 },
    winRate: { type: Number, default: 0 },
})
</script>

<template>
    <section
        class="glass-surface rounded-lg border border-base-content/15 overflow-hidden"
    >
        <div
            class="flex items-center justify-between border-b border-base-content/10 px-5 py-3.5 bg-base-200/40"
        >
            <div>
                <h3 class="text-base font-bold text-base-content">
                    {{ race }}
                </h3>
                <p v-if="subtitle" class="text-xs text-base-content/60">
                    {{ subtitle }}
                </p>
            </div>
            <div class="text-right">
                <div class="text-base font-bold text-base-content">
                    {{ wins }}–{{ losses }}
                </div>
                <div class="text-xs text-base-content/70">
                    {{ winRate }}% win rate
                </div>
            </div>
        </div>

        <div class="p-4 space-y-4">
            <slot />
        </div>
    </section>
</template>
