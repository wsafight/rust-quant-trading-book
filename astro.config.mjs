import { contentIndex } from './scripts/content-plugin.mjs';
import { spawnSync } from 'node:child_process';
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

const git = (...args) => spawnSync('git', args, { cwd: import.meta.dirname, encoding: 'utf8' }).stdout?.trim();
const revision = process.env.GITHUB_SHA || git('rev-parse', 'HEAD') || 'unknown';
const dirty = git('status', '--porcelain') ? '-dirty' : '';

export default defineConfig({
  site: 'https://wsafight.github.io',
  base: process.env.SITE_BASE || '/',
  trailingSlash: 'always',
  integrations: [contentIndex(), mdx(), react()],
  markdown: {
    shikiConfig: {
      themes: {
        light: 'github-light',
        dark: 'github-dark-dimmed',
      },
    },
  },
  vite: {
    define: {
      __QUANT_REVISION__: JSON.stringify(revision + dirty),
    },
    plugins: [tailwindcss()],
  },
});
