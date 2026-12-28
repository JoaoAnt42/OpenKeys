import { create } from 'zustand';
import type { Score } from '../core/types';
import { DEFAULT_SETTINGS, mergeSettings, type Settings } from '../core/settings';
import { kvGet, kvSet } from '../core/progress/db';

export type Screen = 'today' | 'library' | 'practice' | 'course' | 'drills' | 'editor' | 'progress' | 'settings' | 'free';

export interface Toast {
  id: number;
  text: string;
  kind?: 'info' | 'good' | 'warn' | 'bad';
  action?: { label: string; run: () => void };
}

interface AppState {
  screen: Screen;
  settings: Settings;
  settingsLoaded: boolean;
  score: Score | null;
  /** Lesson context for the current practice (to save its score). */
  lessonId: string | null;
  openLesson: string | null;
  /** The lesson was left for one of its exercises or its piece. */
  leftForExercise: boolean;
  toasts: Toast[];
  audioReady: boolean;
  pianoProgress: number; // 0-1
  calibrationOpen: boolean;
  quickCheckOpen: boolean;
  versusOpen: boolean;
  /** The phone bar brought back while it auto-hides, or the sidebar opened over the page. */
  navOpen: boolean;
  /** Settings the practice screen applies when it opens (lessons, drills). */
  practicePreset: { mode?: import('../core/types').PracticeMode; hands?: import('../core/types').HandSelection; tempo?: number; anyPitch?: boolean; autoStart?: boolean } | null;
  /** Score waiting for the import summary dialog. */
  pendingImport: Score | null;
  transcribing: { name: string; progress: number | null; cancel: () => void } | null;
  go: (s: Screen) => void;
  /** Goes to the course list; `go('course')` keeps the open lesson, for Back. */
  openCourse: () => void;
  setScore: (s: Score | null, lessonId?: string | null) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  loadSettings: () => Promise<void>;
  toast: (text: string, kind?: Toast['kind'], action?: Toast['action']) => void;
  dismissToast: (id: number) => void;
  set: (patch: Partial<AppState>) => void;
}

let toastId = 0;
let changedBeforeLoad: Partial<Settings> = {};

export const useApp = create<AppState>((set, get) => ({
  screen: 'today',
  settings: DEFAULT_SETTINGS,
  settingsLoaded: false,
  score: null,
  lessonId: null,
  openLesson: null,
  leftForExercise: false,
  toasts: [],
  audioReady: false,
  pianoProgress: 0,
  calibrationOpen: false,
  quickCheckOpen: false,
  versusOpen: false,
  navOpen: false,
  pendingImport: null,
  transcribing: null,
  practicePreset: null,
  go: (screen) => set({ screen, navOpen: false }),
  openCourse: () => {
    set({ openLesson: null });
    get().go('course');
  },
  setScore: (score, lessonId = null) => set({ score, lessonId }),
  updateSettings: (patch) => {
    const settings = { ...get().settings, ...patch };
    set({ settings });
    if (get().settingsLoaded) void kvSet('settings', settings);
    else changedBeforeLoad = { ...changedBeforeLoad, ...patch };
  },
  loadSettings: async () => {
    try {
      const stored = await kvGet<Partial<Settings>>('settings');
      set({ settings: mergeSettings(stored), settingsLoaded: true });
      if (Object.keys(changedBeforeLoad).length) get().updateSettings(changedBeforeLoad);
      changedBeforeLoad = {};
    } catch {
      set({ settingsLoaded: true });
    }
  },
  toast: (text, kind = 'info', action) => {
    const id = ++toastId;
    set({ toasts: [...get().toasts, { id, text, kind, action }] });
    window.setTimeout(() => get().dismissToast(id), action ? 9000 : 5000);
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  set: (patch) => set(patch),
}));

export const getSettings = () => useApp.getState().settings;
