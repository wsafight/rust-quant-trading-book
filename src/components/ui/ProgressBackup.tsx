import { useState } from 'react';
import { MAX_BYTES, parseBackup, snapshot, type Backup, type PracticeIds } from '../../lib/backup';
import { restoreProgress } from '../../lib/progress';

export default function ProgressBackup({ ids }: { ids: PracticeIds }) {
  const [candidate, setCandidate] = useState<Backup | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <section>
      <h2>备份与恢复</h2>
      <p className="text-sm">
        JSON
        文件包含两本书的进度、答题结果、项目验收状态和上次阅读位置，不含揭晓次数、草稿或项目报告。仅在本机读取，换设备前请先导出。
      </p>
      <div className="controls">
        <button
          type="button"
          className="action"
          onClick={() => {
            try {
              const raw = JSON.stringify(snapshot(ids), null, 2);
              parseBackup(raw, ids);
              const link = document.createElement('a');
              link.download = 'quantlab-progress.json';
              link.href = `data:application/json;charset=utf-8,${encodeURIComponent(raw)}`;
              link.click();
              setStatus('已请求下载，请确认文件已保存。');
            } catch {
              setStatus('无法导出：请检查本机记录或浏览器权限。');
            }
          }}
        >
          导出学习记录
        </button>
        <label>
          选择备份（最多 256 KiB）
          <input
            className="block w-full"
            type="file"
            accept=".json,application/json"
            disabled={busy}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              setCandidate(null);
              setStatus('');
              if (!file) return;
              if (file.size > MAX_BYTES) {
                setStatus('文件超过 256 KiB，未导入。');
                return;
              }
              setBusy(true);
              try {
                setCandidate(parseBackup(await file.text(), ids));
              } catch {
                setStatus('备份格式、版本或内容不匹配，未改动本机记录。');
              } finally {
                setBusy(false);
              }
            }}
          />
        </label>
      </div>
      {candidate && (
        <div className="rounded-lg border border-amber-500 p-4">
          <p>
            备份中有{' '}
            {candidate.progress.completedLessons.length + candidate.progress.completedRustChapters.length}{' '}
            个已读章节、{Object.keys(candidate.progress.attempts).length} 道已答题和{' '}
            {candidate.progress.completedProjects.length}{' '}
            个已通过项目。导入将覆盖本机全部学习记录，不合并。建议先导出当前记录。
          </p>
          <div className="controls">
            <button
              type="button"
              onClick={() => {
                if (restoreProgress(candidate.progress, candidate.lastVisited)) {
                  setCandidate(null);
                  setStatus('已恢复学习记录。');
                } else setStatus('保存失败，请检查浏览器存储权限或剩余空间。');
              }}
            >
              确认覆盖并导入
            </button>
            <button
              type="button"
              onClick={() => {
                setCandidate(null);
                setStatus('已取消，未导入。');
              }}
            >
              取消
            </button>
          </div>
        </div>
      )}
      <p role="status">{status}</p>
    </section>
  );
}
