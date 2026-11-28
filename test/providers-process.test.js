'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createProviders, QuotaError } = require('../src/providers');

// These fixtures exercise the actual child-process transport on POSIX systems.
test('CLI failures are reported without discarding auth diagnostics', { skip: process.platform === 'win32' }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-quotas-cli-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  function fixture(name, body) {
    const file = path.join(dir, name);
    fs.writeFileSync(file, `#!${process.execPath}\n${body}`, { mode: 0o755 });
    return file;
  }
  const codex = fixture('codex', `
    const readline = require('node:readline');
    readline.createInterface({ input: process.stdin }).on('line', line => {
      const message = JSON.parse(line);
      if (message.id === 1) process.stdout.write(JSON.stringify({ id: 1, result: {} }) + '\\n');
      if (message.id === 2) process.stdout.write(JSON.stringify({ id: 2, error: { code: 401 } }) + '\\n');
    });
  `);
  const agy = fixture('agy', `
    if (process.argv.includes('--version')) console.log('1.5.19');
    else { console.error('Authentication required: please login'); process.exitCode = 1; }
  `);
  const vscode = { workspace: { getConfiguration: () => ({ get: key => ({ codexPath: codex, agyPath: agy })[key] }) },
    extensions: { getExtension: () => undefined } };
  const providers = createProviders(vscode, dir);
  await assert.rejects(providers.codex(), error => error instanceof QuotaError && /Codex|ChatGPT/.test(error.message));
  await assert.rejects(providers.google(), error => error instanceof QuotaError && /Antigravity/.test(error.message) && /вход|account/i.test(error.message));
});
