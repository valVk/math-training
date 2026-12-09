import { z } from 'zod'

const bodySchema = z.object({
  answerIndex: z.number().int().min(0),
  /** Position in `wrongValues` (to mark) or in `typos` (to unmark). */
  index: z.number().int().min(0),
  value: z.number(),
  typo: z.boolean()
})

/** A parent marks a wrong number as the child's typo, or takes that back. */
export default defineEventHandler(async (event) => {
  await requireParent(event)
  const body = await readValidatedBody(event, bodySchema.parse)
  setTypo(Number(getRouterParam(event, 'id')), LEARNER, body)
  return { ok: true }
})
