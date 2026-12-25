import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The number people see on My tasks must match the offline cache version, or it would lie.
test('APP_VERSION matches the service worker VERSION', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8').match(/const VERSION = 'v(\d+)'/)[1];
  const app = readFileSync(new URL('../js/config.js', import.meta.url), 'utf8').match(/APP_VERSION = (\d+)/)[1];
  assert.equal(app, sw);
});
