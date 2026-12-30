export interface LearningProgress {
  completedLessons: string[];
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

const STORAGE_KEY = 'quant-interactive-progress-v1';
const LAST_VISITED_KEY = 'quant-last-visited-v1';
export const PROGRESS_EVENT = 'quant-progress-updated';

const EMPTY_PROGRESS: LearningProgress = {
  completedLessons: [],
  completedLabs: [],
  exploredTerms: [],
  completedRustChapters: [],
  exploredRustConcepts: [],
  attempts: {},
};

export function loadProgress(): LearningProgress {
  if (typeof window === 'undefined') return EMPTY_PROGRESS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<LearningProgress>;
    return {
      attempts: Object.fromEntries(
        Object.entries(parsed.attempts ?? {}).filter(([id, result]) =>
          /^(stage-)?R?\d{2}[A-Z]?$/.test(id) && typeof result?.first === 'boolean' && typeof result?.latest === 'boolean',
        ),
      ),
      completedLessons: Array.isArray(parsed.completedLessons) ? parsed.completedLessons : [],
      completedLabs: Array.isArray(parsed.completedLabs) ? parsed.completedLabs : [],
      exploredTerms: Array.isArray(parsed.exploredTerms) ? parsed.exploredTerms : [],
      completedRustChapters: Array.isArray(parsed.completedRustChapters)
        ? parsed.completedRustChapters
        : [],
      exploredRustConcepts: Array.isArray(parsed.exploredRustConcepts)
        ? parsed.exploredRustConcepts
        : [],
    };
  } catch {
    return EMPTY_PROGRESS;
  }
}

function saveProgress(next: LearningProgress): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(PROGRESS_EVENT, { detail: next }));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

export function recordAnswer(id: string, correct: boolean): void {
  const current = loadProgress();
  const first = current.attempts[id]?.first ?? correct;
  saveProgress({ ...current, attempts: { ...current.attempts, [id]: { first, latest: correct } } });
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
    // Ignore storage quota errors in restricted environments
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
  saveProgress(EMPTY_PROGRESS);
  return EMPTY_PROGRESS;
}
