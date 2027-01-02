import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { generate } from './generate-content.mjs';

const generator = fileURLToPath(new URL('./generate-content.mjs', import.meta.url));

export function contentIndex() {
  // Astro starts multiple Vite environments for sync, SSR and client assets.
  let initialized = false;
  return {
    name: 'quant-content-index',
    hooks: {
      'astro:config:setup'({ command, updateConfig, logger }) {
        if (command !== 'build' && command !== 'dev') return;
        const report = error => logger.error(`索引未更新，修复源文件后将自动重试：${error.message}`);
        const plugin = {
          name: 'quant-content-index',
          buildStart() {
            if (initialized) return;
            initialized = true;
            try {
              generate();
            } catch (error) {
              if (command !== 'dev') throw error;
              report(error);
            }
          },
          configureServer(server) {
            if (command !== 'dev' || server.config.server.watch === null) return;
            // Re-read order and glossary modules outside the config module cache.
            // Serialize runs so an older edit cannot overwrite a newer index.
            let timer, running = false, pending = false;
            function refresh() {
              if (running) {
                pending = true;
                return;
              }
              running = true;
              execFile(process.execPath, [generator], (error) => {
                running = false;
                if (error) report(error);
                if (pending) {
                  pending = false;
                  refresh();
                }
              });
            }
            function update(file) {
              if (!/\/(src\/(content\/.*\.mdx|components\/labs\/.*\.tsx|data\/glossary\.ts)|scripts\/content-order\.mjs)$/.test(file.replaceAll('\\', '/'))) return;
              clearTimeout(timer);
              timer = setTimeout(refresh, 60);
            }
            for (const event of ['add', 'change', 'unlink']) server.watcher.on(event, update);
            server.httpServer?.once('close', () => {
              clearTimeout(timer);
              pending = false;
              for (const event of ['add', 'change', 'unlink']) server.watcher.off(event, update);
            });
          },
        };
        updateConfig({ vite: { plugins: [plugin] } });
      },
    },
  };
}
