import type { AnswerProgress, AttemptEvent, AttemptStatus, Problem, PublicProblem, TypeSetting } from '#shared/types'
import { pickWeightedType } from '#shared/utils/weights'
import { parseChildAnswer } from '#shared/utils/expression'
import { findProblemDefect } from '#shared/utils/problemValidation'
import { operationLevelsFor } from '#shared/utils/problemTypes'

/**
 * The child practices without signing in (only parents sign in), so all attempts belong to one learner.
 * Attempts keep a learner column so per-child tracking can return later without a migration.
 */
export const LEARNER = 'local'

/** Refill a type's pool in the background once a learner has this few unseen problems left. */
const REFILL_THRESHOLD = 3
/** Open attempts older than this are closed as abandoned instead of being resumed. */
export const RESUME_WINDOW_MS = 12 * 60 * 60 * 1000
/** A partly answered problem left alone this long is closed as not solved (it comes back later). */
export const PARTIAL_IDLE_MS = 60 * 60 * 1000
/** Wrong tries on one answer before the child may reveal it. */
export const TRIES_BEFORE_REVEAL = 3
/** A skipped problem comes back after the child has started this many other problems. */
const RETURN_AFTER = 3

interface AttemptRow {
  id: number
  problem_id: number
  type_key: string
  user_email: string
  served_at: number
  status: AttemptStatus
  active_ms: number
  answers: string
  hint_used: number
  translation_opened: number
  teacher_used: number
  is_return: number
}

const refills = new Map<string, Promise<void>>()

export function loadTypeSettings(): TypeSetting[] {
  const rows = useDb()
    .prepare('SELECT type_key, position, enabled FROM type_settings ORDER BY position')
    .all() as Array<{ type_key: string, position: number, enabled: number }>
  return rows
    .filter(row => findProblemType(row.type_key))
    .map(row => ({ key: row.type_key, position: row.position, enabled: row.enabled === 1 }))
}

export function enabledTypeKeys(): Set<string> {
  return new Set(loadTypeSettings().filter(setting => setting.enabled).map(setting => setting.key))
}

/**
 * Stored problems are re-validated before they are served, so tightening `findProblemDefect` also
 * retires problems already in the pool without regenerating everything. The check uses the current
 * toggles: switching off a multiplication or division topic hides stored problems that use it,
 * switching it back on brings them back.
 */
function isServable(typeKey: string, data: string): boolean {
  const type = findProblemType(typeKey)
  return !!type && findProblemDefect(JSON.parse(data) as Problem, type.style, operationLevelsFor(type, enabledTypeKeys())) === null
}

function unseenProblems(typeKey: string, learner: string): Array<{ id: number, data: string }> {
  const rows = useDb().prepare(`
    SELECT p.id, p.data FROM problems p
    WHERE p.type_key = ? AND p.generator_version = ? AND p.retired = 0 AND NOT EXISTS (
      SELECT 1 FROM attempts a WHERE a.problem_id = p.id AND a.user_email = ?
    )`).all(typeKey, GENERATOR_VERSION, learner) as Array<{ id: number, data: string }>
  return rows.filter(row => isServable(typeKey, row.data))
}

function unseenCount(typeKey: string, learner: string): number {
  return unseenProblems(typeKey, learner).length
}

function pickUnseenProblem(typeKey: string, learner: string): { id: number, data: string } | undefined {
  const rows = unseenProblems(typeKey, learner)
  return rows[Math.floor(Math.random() * rows.length)]
}

/**
 * Problems whose latest attempt was skipped or abandoned, i.e. not solved since. They keep coming back
 * until solved. Disabled topics and outdated generator versions are left out.
 */
const PENDING_RETURNS_SQL = `
  FROM attempts a
  JOIN problems p ON p.id = a.problem_id
  JOIN type_settings s ON s.type_key = p.type_key AND s.enabled = 1
  WHERE a.user_email = @learner
    AND a.status IN ('skipped', 'abandoned')
    AND p.generator_version = @version
    AND p.retired = 0
    AND a.deleted = 0
    AND a.id = (SELECT MAX(b.id) FROM attempts b WHERE b.problem_id = a.problem_id AND b.user_email = a.user_email AND b.deleted = 0)`

export function countPendingReturns(learner: string): number {
  const rows = useDb().prepare(`SELECT p.type_key, p.data ${PENDING_RETURNS_SQL}`)
    .all({ learner, version: GENERATOR_VERSION }) as Array<{ type_key: string, data: string }>
  return rows.filter(row => isServable(row.type_key, row.data)).length
}

