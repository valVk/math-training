<script setup lang="ts">
import type { DayStats } from '#shared/types'

const { t } = useLocale(PARENT_LOCALE)
const toast = useToast()
const route = useRoute()
const date = computed(() => String(route.params.date))

// Fetched in the browser only, like the day list: the day is cut at the parent's local midnight.
const query = computed(() => ({ date: date.value, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }))
const { data, status, refresh } = await useFetch<{ days: DayStats[] }>('/api/admin/days', { query, server: false })
usePolling(refresh)

const day = computed(() => data.value?.days[0])
const units = computed(() => ({ seconds: t('seconds'), minutes: t('minutes') }))

/** Deleting asks for a second click; it hides the day's problems from every statistic. */
const confirmingDelete = ref(false)
const deleting = ref(false)

async function deleteDay() {
  deleting.value = true
  try {
    const { deleted } = await $fetch<{ deleted: number }>('/api/admin/days/delete', { method: 'POST', body: query.value })
    toast.add({ title: `${t('dayDeleted')}: ${deleted}`, color: 'success' })
    await navigateTo('/admin/days')
  } catch (error) {
    toast.add({ title: (error as { statusMessage?: string }).statusMessage ?? String(error), color: 'error' })
  } finally {
    deleting.value = false
    confirmingDelete.value = false
  }
}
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

    <div class="flex flex-wrap items-start justify-between gap-4">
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
      <div
        v-if="day"
        class="flex flex-wrap items-center gap-2"
      >
        <template v-if="confirmingDelete">
          <span class="max-w-sm text-sm text-ink-700">{{ t('deleteDayConfirm') }}</span>
          <UButton
            color="error"
            :loading="deleting"
            :label="t('deleteDayYes')"
            @click="deleteDay"
          />
          <UButton
            color="neutral"
            variant="ghost"
            :label="t('reset')"
            @click="confirmingDelete = false"
          />
        </template>
        <UButton
          v-else
          color="error"
          variant="outline"
          icon="i-lucide-trash-2"
          :label="t('deleteDay')"
          @click="confirmingDelete = true"
        />
      </div>
    </div>

    <TypeStatsTable
      :rows="day ? [...day.types, day.total] : []"
      :loading="!data && status !== 'error'"
    />
    <QuestionLegend class="text-sm text-ink-600" />
  </div>
</template>
