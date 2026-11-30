<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { QuestionStats, TypeStats } from '#shared/types'

/**
 * Stats table: one row per topic, the row with `TOTAL_KEY` shown as the summary row. The first
 * column can be relabelled (the per-day list puts a date there), and rows can be made clickable.
 */
const props = defineProps<{
  rows: TypeStats[]
  loading?: boolean
  /** Header and text of the first column; default: topic title. */
  labelHeader?: string
  label?: (row: TypeStats) => string
  selectable?: boolean
}>()
const emit = defineEmits<{ select: [row: TypeStats] }>()

const { t, pick } = useLocale(PARENT_LOCALE)

const units = computed(() => ({ seconds: t('seconds'), minutes: t('minutes') }))
const rowLabel = (row: TypeStats) => {
  if (props.label) {
    return props.label(row)
  }
  if (row.typeKey === TOTAL_KEY) {
    return t('total')
  }
  const type = findProblemType(row.typeKey)
  return type ? pick(type.title) : row.typeKey
}

/** Below this many questions a topic's rates are mostly chance, so the row is dimmed (the legend says 10). */
const FEW_QUESTIONS = 10

const tableMeta = {
  class: {
    tr: (row: { original: TypeStats }) => [
      row.original.typeKey === TOTAL_KEY
        ? 'bg-ink-100/70 font-semibold'
        : row.original.questions.questions < FEW_QUESTIONS ? 'text-ink-400' : '',
      props.selectable && row.original.typeKey !== TOTAL_KEY ? 'cursor-pointer hover:bg-ink-100/60' : ''
    ].join(' ')
  }
}

function questionTitle(questions: QuestionStats) {
  return QUESTION_PARTS.map(part => `${t(part.label)}: ${formatPercent(questions[part.key])}`).join(', ')
}

const columns = computed<TableColumn<TypeStats>[]>(() => [
  { accessorKey: 'typeKey', header: props.labelHeader ?? t('colType') },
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
</script>

<template>
  <div class="overflow-x-auto rounded-lg border border-ink-200 bg-ink-50/60">
    <UTable
      :data="rows"
      :columns="columns"
      :loading="loading"
      :empty="t('noData')"
      :meta="tableMeta"
      :on-select="selectable ? (_event: Event, row: { original: TypeStats }) => emit('select', row.original) : undefined"
    >
      <template #typeKey-cell="{ row }">
        <span :class="row.original.typeKey === TOTAL_KEY ? 'font-semibold text-ink-900' : 'font-medium'">{{ rowLabel(row.original) }}</span>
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
              v-for="part in QUESTION_PARTS"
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
</template>
