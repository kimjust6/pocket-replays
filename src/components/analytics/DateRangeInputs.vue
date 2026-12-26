<script setup>
const props = defineProps({
    startDate: { type: String, default: '' },
    endDate: { type: String, default: '' },
    size: { type: String, default: 'xs' }, // 'xs' | 'sm'
    showClear: { type: Boolean, default: true },
    startLabel: { type: String, default: 'Start date' },
    endLabel: { type: String, default: 'End date' },
})

const emit = defineEmits([
    'update:startDate',
    'update:endDate',
    'apply',
    'clear',
])

const ISO_DAY_RE = /^\d{4}-\d{2}-\d{2}$/

function onInput(which, event) {
    const val = String(event?.target?.value ?? '').trim()
    emit(which === 'start' ? 'update:startDate' : 'update:endDate', val)
}

function onBlur(which, event) {
    const val = String(event?.target?.value ?? '').trim()
    if (val && !ISO_DAY_RE.test(val)) {
        emit(which === 'start' ? 'update:startDate' : 'update:endDate', '')
        if (event?.target) event.target.value = ''
    }
}

function handleClear() {
    emit('update:startDate', '')
    emit('update:endDate', '')
    emit('clear')
}
</script>

<template>
    <div class="inline-flex flex-wrap items-center gap-1">
        <label class="flex items-center text-base-content/70">
            <span class="sr-only">{{ startLabel }}</span>
            <input
                type="text"
                inputmode="numeric"
                maxlength="10"
                placeholder="YYYY-MM-DD"
                :aria-label="startLabel"
                :value="startDate"
                class="input input-bordered font-mono w-[108px]"
                :class="
                    size === 'sm' ? 'input-sm text-xs' : 'input-xs text-[11px]'
                "
                @input="onInput('start', $event)"
                @blur="onBlur('start', $event)"
                @keydown.enter.prevent="emit('apply')"
            />
        </label>
        <span class="text-base-content/45 text-xs" aria-hidden="true"
            >&rarr;</span
        >
        <label class="flex items-center text-base-content/70">
            <span class="sr-only">{{ endLabel }}</span>
            <input
                type="text"
                inputmode="numeric"
                maxlength="10"
                placeholder="YYYY-MM-DD"
                :aria-label="endLabel"
                :value="endDate"
                class="input input-bordered font-mono w-[108px]"
                :class="
                    size === 'sm' ? 'input-sm text-xs' : 'input-xs text-[11px]'
                "
                @input="onInput('end', $event)"
                @blur="onBlur('end', $event)"
                @keydown.enter.prevent="emit('apply')"
            />
        </label>
        <button
            v-if="showClear && (startDate || endDate)"
            type="button"
            class="btn btn-ghost btn-xs text-base-content/60 hover:text-error"
            title="Clear date range"
            @click="handleClear"
        >
            Clear
        </button>
    </div>
</template>
