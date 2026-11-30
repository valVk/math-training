<script setup lang="ts">
/** Colour key for the question bar in `TypeStatsTable`. */
const { t } = useLocale(PARENT_LOCALE)
</script>

<template>
  <p class="flex flex-wrap items-center gap-x-4 gap-y-1">
    <span>{{ t('colQuestions') }}:</span>
    <span
      v-for="part in QUESTION_PARTS"
      :key="part.key"
      class="flex items-center gap-1.5"
    >
      <span
        class="size-2.5 rounded-sm"
        :class="part.color"
      />
      {{ t(part.label) }}
    </span>
    <span class="text-ink-500">{{ t('fewQuestions') }}</span>
  </p>
</template>
