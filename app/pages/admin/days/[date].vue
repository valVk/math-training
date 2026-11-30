<script setup lang="ts">
import type { DayStats } from '#shared/types'

const { t } = useLocale(PARENT_LOCALE)
const route = useRoute()
const date = computed(() => String(route.params.date))

// Fetched in the browser only, like the day list: the day is cut at the parent's local midnight.
const query = computed(() => ({ date: date.value, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }))
const { data, status, refresh } = await useFetch<{ days: DayStats[] }>('/api/admin/days', { query, server: false })
usePolling(refresh)

const day = computed(() => data.value?.days[0])
const units = computed(() => ({ seconds: t('seconds'), minutes: t('minutes') }))
</script>

<template>
  <div class="space-y-6">
    <NuxtLink
      to="/admin/days"
      class="inline-flex items-center gap-1 text-sm text-ink-600 hover:text-ink-900"
    >
      <UIcon
        name="i-lucide-arrow-left"
        class="size-4"
      />
      {{ t('daysTitle') }}
    </NuxtLink>

    <div>
      <h1 class="font-display text-3xl first-letter:uppercase">
        {{ dayTitle(date) }}
      </h1>
      <p
        v-if="day"
        class="mt-1 text-ink-600"
      >
        {{ t('colAttempts') }}: <span class="tabular">{{ day.total.attempts }}</span>
        · {{ t('dayActive') }}: <span class="tabular">{{ formatDuration(day.activeMs, units) }}</span>
      </p>
    </div>

    <TypeStatsTable
      :rows="day ? [...day.types, day.total] : []"
      :loading="!data && status !== 'error'"
    />
    <QuestionLegend class="text-sm text-ink-600" />
  </div>
</template>
