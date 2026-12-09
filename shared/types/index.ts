export type Locale = 'bg' | 'ru'

export interface LocalizedText {
  bg: string
  ru: string
}

/** One sub-question of a problem; a problem has 1-3 of them. */
export interface ProblemAnswer {
  question: LocalizedText
  unit: LocalizedText
  /** Arithmetic expression the value is computed from, e.g. "5 + 5 * 5". */
  expression: string
  value: number
}

export interface Problem {
  text: LocalizedText
  hint: LocalizedText
  answers: ProblemAnswer[]
}

/** What the child's browser receives: everything except the solutions. */
export interface PublicProblem {
  attemptId: number
  typeKey: string
  text: LocalizedText
  hint: LocalizedText
  answers: Array<{ question: LocalizedText, unit: LocalizedText }>
  /** Progress restored when an open attempt is resumed after a reload. */
  solved: boolean[]
  hintUsed: boolean
  translationOpened: boolean
  teacherUsed: boolean
  activeMs: number
  /** The child skipped this problem earlier and it has come back. */
  returning: boolean
}

export type AttemptStatus = 'open' | 'solved' | 'skipped' | 'revealed' | 'abandoned'

export interface AnswerProgress {
  /** Checked answers, not counting the ones a parent marked as typos. */
  tries: number
  wrongValues: number[]
  /** Wrong numbers a parent marked as typos; they count neither as tries nor as mistakes. */
  typos?: number[]
  /** Active milliseconds into the attempt when this answer was solved. */
  solvedAtMs: number | null
  revealed: boolean
}

/** hint: the problem's own hint; teacher: the topic's theory; translation: the Russian text. */
export type AttemptEvent = 'hint' | 'translation' | 'teacher'

export interface TypeSetting {
  key: string
  position: number
  enabled: boolean
}

/**
 * Outcome of each question (answer field) separately; the four rates are disjoint and add up to 1.
 * A problem with three questions contributes three.
 */
export interface QuestionStats {
  questions: number
  firstTryRate: number | null
  /** Solved, but after one or more wrong numbers. */
  laterRate: number | null
  revealedRate: number | null
  /** Never answered: the problem was skipped or left unfinished. */
  unansweredRate: number | null
}

export interface TypeStats {
  typeKey: string
  attempts: number
  solved: number
  skipped: number
  revealed: number
  /** Share of problems with every question right on the first try. */
  firstTryRate: number | null
  questions: QuestionStats
  /** The same per question position (1st, 2nd, 3rd question of a problem). */
  byPosition: QuestionStats[]
  medianActiveMs: number | null
  avgTries: number | null
  hintRate: number | null
  teacherRate: number | null
  translationRate: number | null
}

export interface RecentAttempt {
  id: number
  problemId: number
  /** Outcomes of earlier attempts at the same problem, newest first; the list shows each problem once. */
  earlierStatuses: AttemptStatus[]
  typeKey: string
  servedAt: number
  status: AttemptStatus
  activeMs: number
  text: string
  answers: Array<{ question: string, value: number, tries: number, wrongValues: number[], typos: number[], solved: boolean, revealed: boolean }>
  hintUsed: boolean
  translationOpened: boolean
  teacherUsed: boolean
  isReturn: boolean
}

export interface StatsResponse {
  /** Skipped problems not solved yet; they will come back to the child. */
  pendingReturns: number
  types: TypeStats[]
  /** All topics together, for the summary row. */
  total: TypeStats
  recent: RecentAttempt[]
}

export interface AnalysisResult {
  summary: string
  perType: Array<{ typeKey: string, verdict: 'easy' | 'ok' | 'hard', note: string }>
  suggestedOrder: string[]
  nextSteps: string[]
}

/** The problem the child has open right now, as the parent sees it (with the solutions). */
export interface CurrentAttempt {
  id: number
  problemId: number
  typeKey: string
  servedAt: number
  /** When the child pressed "show the problem"; null while it is still hidden. */
  startedAt: number | null
  /** Last value the child's browser reported; it advances on each answer, hint or translation. */
  activeMs: number
  text: LocalizedText
  answers: Array<{
    question: LocalizedText
    unit: LocalizedText
    value: number
    tries: number
    wrongValues: number[]
    typos: number[]
    solved: boolean
    revealed: boolean
  }>
  hintUsed: boolean
  translationOpened: boolean
  teacherUsed: boolean
  isReturn: boolean
}

/** One day of the parent's per-day statistics. */
export interface DayStats {
  /** Local calendar date, YYYY-MM-DD in the parent's time zone. */
  date: string
  /** Active time over all problems of the day. */
  activeMs: number
  /** Only topics practised that day, in the admin order. */
  types: TypeStats[]
  total: TypeStats
}
