export interface LearningProgress {
  completedLessons: string[];
  completedProjects: string[];
  completedLabs: string[];
  exploredTerms: string[];
  completedRustChapters: string[];
  exploredRustConcepts: string[];
  attempts: Record<string, { first: boolean; latest: boolean }>;
}

export interface LastVisited {
  lessonSlug?: string;
  rustSlug?: string;
}

export const REVEALS_KEY = 'quant-reveals-v1';
const STORAGE_KEY = 'quant-interactive-progress-v1';
const LAST_VISITED_KEY = 'quant-last-visited-v1';
export const PROGRESS_EVENT = 'quant-progress-updated';

const EMPTY_PROGRESS: LearningProgress = {
  completedLessons: [],
  completedProjects: [],
  completedLabs: [],
  exploredTerms: [],
  completedRustChapters: [],
  exploredRustConcepts: [],
  attempts: {},
};

// The regular reading UI tolerates unavailable storage. Backup must instead fail
// loudly: an empty fallback could overwrite a valid record on another device.
export function readStoredProgress() {
  const raw = window.localStorage.getItem(STORAGE_KEY);
  const last = window.localStorage.getItem(LAST_VISITED_KEY);
  const parsed = raw === null ? EMPTY_PROGRESS : JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error('Invalid progress');
  return {
    progress: { ...EMPTY_PROGRESS, ...parsed } as LearningProgress,
    lastVisited: (last === null ? {} : JSON.parse(last)) as LastVisited,
  };
}

function ids(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((s): s is string => typeof s === 'string' && !!s))] : [];
}

// Normalize untrusted stored data into the exact LearningProgress shape.
// Shared by loadProgress() and backup export so extra fields or legacy attempt
// ids never make the UI work while the backup export rejects the same record.
export function sanitizeProgress(parsed: Partial<LearningProgress>): LearningProgress {
  return {
    attempts: Object.fromEntries(
      Object.entries(parsed.attempts ?? {})
        .filter(
          ([id, result]) =>
            /^(stage-|practice-)?R?\d{2}[A-Z]?$/.test(id) &&
            typeof result?.first === 'boolean' &&
            typeof result?.latest === 'boolean',
        )
        .map(([id, result]) => [id, { first: result.first, latest: result.latest }]),
    ),
    completedLessons: ids(parsed.completedLessons),
    completedProjects: ids(parsed.completedProjects),
    completedLabs: ids(parsed.completedLabs),
    exploredTerms: ids(parsed.exploredTerms),
    completedRustChapters: ids(parsed.completedRustChapters),
    exploredRustConcepts: ids(parsed.exploredRustConcepts),
  };
}

export function loadProgress(): LearningProgress {
  if (typeof window === 'undefined') return EMPTY_PROGRESS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<LearningProgress>;
    return sanitizeProgress(parsed);
  } catch {
    return EMPTY_PROGRESS;
  }
}

function saveProgress(next: LearningProgress): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(PROGRESS_EVENT, { detail: next }));
    return true;
  } catch {
    window.dispatchEvent(new CustomEvent('quant-progress-unsaved'));
    return false;
  }
}

export function recordAnswer(id: string, correct: boolean): boolean {
  const current = loadProgress();
  const first = current.attempts[id]?.first ?? correct;
  return saveProgress({ ...current, attempts: { ...current.attempts, [id]: { first, latest: correct } } });
}

export function toggleLessonComplete(slug: string): LearningProgress {
  const current = loadProgress();
  const exists = current.completedLessons.includes(slug);
  const completedLessons = exists
    ? current.completedLessons.filter((s) => s !== slug)
    : [...current.completedLessons, slug];
  const next = { ...current, completedLessons };
  saveProgress(next);
  return next;
}

export function toggleRustChapterComplete(slug: string): LearningProgress {
  const current = loadProgress();
  const exists = current.completedRustChapters.includes(slug);
  const completedRustChapters = exists
    ? current.completedRustChapters.filter((s) => s !== slug)
    : [...current.completedRustChapters, slug];
  const next = { ...current, completedRustChapters };
  saveProgress(next);
  return next;
}

export function markLabComplete(labId: string): LearningProgress {
  const current = loadProgress();
  if (current.completedLabs.includes(labId)) return current;
  const next = {
    ...current,
    completedLabs: [...current.completedLabs, labId],
  };
  saveProgress(next);
  return next;
}

export function markTermExplored(termId: string): LearningProgress {
  const current = loadProgress();
  if (current.exploredTerms.includes(termId)) return current;
  const next = {
    ...current,
    exploredTerms: [...current.exploredTerms, termId],
  };
  saveProgress(next);
  return next;
}

export function markRustConceptExplored(conceptId: string): LearningProgress {
  const current = loadProgress();
  if (current.exploredRustConcepts.includes(conceptId)) return current;
  const next = {
    ...current,
    exploredRustConcepts: [...current.exploredRustConcepts, conceptId],
  };
  saveProgress(next);
  return next;
}

export function loadLastVisited(): LastVisited {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LAST_VISITED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<LastVisited>;
    return {
      ...(typeof parsed.lessonSlug === 'string' && parsed.lessonSlug
        ? { lessonSlug: parsed.lessonSlug }
        : {}),
      ...(typeof parsed.rustSlug === 'string' && parsed.rustSlug
        ? { rustSlug: parsed.rustSlug }
        : {}),
    };
  } catch {
    return {};
  }
}

export function recordLastVisited(kind: 'lesson' | 'rust', slug: string): LastVisited {
  if (typeof window === 'undefined' || !slug) return loadLastVisited();
  const current = loadLastVisited();
  const next: LastVisited =
    kind === 'lesson' ? { ...current, lessonSlug: slug } : { ...current, rustSlug: slug };
  try {
    window.localStorage.setItem(LAST_VISITED_KEY, JSON.stringify(next));
  } catch {
    // Storage may be unavailable.
  }
  return next;
}

export function clearLastVisited(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LAST_VISITED_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function resetProgress(): LearningProgress {
  clearLastVisited();
  try { window.localStorage.removeItem(REVEALS_KEY); } catch { /* storage unavailable */ }
  saveProgress(EMPTY_PROGRESS);
  return EMPTY_PROGRESS;
}

export function markProjectComplete(id: string): boolean {
  const current = loadProgress();
  return current.completedProjects.includes(id) || saveProgress({
    ...current, completedProjects: [...current.completedProjects, id],
  });
}

// Keep the existing two storage keys compatible. If the second write fails,
// restore the first before notifying any listeners.
export function restoreProgress(progress: LearningProgress, last: LastVisited): boolean {
  try {
    const storage = window.localStorage;
    const previous = storage.getItem(LAST_VISITED_KEY);
    storage.setItem(LAST_VISITED_KEY, JSON.stringify(last));
    if (saveProgress(progress)) return true;
    if (previous === null) storage.removeItem(LAST_VISITED_KEY);
    else storage.setItem(LAST_VISITED_KEY, previous);
  } catch {
    return false;
  }
  return false;
}
