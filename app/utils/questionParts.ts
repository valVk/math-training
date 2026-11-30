/** The four disjoint outcomes of a question in the parent's stats, in bar order. */
export const QUESTION_PARTS = [
  { key: 'firstTryRate', label: 'qFirstTry', color: 'bg-moss-600' },
  { key: 'laterRate', label: 'qLater', color: 'bg-moss-300' },
  { key: 'revealedRate', label: 'qRevealed', color: 'bg-brass-400' },
  { key: 'unansweredRate', label: 'qUnanswered', color: 'bg-ink-300' }
] as const
