import { GLOSSARY } from '../data/glossary';
import { PROJECTS } from '../data/projects';
import { topics } from './learning';
import { loadProgress, loadLastVisited, type LearningProgress, type LastVisited } from './progress';

export interface PracticeIds {
  labs: string[];
  concepts: string[];
}
export const MAX_BYTES = 256 * 1024;
export function snapshot() {
  return {
    format: 'quantlab-progress',
    version: 1,
    progress: loadProgress(),
    lastVisited: loadLastVisited(),
  };
}
export type Backup = ReturnType<typeof snapshot>;

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function only(value: Record<string, unknown>, keys: string[]) {
  return Object.keys(value).every((key) => keys.includes(key));
}
export function parseBackup(raw: string, { labs, concepts }: PracticeIds): Backup {
  if (raw.length > MAX_BYTES) throw Error('备份过大');
  const input: unknown = JSON.parse(raw);
  if (
    !record(input) ||
    input.version !== 1 ||
    input.format !== 'quantlab-progress' ||
    !only(input, ['version', 'format', 'progress', 'lastVisited'])
  )
    throw Error('无法识别的备份版本');
  const p = input.progress,
    last = input.lastVisited;
  const lists: Record<Exclude<keyof LearningProgress, 'attempts'>, string[]> = {
    completedLessons: topics.filter((t) => t.group.startsWith('s')).map((t) => t.slug),
    completedRustChapters: topics.filter((t) => t.group.startsWith('r')).map((t) => t.slug),
    completedProjects: PROJECTS.map((p) => p.id),
    completedLabs: labs,
    exploredTerms: GLOSSARY.map((g) => g.id),
    exploredRustConcepts: concepts,
  };
  if (!record(p) || !only(p, [...Object.keys(lists), 'attempts']) || !record(p.attempts))
    throw Error('记录不完整');
  for (const [key, valid] of Object.entries(lists)) {
    const ids = p[key];
    if (
      !Array.isArray(ids) ||
      ids.length > valid.length ||
      new Set(ids).size !== ids.length ||
      !ids.every((id) => valid.includes(id))
    )
      throw Error('无效的学习编号');
  }
  const questions = new Set(topics.flatMap((t) => t.ids));
  for (const [id, item] of Object.entries(p.attempts)) {
    if (
      !questions.has(id) ||
      !record(item) ||
      !only(item, ['first', 'latest']) ||
      typeof item.first !== 'boolean' ||
      typeof item.latest !== 'boolean'
    )
      throw Error('无效的答题记录');
  }
  if (
    !record(last) ||
    !only(last, ['lessonSlug', 'rustSlug']) ||
    ('lessonSlug' in last && !lists.completedLessons.includes(last.lessonSlug as string)) ||
    ('rustSlug' in last && !lists.completedRustChapters.includes(last.rustSlug as string))
  )
    throw Error('无效的阅读位置');
  return {
    format: input.format,
    version: input.version,
    progress: p as unknown as LearningProgress,
    lastVisited: last as LastVisited,
  };
}
