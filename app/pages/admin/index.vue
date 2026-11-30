<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { AnalysisResult, AttemptStatus, QuestionStats, StatsResponse, TypeSetting, TypeStats } from '#shared/types'

const { t, pick, locale } = useLocale(PARENT_LOCALE)
const toast = useToast()

/** Number of days, or 0 for today (from local midnight). Today is the default view. */
const days = ref(0)

const query = computed(() => {
  if (days.value === 0) {
    const midnight = new Date()
    midnight.setHours(0, 0, 0, 0)
    return { since: midnight.getTime() }
  }
  return { days: days.value }
})
// Fetched in the browser only: "today" starts at the parent's local midnight, which the server
// (UTC in Docker) cannot know while rendering the page.
const { data: stats, status, refresh } = await useFetch<StatsResponse>('/api/admin/stats', { query, server: false })
usePolling(refresh)

const units = computed(() => ({ seconds: t('seconds'), minutes: t('minutes') }))
const typeTitle = (key: string) => {
  if (key === TOTAL_KEY) {
    return t('total')
  }
  const type = findProblemType(key)
  return type ? pick(type.title) : key
}

const periodItems = computed(() => [
  { label: t('today'), value: 0 },
  { label: t('days7'), value: 7 },
  { label: t('days30'), value: 30 },
  { label: t('days90'), value: 90 },
  { label: t('days365'), value: 365 }
])

const rows = computed(() => {
  const types = (stats.value?.types ?? []).filter(row => row.attempts > 0)
  return types.length && stats.value ? [...types, stats.value.total] : types
})

/** Below this many questions a topic's rates are mostly chance, so the row is dimmed (the legend says 10). */
const FEW_QUESTIONS = 10

const tableMeta = {
  class: {
    tr: (row: { original: TypeStats }) => row.original.typeKey === TOTAL_KEY
      ? 'bg-ink-100/70 font-semibold'
      : row.original.questions.questions < FEW_QUESTIONS ? 'text-ink-400' : ''
  }
}

/** The four disjoint outcomes of a question, in bar order. */
const questionParts = [
  { key: 'firstTryRate', label: 'qFirstTry', color: 'bg-moss-600' },
  { key: 'laterRate', label: 'qLater', color: 'bg-moss-300' },
  { key: 'revealedRate', label: 'qRevealed', color: 'bg-brass-400' },
  { key: 'unansweredRate', label: 'qUnanswered', color: 'bg-ink-300' }
] as const

function questionTitle(questions: QuestionStats) {
  return questionParts.map(part => `${t(part.label)}: ${formatPercent(questions[part.key])}`).join(', ')
}

const positionSummary = computed(() => (stats.value?.total.byPosition ?? [])
  .filter(position => position.questions > 0)
  .map((position, index) => `${index + 1}: ${formatPercent(position.firstTryRate)} (${position.questions})`)
  .join(' · '))

const columns = computed<TableColumn<TypeStats>[]>(() => [
  { accessorKey: 'typeKey', header: t('colType') },
  { accessorKey: 'attempts', header: t('colAttempts') },
  { accessorKey: 'firstTryRate', header: t('colFirstTry') },
  { id: 'questions', header: t('colQuestions') },
  { accessorKey: 'medianActiveMs', header: t('colMedian') },
  { accessorKey: 'avgTries', header: t('colTries') },
  { accessorKey: 'hintRate', header: t('colHint') },
  { accessorKey: 'teacherRate', header: t('colTeacher') },
  { accessorKey: 'translationRate', header: t('colTranslation') },
  { accessorKey: 'skipped', header: t('colSkipped') }
])

const statusLabel: Record<Exclude<AttemptStatus, 'open'>, Parameters<typeof t>[0]> = {
  solved: 'statusSolved',
  revealed: 'statusRevealed',
  skipped: 'statusSkipped',
  abandoned: 'statusAbandoned'
}

const analysis = ref<AnalysisResult | null>(null)
const analyzing = ref(false)

async function analyze() {
  analyzing.value = true
  try {
    analysis.value = await $fetch<AnalysisResult>('/api/admin/analyze', {
      method: 'POST',
      body: { ...query.value, locale }
    })
  } catch (error) {
    toast.add({ title: (error as { statusMessage?: string }).statusMessage ?? String(error), color: 'error' })
  } finally {
    analyzing.value = false
  }
}

async function applySuggestedOrder() {
  if (!analysis.value) {
    return
  }
  const current = await $fetch<TypeSetting[]>('/api/admin/types')
  const enabled = new Map(current.map(setting => [setting.key, setting.enabled]))
  await $fetch('/api/admin/types', {
    method: 'PUT',
    body: analysis.value.suggestedOrder.map(key => ({ key, enabled: enabled.get(key) ?? true }))
  })
  toast.add({ title: t('orderApplied'), color: 'success' })
}

/** Problem id waiting for the second click on "retire" in the recent list. */
const confirmingRetire = ref<number | null>(null)

