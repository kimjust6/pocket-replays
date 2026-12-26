<script setup>
defineProps({
    matchups: { type: Array, default: () => [] },
    wins: { type: Number, default: 0 },
    losses: { type: Number, default: 0 },
    winRate: { type: Number, default: 0 },
    showTotal: { type: Boolean, default: true },
})
</script>

<template>
    <div class="overflow-x-auto flex-1">
        <table class="table table-xs w-full">
            <thead>
                <tr
                    class="text-base-content/60 border-b border-base-content/10"
                >
                    <th>Matchup</th>
                    <th class="text-right">Record</th>
                    <th class="text-right">Win rate</th>
                </tr>
            </thead>
            <tbody>
                <tr
                    v-for="m in matchups"
                    :key="m.matchup"
                    :class="{ 'bg-error/5': m.winRate < 50 }"
                >
                    <td class="font-medium text-accent">{{ m.matchup }}</td>
                    <td class="text-right">{{ m.wins }}–{{ m.losses }}</td>
                    <td
                        class="text-right font-medium"
                        :class="m.winRate >= 50 ? 'text-success' : 'text-error'"
                    >
                        {{ m.winRate }}%
                    </td>
                </tr>
                <tr
                    v-if="showTotal"
                    class="font-semibold border-t border-base-content/10"
                >
                    <td>Total</td>
                    <td class="text-right">{{ wins }}–{{ losses }}</td>
                    <td
                        class="text-right"
                        :class="winRate >= 50 ? 'text-success' : 'text-error'"
                    >
                        {{ winRate }}%
                    </td>
                </tr>
            </tbody>
        </table>
    </div>
</template>
