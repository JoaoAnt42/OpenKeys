import type { HandSelection, PracticeMode, Score } from '../../core/types';
import { loadScore } from '../../core/progress/library';
import { useApp } from '../store';

/** Opens a score on the practice screen with a mode/hands preset (lessons, drills, reviews). */
export function openPractice(score: Score, preset: { mode?: PracticeMode; hands?: HandSelection; tempo?: number; anyPitch?: boolean } = {}, lessonId: string | null = null): void {
  const st = useApp.getState();
  const bothHands = !preset.hands && (score.level === 3 || score.level === 4);
  st.set({ practicePreset: bothHands ? { ...preset, hands: 'both' } : preset });
  st.setScore(score, lessonId);
  st.go('practice');
}

let lastChoice = 0;

export function backToPiece(): void {
  lastChoice++;
  useApp.getState().go('practice');
}

export async function openById(id: string): Promise<void> {
  const choice = ++lastChoice;
  const { screen, score: openScore } = useApp.getState();
  const score = await loadScore(id).catch(() => null);
  const now = useApp.getState();
  if (choice !== lastChoice || now.screen !== screen || now.score !== openScore) return;
  if (!score) return useApp.getState().toast('Could not open that piece.', 'bad');
  openPractice(score);
}
