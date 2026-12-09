<script setup lang="ts">
/**
 * The wrong numbers of one answer as clickable chips: a click marks a number as the child's typo
 * (struck through, no longer a try or a mistake), a click on a typo takes that back.
 */
const props = defineProps<{
  attemptId: number
  answerIndex: number
  wrongValues: number[]
  typos: number[]
}>()
const emit = defineEmits<{ changed: [] }>()

const { t } = useLocale(PARENT_LOCALE)
const toast = useToast()
const busy = ref(false)

async function toggle(index: number, value: number, typo: boolean) {
  if (busy.value) {
    return
  }
  busy.value = true
  try {
    await $fetch(`/api/admin/attempts/${props.attemptId}/typo`, {
      method: 'POST',
      body: { answerIndex: props.answerIndex, index, value, typo }
    })
    emit('changed')
  } catch (error) {
    toast.add({ title: (error as { statusMessage?: string }).statusMessage ?? String(error), color: 'error' })
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <span
    v-if="wrongValues.length || typos.length"
    class="inline-flex flex-wrap items-center gap-1"
  >
    <span
      v-if="wrongValues.length"
      class="text-brick-700"
    >{{ t('wrongTyped') }}:</span>
    <button
      v-for="(value, index) in wrongValues"
      :key="`w${index}`"
      type="button"
      class="rounded border border-brick-200 bg-brick-50 px-1.5 font-mono tabular text-brick-800 hover:border-brick-400 disabled:opacity-50"
      :title="t('markTypo')"
      :disabled="busy"
      @click="toggle(index, value, true)"
    >
      {{ value }}
    </button>
    <span
      v-if="typos.length"
      class="ml-1 text-ink-500"
    >{{ t('typos') }}:</span>
    <button
      v-for="(value, index) in typos"
      :key="`t${index}`"
      type="button"
      class="rounded border border-ink-200 px-1.5 font-mono tabular text-ink-400 line-through hover:border-ink-400 disabled:opacity-50"
      :title="t('unmarkTypo')"
      :disabled="busy"
      @click="toggle(index, value, false)"
    >
      {{ value }}
    </button>
  </span>
</template>
