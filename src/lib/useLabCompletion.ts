import { useCallback, useEffect, useRef } from 'react';
import { markLabComplete, PROGRESS_EVENT, type LearningProgress } from './progress';

/** Avoid storage reads on every slider tick. Failed writes remain retryable. */
export function useLabCompletion(id: string) {
  const saved = useRef(false);
  useEffect(() => {
    const invalidate = () => { saved.current = false; };
    const sync = (event: Event) => {
      const progress = (event as CustomEvent<LearningProgress>).detail;
      saved.current = progress.completedLabs.includes(id);
    };
    invalidate();
    window.addEventListener(PROGRESS_EVENT, sync);
    window.addEventListener('storage', invalidate);
    window.addEventListener('pageshow', invalidate);
    return () => {
      window.removeEventListener(PROGRESS_EVENT, sync);
      window.removeEventListener('storage', invalidate);
      window.removeEventListener('pageshow', invalidate);
    };
  }, [id]);
  return useCallback(() => {
    if (!saved.current) saved.current = markLabComplete(id);
  }, [id]);
}
