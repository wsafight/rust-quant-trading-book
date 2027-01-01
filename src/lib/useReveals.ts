import { useEffect, useState } from 'react';
import { REVEALS_KEY } from './progress';
import type { PathName } from './trend';

// A local reminder, not a guarantee of independent testing or a tamper-proof audit trail.
function readCounts(): Partial<Record<PathName, number>> {
  const raw = JSON.parse(window.localStorage.getItem(REVEALS_KEY) ?? '{}');
  return Object.fromEntries(
    Object.entries(raw).filter(([, n]) => typeof n === 'number' && Number.isSafeInteger(n) && n > 0),
  );
}

export function useReveals(path: PathName) {
  const [counts, setCounts] = useState<Partial<Record<PathName, number>>>({});
  const [localOnly, setLocalOnly] = useState(false);
  useEffect(() => {
    const sync = () => {
      try {
        setCounts(readCounts());
      } catch {
        setLocalOnly(true);
      }
    };
    sync();
    const onStorage = (event: StorageEvent) => {
      if (event.key === REVEALS_KEY || event.key === null) sync();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', sync);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pageshow', sync);
    };
  }, []);
  const count = counts[path] ?? 0;
  function reveal() {
    let next = { ...counts, [path]: count + 1 };
    try {
      const stored = readCounts();
      next = { ...stored, [path]: Math.max(stored[path] ?? 0, count) + 1 };
      window.localStorage.setItem(REVEALS_KEY, JSON.stringify(next));
      setLocalOnly(false);
    } catch {
      setLocalOnly(true);
    }
    setCounts(next);
  }
  return { count, reveal, scope: localOnly ? '本页（无法保存）' : '本机' };
}
