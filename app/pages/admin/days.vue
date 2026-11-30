<script setup lang="ts">
import type { DayStats } from '#shared/types'

const { t } = useLocale(PARENT_LOCALE)

const days = ref(30)
// Fetched in the browser only: days are cut at the parent's local midnight, which needs the browser's time zone.
const query = computed(() => ({ days: days.value, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }))
const { data, status, refresh } = await useFetch<{ days: DayStats[] }>('/api/admin/days', { query, server: false })
usePolling(refresh)

const periodItems = computed(() => [
  { label: t('days7'), value: 7 },
  { label: t('days30'), value: 30 },
  { label: t('days90'), value: 90 },
  { label: t('days365'), value: 365 }
])

const units = computed(() => ({ seconds: t('seconds'), minutes: t('minutes') }))

function dayTitle(date: string) {
  // The date is already local; parse it as local midnight so the weekday does not shift.
  return new Date(`${date}T00:00:00`).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}
</script>

<template>
  <div class="space-y-8">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <h1 class="font-display text-3xl">
        {{ t('daysTitle') }}
      </h1>
      <UFormField :label="t('period')">
        <USelect
          v-model="days"
          :items="periodItems"
          class="w-32"
        />
      </UFormField>
    </div>

    <QuestionLegend class="text-sm text-ink-600" />

    <p
      v-if="status === 'success' && !data?.days.length"
      class="text-ink-600"
    >
      {{ t('noData') }}
    </p>
    <div
      v-else-if="!data"
      class="text-ink-500"
    >
      <UIcon
        name="i-lucide-loader-circle"
        class="size-5 animate-spin"
      />
    </div>

    <section
      v-for="day in data?.days"
      :key="day.date"
    >
      <h2 class="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span class="font-display text-2xl first-letter:uppercase">{{ dayTitle(day.date) }}</span>
        <span class="text-sm text-ink-600">
          {{ t('colAttempts') }}: <span class="tabular">{{ day.total.attempts }}</span>
          · {{ t('dayActive') }}: <span class="tabular">{{ formatDuration(day.activeMs, units) }}</span>
        </span>
      </h2>
      <TypeStatsTable
        class="mt-3"
        :rows="[...day.types, day.total]"
      />
    </section>
  </div>
</template>
