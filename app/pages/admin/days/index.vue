<script setup lang="ts">
import type { DayStats, TypeStats } from '#shared/types'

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

/** One row per day: the day's summary row, keyed by its date. */
const rows = computed<TypeStats[]>(() => (data.value?.days ?? []).map(day => ({ ...day.total, typeKey: day.date })))

const shortDay = (row: TypeStats) => dayTitle(row.typeKey, { weekday: 'short', day: 'numeric', month: 'long' })

function openDay(row: TypeStats) {
  return navigateTo(`/admin/days/${row.typeKey}`)
}
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="font-display text-3xl">
          {{ t('daysTitle') }}
        </h1>
        <p class="mt-1 text-ink-600">
          {{ t('daysHint') }}
        </p>
      </div>
      <UFormField :label="t('period')">
        <USelect
          v-model="days"
          :items="periodItems"
          class="w-32"
        />
      </UFormField>
    </div>

    <TypeStatsTable
      :rows="rows"
      :loading="!data && status !== 'error'"
      :label-header="t('colDate')"
      :label="shortDay"
      selectable
      @select="openDay"
    />
    <QuestionLegend class="text-sm text-ink-600" />
  </div>
</template>
