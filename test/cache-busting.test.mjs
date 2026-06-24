import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const projectRoot = resolve(import.meta.dirname, '..');

test('browser entry assets and app imports include cache-busting versions', () => {
  const indexHtml = readFileSync(resolve(projectRoot, 'index.html'), 'utf8');
  const appModule = readFileSync(resolve(projectRoot, 'src', 'app.mjs'), 'utf8');

  assert.match(indexHtml, /src="\.\/src\/app\.mjs\?v=/);
  assert.match(indexHtml, /href="\.\/src\/styles\.css\?v=/);
  assert.match(appModule, /from '\.\/stadium-data\.mjs\?v=/);
  assert.match(appModule, /from '\.\/game-results\.mjs\?v=/);
  assert.match(appModule, /from '\.\/input-utils\.mjs\?v=/);
});
