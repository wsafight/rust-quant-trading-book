import { generate } from './scripts/generate-content.mjs';
import { spawnSync } from 'node:child_process';
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

generate();

export default defineConfig({
  site: 'https://wsafight.github.io',
  base: process.env.SITE_BASE || '/',
  trailingSlash: 'always',
  integrations: [mdx(), react()],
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
      __QUANT_REVISION__: JSON.stringify(process.env.GITHUB_SHA || spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout?.trim() || 'unknown'),
    },
    plugins: [tailwindcss(), {
      name: 'quant-content-index',
      handleHotUpdate({ file }) {
        if (/\/src\/(content\/.*\.mdx|components\/labs\/.*\.tsx)$/.test(file)) generate();
      },
    }],
  },
});
