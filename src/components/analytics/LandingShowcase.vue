<script setup>
defineProps({
    replays: { type: Array, default: () => [] },
    loading: { type: Boolean, default: false },
})

const emit = defineEmits(['explore-demo', 'inspect'])

const FEATURES = [
    {
        title: 'Background Replay Parsing',
        description:
            'Drop .SC2Replay files (WoL, HotS, LotV) and process them off the main thread in a dedicated Web Worker.',
    },
    {
        title: 'Economy & Money Queued',
        description:
            'Track collection rates, unspent resources, Spending Quotient, and resources sitting in production queues.',
    },
    {
        title: 'Build Orders & Hero Units',
        description:
            'Review chronological build orders, unit spell usage, spawn positions, and each player’s highest-kill unit.',
    },
    {
        title: 'Matchup, Map & Calendar Trends',
        description:
            'Analyze win rates by matchup, map, opponent, division, game length, and Month/Year activity calendars.',
    },
]
</script>

<template>
    <div class="mx-auto max-w-6xl px-4 py-8 space-y-8">
        <!-- Hero -->
        <section
            class="glass-card rounded-2xl p-6 sm:p-10 shadow-xl space-y-5"
        >
            <div
                class="inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-xs font-semibold text-accent"
            >
                StarCraft II Replay Analytics
            </div>
            <h1
                class="text-3xl sm:text-4xl font-bold tracking-tight text-base-content max-w-3xl leading-tight"
            >
                Turn every <span class="text-accent">.SC2Replay</span> into
                clear, actionable match insights.
            </h1>
            <p
                class="text-sm sm:text-base text-base-content/75 max-w-2xl leading-relaxed"
            >
                SC2 Replay Vault parses StarCraft II replays directly in your
                browser—giving you Spending Quotient, economy and army
                timelines, build orders, hero unit breakdowns, and long-term
                ladder trends.
            </p>
            <div class="flex flex-wrap items-center gap-3 pt-1">
                <router-link
                    to="/register"
                    class="btn btn-primary btn-sm sm:btn-md no-underline"
                >
                    Create Free Account
                </router-link>
                <router-link
                    to="/login"
                    class="btn btn-outline btn-sm sm:btn-md border-secondary/40 hover:border-secondary no-underline"
                >
                    Log In
                </router-link>
                <button
                    type="button"
                    class="btn btn-ghost btn-sm sm:btn-md border border-secondary/25 hover:border-secondary/60"
                    @click="emit('explore-demo')"
                >
                    Explore Demo Dashboard &rarr;
                </button>
            </div>
        </section>

        <!-- Feature Highlights -->
        <section class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <article
                v-for="feat in FEATURES"
                :key="feat.title"
                class="glass-card rounded-xl p-5 space-y-2 blog-card-transition"
            >
                <h2 class="text-sm font-bold text-primary dark:text-secondary">
                    {{ feat.title }}
                </h2>
                <p class="text-xs text-base-content/75 leading-relaxed">
                    {{ feat.description }}
                </p>
            </article>
        </section>

        <!-- Recent / Featured Games -->
        <section
            class="glass-panel rounded-xl overflow-hidden"
        >
            <div
                class="flex flex-wrap items-center justify-between gap-2 border-b border-secondary/20 px-4 py-3 bg-base-300/60"
            >
                <div>
                    <h2 class="text-sm font-bold text-base-content">
                        Recent Games
                    </h2>
                    <p class="text-xs text-base-content/60">
                        Click any match to inspect timelines, build orders, and
                        hero units
                    </p>
                </div>
                <div v-if="loading" class="skeleton h-3 w-20"></div>
            </div>

            <div class="overflow-x-auto">
                <table class="table table-sm w-full">
                    <thead>
                        <tr
                            class="text-base-content/70 border-b border-base-content/10"
                        >
                            <th>Map</th>
                            <th>Players</th>
                            <th>Format</th>
                            <th>Length</th>
                            <th>Patch</th>
                            <th></th>
                        </tr>
                    </thead>
                    <tbody>
                        <template v-if="loading && replays.length === 0">
                            <tr v-for="n in 3" :key="'sk-' + n">
                                <td><div class="skeleton h-4 w-32"></div></td>
                                <td><div class="skeleton h-4 w-48"></div></td>
                                <td><div class="skeleton h-4 w-24"></div></td>
                                <td><div class="skeleton h-4 w-12"></div></td>
                                <td><div class="skeleton h-4 w-16"></div></td>
                                <td>
                                    <div
                                        class="skeleton h-6 w-20 ml-auto"
                                    ></div>
                                </td>
                            </tr>
                        </template>
                        <tr v-else-if="replays.length === 0">
                            <td
                                colspan="6"
                                class="text-center text-base-content/55 py-6"
                            >
                                No recent games available.
                            </td>
                        </tr>
                        <tr
                            v-for="r in replays"
                            :key="r.id"
                            class="hover:bg-base-content/5"
                        >
                            <td class="font-semibold text-base-content">
                                {{ r.mapName }}
                            </td>
                            <td class="text-xs">
                                <span
                                    v-for="(p, idx) in r.players"
                                    :key="p.pid ?? idx"
                                >
                                    <span
                                        v-if="idx > 0"
                                        class="mx-1 text-base-content/45"
                                        >vs</span
                                    >
                                    <span
                                        class="badge badge-ghost badge-xs font-mono mr-1"
                                        >{{ p.raceShort }}</span
                                    >
                                    <span class="font-medium">{{
                                        p.name
                                    }}</span>
                                </span>
                            </td>
                            <td class="text-xs text-base-content/75">
                                {{ r.gameType }} &middot; {{ r.category }}
                            </td>
                            <td class="font-mono text-xs tabular-nums">
                                {{ r.lengthText }}
                            </td>
                            <td class="font-mono text-xs text-base-content/70">
                                {{ r.releaseString || '—' }}
                            </td>
                            <td class="text-right">
                                <button
                                    type="button"
                                    class="btn btn-ghost btn-xs text-primary dark:text-secondary hover:bg-primary/10"
                                    @click="emit('inspect', r)"
                                >
                                    Inspect &rarr;
                                </button>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </section>
    </div>
</template>