/** The oldest skipped problem that the child has moved past by at least RETURN_AFTER problems. */
function pickReturningProblem(learner: string): { id: number, data: string } | undefined {
  const rows = useDb().prepare(`SELECT p.id, p.type_key, p.data ${PENDING_RETURNS_SQL}
      AND (SELECT COUNT(*) FROM attempts c WHERE c.user_email = a.user_email AND c.id > a.id) >= @gap
    ORDER BY a.id`)
    .all({ learner, version: GENERATOR_VERSION, gap: RETURN_AFTER }) as Array<{ id: number, type_key: string, data: string }>
  return rows.find(row => isServable(row.type_key, row.data))
}

/** Generates and stores a batch for a type; concurrent calls for the same type share one request. */
export function refillPool(typeKey: string): Promise<void> {
  const pending = refills.get(typeKey)
  if (pending) {
    return pending
  }
  const task = (async () => {
    const db = useDb()
    const recent = (db.prepare('SELECT data FROM problems WHERE type_key = ? AND generator_version = ? ORDER BY id DESC LIMIT 15')
      .all(typeKey, GENERATOR_VERSION) as Array<{ data: string }>)
      .map((row) => {
        // Include the questions: for equations the text is always the same instruction.
        const problem = JSON.parse(row.data) as Problem
        return [problem.text.bg, ...problem.answers.map(answer => answer.question.bg)].join(' | ')
      })
    const problems = await generateProblems(typeKey, recent)
    const insert = db.prepare('INSERT INTO problems (type_key, data, created_at, generator_version) VALUES (?, ?, ?, ?)')
    const now = Date.now()
    db.transaction(() => {
      for (const problem of problems) {
        insert.run(typeKey, JSON.stringify(problem), now, GENERATOR_VERSION)
      }
    })()
  })().finally(() => refills.delete(typeKey))
  refills.set(typeKey, task)
  return task
}

function toPublic(row: AttemptRow, problem: Problem): PublicProblem {
  const progress = JSON.parse(row.answers) as AnswerProgress[]
  return {
    attemptId: row.id,
    typeKey: row.type_key,
    text: problem.text,
    hint: problem.hint,
    answers: problem.answers.map(answer => ({ question: answer.question, unit: answer.unit })),
    solved: progress.map(item => item.solvedAtMs !== null || item.revealed),
    hintUsed: row.hint_used === 1,
    translationOpened: row.translation_opened === 1,
    teacherUsed: row.teacher_used === 1,
    activeMs: row.active_ms,
    returning: row.is_return === 1
  }
}

function loadProblem(problemId: number): Problem {
  const row = useDb().prepare('SELECT data FROM problems WHERE id = ?').get(problemId) as { data: string }
  return JSON.parse(row.data) as Problem
}

export async function nextProblemFor(learner: string): Promise<PublicProblem> {
  const db = useDb()

  closeStaleAttempts(learner)
  const open = db.prepare(`SELECT * FROM attempts WHERE user_email = ? AND status = 'open' ORDER BY id DESC LIMIT 1`)
    .get(learner) as AttemptRow | undefined
  if (open) {
    return toPublic(open, loadProblem(open.problem_id))
  }

  const returning = pickReturningProblem(learner)
  if (returning) {
    return startAttempt(returning, learner, true)
  }

  const settings = loadTypeSettings()
  const typeKey = pickWeightedType(settings)
  if (!typeKey) {
    throw createError({ statusCode: 409, statusMessage: 'No problem types are enabled' })
  }

  let picked = pickUnseenProblem(typeKey, learner)
  if (!picked) {
    try {
      await refillPool(typeKey)
    } catch (error) {
      console.error(`[practice] refill of ${typeKey} failed`, error)
    }
    picked = pickUnseenProblem(typeKey, learner)
  }
  if (!picked) {
    // Fall back to any enabled type that still has unseen problems.
    for (const setting of settings.filter(item => item.enabled && item.key !== typeKey)) {
      picked = pickUnseenProblem(setting.key, learner)
      if (picked) {
        break
      }
    }
  }
  if (!picked) {
    throw createError({ statusCode: 503, statusMessage: 'Could not prepare a problem, try again' })
  }

  const pickedType = (db.prepare('SELECT type_key FROM problems WHERE id = ?').get(picked.id) as { type_key: string }).type_key
  if (unseenCount(pickedType, learner) <= REFILL_THRESHOLD) {
    refillPool(pickedType).catch(error => console.error(`[practice] background refill of ${pickedType} failed`, error))
  }
  return startAttempt(picked, learner, false)
}

