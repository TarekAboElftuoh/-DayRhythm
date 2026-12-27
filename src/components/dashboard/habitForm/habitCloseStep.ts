/** What Back, Escape, X or a backdrop tap does next: an open question is dismissed before the sheet. */
export type HabitCloseStep = 'keep-editing' | 'cancel-suhoor' | 'ask-discard' | 'close';

export function habitCloseStep(s: { asking: boolean; suhoorOpen: boolean; baseline: string; draft: string }): HabitCloseStep {
  if (s.asking) return 'keep-editing';
  if (s.suhoorOpen) return 'cancel-suhoor';
  // An empty baseline means it is not captured yet.
  return s.baseline !== '' && s.draft !== s.baseline ? 'ask-discard' : 'close';
}
