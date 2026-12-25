<script setup>
defineProps({
    navigation: { type: Array, default: () => [] },
    socials: { type: Array, default: () => [] },
    currentYear: { type: Number, required: true },
});
</script>

<template>
    <footer class="glass-surface border-t border-base-content/10">
        <div
            class="py-10 border-base-300 text-center text-sm text-base-content flex flex-col items-center justify-center px-14 gap-4"
        >
            <nav v-if="navigation.length || socials.length" aria-label="Footer navigation">
                <ul class="text-base-content text-sm flex gap-6 flex-row flex-wrap justify-center items-center">
                    <li v-for="item in navigation" :key="item.url">
                        <router-link
                            :to="item.url"
                            class="font-medium text-base-content hover:text-secondary transition-colors duration-200 no-underline"
                        >
                            {{ item.title }}
                        </router-link>
                    </li>
                    <li v-for="social in socials" :key="social.name">
                        <a
                            :href="social.url"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="font-medium text-base-content hover:text-secondary transition-colors duration-200 no-underline"
                        >
                            {{ social.name }}
                            <span class="sr-only">(opens in a new tab)</span>
                        </a>
                    </li>
                </ul>
            </nav>
            <p class="opacity-60">&copy; {{ currentYear }} Pocket SC2 Stats. All rights reserved.</p>
        </div>
    </footer>
</template>