function startAttempt(picked: { id: number, data: string }, learner: string, isReturn: boolean): PublicProblem {
  const db = useDb()
  const problem = JSON.parse(picked.data) as Problem
  const typeKey = (db.prepare('SELECT type_key FROM problems WHERE id = ?').get(picked.id) as { type_key: string }).type_key
  const progress: AnswerProgress[] = problem.answers.map(() => ({ tries: 0, wrongValues: [], solvedAtMs: null, revealed: false }))
  const result = db.prepare(`INSERT INTO attempts (problem_id, type_key, user_email, served_at, answers, is_return)
    VALUES (?, ?, ?, ?, ?, ?)`)
    .run(picked.id, typeKey, learner, Date.now(), JSON.stringify(progress), isReturn ? 1 : 0)
  const row = db.prepare('SELECT * FROM attempts WHERE id = ?').get(result.lastInsertRowid) as AttemptRow
  return toPublic(row, problem)
}

function loadOpenAttempt(attemptId: number, learner: string): AttemptRow {
  const row = useDb().prepare('SELECT * FROM attempts WHERE id = ? AND user_email = ?').get(attemptId, learner) as AttemptRow | undefined
  if (!row) {
    throw createError({ statusCode: 404, statusMessage: 'Attempt not found' })
  }
  if (row.status !== 'open') {
    throw createError({ statusCode: 409, statusMessage: 'Attempt is already finished' })
  }
  return row
}

export function attemptStatus(attemptId: number, learner: string): AttemptStatus {
  const row = useDb().prepare('SELECT status FROM attempts WHERE id = ? AND user_email = ?').get(attemptId, learner) as { status: AttemptStatus } | undefined
  if (!row) {
    throw createError({ statusCode: 404, statusMessage: 'Attempt not found' })
  }
  return row.status
}

/**
 * Closes open attempts as abandoned (shown as "не решена"; they return like skipped ones):
 * - any attempt served more than RESUME_WINDOW_MS ago;
 * - a partly answered attempt with no activity for PARTIAL_IDLE_MS. Half a problem done an hour
 *   ago is not a problem being solved, and resuming it later would distort time and results.
 * Called before serving a problem and before showing the parent what is being solved, so it holds
 * even when the child's tablet is switched off.
 */
export function closeStaleAttempts(learner: string) {
  const db = useDb()
  const now = Date.now()
  db.prepare(`UPDATE attempts SET status = 'abandoned', finished_at = ? WHERE user_email = ? AND status = 'open' AND served_at < ?`)
    .run(now, learner, now - RESUME_WINDOW_MS)
  const open = db.prepare(`SELECT id, answers, COALESCE(last_activity_at, started_at, served_at) AS last_activity
    FROM attempts WHERE user_email = ? AND status = 'open'`).all(learner) as Array<{ id: number, answers: string, last_activity: number }>
  for (const row of open) {
    const progress = JSON.parse(row.answers) as AnswerProgress[]
    const partly = progress.some(item => item.solvedAtMs !== null || item.revealed)
    if (partly && row.last_activity < now - PARTIAL_IDLE_MS) {
      db.prepare(`UPDATE attempts SET status = 'abandoned', finished_at = ? WHERE id = ?`).run(now, row.id)
    }
  }
}

function saveProgress(row: AttemptRow, progress: AnswerProgress[], activeMs: number) {
  const done = progress.every(item => item.solvedAtMs !== null || item.revealed)
  const status: AttemptStatus = done ? (progress.some(item => item.revealed) ? 'revealed' : 'solved') : 'open'
  useDb().prepare('UPDATE attempts SET answers = ?, active_ms = ?, status = ?, finished_at = ?, last_activity_at = ? WHERE id = ?')
    .run(JSON.stringify(progress), Math.max(row.active_ms, activeMs), status, done ? Date.now() : null, Date.now(), row.id)
  return { finished: done, status }
}

function answerIndexOrThrow(progress: AnswerProgress[], answerIndex: number): AnswerProgress {
  const item = progress[answerIndex]
  if (!item) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid answer index' })
  }
  return item
}