async function retire(problemId: number) {
  try {
    await $fetch(`/api/admin/problems/${problemId}/retire`, { method: 'POST' })
    toast.add({ title: t('retired'), color: 'success' })
  } catch (error) {
    toast.add({ title: (error as { statusMessage?: string }).statusMessage ?? String(error), color: 'error' })
  } finally {
    confirmingRetire.value = null
    await refresh()
  }
}

const verdictColor = { easy: 'success', ok: 'neutral', hard: 'error' } as const
const verdictLabel = { easy: 'verdictEasy', ok: 'verdictOk', hard: 'verdictHard' } as const
</script>

<template>
  <div class="space-y-10">
    <CurrentAttemptCard @changed="refresh" />

    <section>
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 class="font-display text-3xl">
            {{ t('statsTitle') }}
          </h1>
          <p
            v-if="stats?.pendingReturns"
            class="mt-1 flex items-center gap-1.5 text-brass-700"
          >
            <UIcon
              name="i-lucide-rotate-ccw"
              class="size-4"
            />
            {{ t('pendingReturns') }}: <span class="tabular">{{ stats.pendingReturns }}</span>
          </p>
        </div>
        <div class="flex flex-wrap gap-3">
          <UFormField :label="t('period')">
            <USelect
              v-model="days"
              :items="periodItems"
              class="w-32"
            />
          </UFormField>
        </div>
      </div>

      <div class="mt-6 overflow-x-auto rounded-lg border border-ink-200 bg-ink-50/60">
        <UTable
          :data="rows"
          :columns="columns"
          :loading="!stats && status !== 'error'"
          :empty="t('noData')"
          :meta="tableMeta"
        >
          <template #typeKey-cell="{ row }">
            <span :class="row.original.typeKey === TOTAL_KEY ? 'font-semibold text-ink-900' : 'font-medium'">{{ typeTitle(row.original.typeKey) }}</span>
          </template>
          <template #firstTryRate-cell="{ row }">
            <div class="flex items-center gap-2">
              <div class="h-1.5 w-16 overflow-hidden rounded bg-ink-200">
                <div
                  class="h-full bg-moss-500"
                  :style="{ width: formatPercent(row.original.firstTryRate) }"
                />
              </div>
              <span class="tabular">{{ formatPercent(row.original.firstTryRate) }}</span>
            </div>
          </template>
          <template #questions-cell="{ row }">
            <div
              v-if="row.original.questions.questions"
              class="flex items-center gap-2"
              :title="questionTitle(row.original.questions)"
            >
              <div class="flex h-2 w-24 overflow-hidden rounded bg-ink-200">
                <div
                  v-for="part in questionParts"
                  :key="part.key"
                  :class="part.color"
                  :style="{ width: formatPercent(row.original.questions[part.key]) }"
                />
              </div>
              <span class="tabular">{{ formatPercent(row.original.questions.firstTryRate) }}</span>
              <span class="tabular text-xs text-ink-500">({{ row.original.questions.questions }})</span>
            </div>
            <span v-else>-</span>
          </template>
          <template #medianActiveMs-cell="{ row }">
            <span class="tabular">{{ formatDuration(row.original.medianActiveMs, units) }}</span>
          </template>
          <template #avgTries-cell="{ row }">
            <span class="tabular">{{ row.original.avgTries?.toFixed(1) ?? '-' }}</span>
          </template>
          <template #hintRate-cell="{ row }">
            <span class="tabular">{{ formatPercent(row.original.hintRate) }}</span>
          </template>
          <template #teacherRate-cell="{ row }">
            <span class="tabular">{{ formatPercent(row.original.teacherRate) }}</span>
          </template>
          <template #translationRate-cell="{ row }">
            <span class="tabular">{{ formatPercent(row.original.translationRate) }}</span>
          </template>
        </UTable>
      </div>

      <div
        v-if="rows.length"
        class="mt-3 space-y-1 text-sm text-ink-600"
      >
        <p class="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>{{ t('colQuestions') }}:</span>
          <span
            v-for="part in questionParts"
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
        <p v-if="positionSummary">
          {{ t('byPosition') }}: <span class="tabular">{{ positionSummary }}</span>
        </p>
      </div>
    </section>

    <section class="rounded-lg border border-ink-200 bg-ink-50/60 p-6">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 class="font-display text-2xl">
            {{ t('analysisTitle') }}
          </h2>
          <p class="mt-1 text-ink-600">
            {{ t('analysisText') }}
          </p>
        </div>
        <UButton
          icon="i-lucide-sparkles"
          :loading="analyzing"
          :label="analyzing ? t('analyzing') : t('analyze')"
          @click="analyze"
        />
      </div>

      <div
        v-if="analysis"
        class="mt-6 space-y-6"
      >
        <p class="text-lg leading-relaxed">
          {{ analysis.summary }}
        </p>

        <ul class="space-y-2">
          <li
            v-for="item in analysis.perType"
            :key="item.typeKey"
            class="flex flex-wrap items-baseline gap-2"
          >
            <UBadge
              :color="verdictColor[item.verdict]"
              variant="subtle"
              :label="t(verdictLabel[item.verdict])"
            />
            <span class="font-medium">{{ typeTitle(item.typeKey) }}:</span>
            <span class="text-ink-700">{{ item.note }}</span>
          </li>
        </ul>

        <div>
          <h3 class="font-display text-lg">
            {{ t('nextSteps') }}
          </h3>
          <ul class="mt-2 list-disc space-y-1 pl-5 text-ink-800">
            <li
              v-for="step in analysis.nextSteps"
              :key="step"
            >
              {{ step }}
            </li>
          </ul>
        </div>

        <div>
          <h3 class="font-display text-lg">
            {{ t('suggestedOrder') }}
          </h3>
          <ol class="mt-2 list-decimal space-y-0.5 pl-6 text-ink-800">
            <li
              v-for="key in analysis.suggestedOrder"
              :key="key"
            >
              {{ typeTitle(key) }}
            </li>
          </ol>
          <UButton
            class="mt-4"
            color="secondary"
            variant="outline"
            :label="t('applyOrder')"
            @click="applySuggestedOrder"
          />
        </div>
      </div>
    </section>

    <section>
      <h2 class="font-display text-2xl">
        {{ t('recentTitle') }}
      </h2>
      <p
        v-if="!stats?.recent.length"
        class="mt-3 text-ink-600"
      >
        {{ t('noData') }}
      </p>
      <ul class="mt-4 space-y-3">
        <li
          v-for="attempt in stats?.recent"
          :key="attempt.id"
          class="rounded-md border border-ink-200 bg-ink-50/60 p-4"
        >
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-600">
            <span class="uppercase tracking-wider text-clay-700">{{ typeTitle(attempt.typeKey) }}</span>
            <span>{{ new Date(attempt.servedAt).toLocaleString('ru-RU') }}</span>
            <span class="tabular">{{ formatDuration(attempt.activeMs, units) }}</span>
            <UBadge
              :color="attempt.status === 'solved' ? 'success' : 'neutral'"
              variant="subtle"
              :label="t(statusLabel[attempt.status as Exclude<AttemptStatus, 'open'>])"
            />
            <UBadge
              v-if="attempt.isReturn"
              color="warning"
              variant="subtle"
              :label="t('statusReturn')"
            />
            <UBadge
              v-if="attempt.hintUsed"
              color="secondary"
              variant="subtle"
              :label="t('colHint')"
            />
            <UBadge
              v-if="attempt.teacherUsed"
              color="success"
              variant="subtle"
              :label="t('colTeacher')"
            />
            <UBadge
              v-if="attempt.translationOpened"
              color="secondary"
              variant="subtle"
              :label="t('colTranslation')"
            />
            <span
              v-if="attempt.earlierStatuses.length"
              class="text-ink-500"
            >
              {{ t('earlier') }}: {{ attempt.earlierStatuses.map(status => t(statusLabel[status as Exclude<AttemptStatus, 'open'>])).join(', ') }}
            </span>
            <div class="ml-auto flex items-center gap-2">
              <template v-if="confirmingRetire === attempt.problemId">
                <span>{{ t('retireConfirm') }}</span>
                <UButton
                  size="xs"
                  color="error"
                  :label="t('retireYes')"
                  @click="retire(attempt.problemId)"
                />
                <UButton
                  size="xs"
                  color="neutral"
                  variant="ghost"
                  :label="t('reset')"
                  @click="confirmingRetire = null"
                />
              </template>
              <UButton
                v-else
                size="xs"
                color="neutral"
                variant="ghost"
                icon="i-lucide-trash-2"
                :label="t('retire')"
                @click="confirmingRetire = attempt.problemId"
              />
            </div>
          </div>
          <p class="mt-2">
            {{ attempt.text }}
          </p>
          <ul class="mt-2 space-y-0.5 text-sm">
            <li
              v-for="(answer, index) in attempt.answers"
              :key="index"
              class="flex flex-wrap items-center gap-x-2"
            >
              <UIcon
                :name="answer.solved ? 'i-lucide-circle-check' : answer.revealed ? 'i-lucide-eye' : 'i-lucide-circle-dashed'"
                class="size-4 shrink-0"
                :class="answer.solved ? 'text-moss-600' : answer.revealed ? 'text-brass-600' : 'text-ink-400'"
                :title="t(answer.solved ? 'currentSolved' : answer.revealed ? 'statusRevealed' : 'notAnswered')"
              />
              <span class="text-ink-700">{{ answer.question }}</span>
              <span class="text-ink-500">{{ t('currentAnswer') }}: <span class="font-mono tabular text-ink-800">{{ answer.value }}</span></span>
              <span
                v-if="answer.wrongValues.length"
                class="text-brick-700"
              >
                ({{ t('wrongTyped') }}: <span class="font-mono tabular">{{ answer.wrongValues.join(', ') }}</span>)
              </span>
            </li>
          </ul>
        </li>
      </ul>
    </section>
  </div>
</template>