export function checkAnswer(attemptId: number, learner: string, answerIndex: number, input: string, activeMs: number) {
  const row = loadOpenAttempt(attemptId, learner)
  const problem = loadProblem(row.problem_id)
  const progress = JSON.parse(row.answers) as AnswerProgress[]
  const item = answerIndexOrThrow(progress, answerIndex)
  if (item.solvedAtMs !== null || item.revealed) {
    throw createError({ statusCode: 409, statusMessage: 'Answer already completed' })
  }

  const value = parseChildAnswer(input)
  if (value === null) {
    // Not a number at all: tell the child without counting it as a try.
    return { correct: false, invalid: true, canReveal: item.tries >= TRIES_BEFORE_REVEAL, finished: false, status: 'open' as AttemptStatus }
  }

  item.tries++
  const correct = value === problem.answers[answerIndex]!.value
  if (correct) {
    item.solvedAtMs = activeMs
  } else {
    item.wrongValues.push(value)
  }
  return { correct, invalid: false, canReveal: !correct && item.tries >= TRIES_BEFORE_REVEAL, ...saveProgress(row, progress, activeMs) }
}

export function revealAnswer(attemptId: number, learner: string, answerIndex: number, activeMs: number) {
  const row = loadOpenAttempt(attemptId, learner)
  const problem = loadProblem(row.problem_id)
  const progress = JSON.parse(row.answers) as AnswerProgress[]
  const item = answerIndexOrThrow(progress, answerIndex)
  if (item.tries < TRIES_BEFORE_REVEAL) {
    throw createError({ statusCode: 409, statusMessage: 'Try a few more times first' })
  }
  item.revealed = true
  return { value: problem.answers[answerIndex]!.value, ...saveProgress(row, progress, activeMs) }
}

export function recordEvent(attemptId: number, learner: string, type: AttemptEvent, activeMs: number) {
  const row = loadOpenAttempt(attemptId, learner)
  const column = { hint: 'hint_used', translation: 'translation_opened', teacher: 'teacher_used' }[type]
  useDb().prepare(`UPDATE attempts SET ${column} = 1, active_ms = ?, last_activity_at = ? WHERE id = ?`)
    .run(Math.max(row.active_ms, activeMs), Date.now(), row.id)
}

/** The child opened the problem; only the first opening counts as the start. */
export function startProblem(attemptId: number, learner: string) {
  const row = loadOpenAttempt(attemptId, learner)
  const now = Date.now()
  useDb().prepare('UPDATE attempts SET started_at = COALESCE(started_at, ?), last_activity_at = ? WHERE id = ?').run(now, now, row.id)
}

export function skipAttempt(attemptId: number, learner: string, activeMs: number) {
  const row = loadOpenAttempt(attemptId, learner)
  useDb().prepare(`UPDATE attempts SET status = 'skipped', active_ms = ?, finished_at = ? WHERE id = ?`)
    .run(Math.max(row.active_ms, activeMs), Date.now(), row.id)
}

/**
 * Takes a broken problem out of rotation for good: it is never served again, not even as a
 * returning skipped problem. If the child has it open, the attempt is closed as skipped so the
 * child's page moves on.
 */
export function retireProblem(problemId: number, learner: string) {
  const db = useDb()
  const result = db.prepare('UPDATE problems SET retired = 1 WHERE id = ?').run(problemId)
  if (result.changes === 0) {
    throw createError({ statusCode: 404, statusMessage: 'Problem not found' })
  }
  db.prepare(`UPDATE attempts SET status = 'skipped', finished_at = ? WHERE problem_id = ? AND user_email = ? AND status = 'open'`)
    .run(Date.now(), problemId, learner)
}

/**
 * A parent marks a wrong number of an answer as a typo, or takes that back (see `markTypo`). Works
 * on open and finished attempts; the stats follow because they are computed from `tries`.
 */
export function setTypo(attemptId: number, learner: string, change: { answerIndex: number, index: number, value: number, typo: boolean }) {
  const db = useDb()
  const row = db.prepare('SELECT answers FROM attempts WHERE id = ? AND user_email = ?').get(attemptId, learner) as { answers: string } | undefined
  if (!row) {
    throw createError({ statusCode: 404, statusMessage: 'Attempt not found' })
  }
  const progress = JSON.parse(row.answers) as AnswerProgress[]
  const item = answerIndexOrThrow(progress, change.answerIndex)
  const changed = change.typo ? markTypo(item, change.index, change.value) : unmarkTypo(item, change.index, change.value)
  if (!changed) {
    throw createError({ statusCode: 409, statusMessage: 'The answer changed meanwhile, reload' })
  }
  db.prepare('UPDATE attempts SET answers = ? WHERE id = ?').run(JSON.stringify(progress), attemptId)
}
