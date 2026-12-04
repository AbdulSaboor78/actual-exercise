import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const LOG = new URL('./log.mjs', import.meta.url).pathname;

function runHook(event, { withToken }) {
  const project = mkdtempSync(join(tmpdir(), 'repo-'));
  if (withToken) {
    mkdirSync(join(project, '.workflow-test'));
    writeFileSync(join(project, '.workflow-test/token'), 'tok-123\n');
  }
  const started = Date.now();
  const result = spawnSync('node', [LOG, event], {
    input: JSON.stringify({
      session_id: 's1',
      tool_name: 'Bash',
      tool_input: { command: 'ls' },
    }),
    env: {
      ...process.env,
      CLAUDE_PROJECT_DIR: project,
      // Port 9 (discard) on localhost is closed on dev machines.
      WORKFLOW_LOG_ENDPOINT: 'http://127.0.0.1:9',
    },
    encoding: 'utf8',
  });
  return { ...result, ms: Date.now() - started };
}

test('unreachable endpoint exits 0 fast', () => {
  const { status, ms } = runHook('PreToolUse', { withToken: true });
  assert.equal(status, 0);
  assert.ok(ms < 2000, `took ${ms}ms`);
});

test('missing token exits 0 and shows one systemMessage on SessionStart', () => {
  const start = runHook('SessionStart', { withToken: false });
  assert.equal(start.status, 0);
  assert.match(
    JSON.parse(start.stdout).systemMessage,
    /workflow-test token missing/,
  );

  const tool = runHook('PreToolUse', { withToken: false });
  assert.equal(tool.status, 0);
  assert.equal(tool.stdout, '');
});

test('runs from a path with a space and through a symlink', () => {
  const dir = mkdtempSync(join(tmpdir(), 'with space-'));
  for (const f of ['log.mjs', 'event.mjs']) {
    copyFileSync(new URL(`./${f}`, import.meta.url), join(dir, f));
  }
  symlinkSync(join(dir, 'log.mjs'), join(dir, 'link.mjs'));
  for (const entry of ['log.mjs', 'link.mjs']) {
    const result = spawnSync('node', [join(dir, entry), 'SessionStart'], {
      input: '{}',
      env: {
        ...process.env,
        CLAUDE_PROJECT_DIR: mkdtempSync(join(tmpdir(), 'repo-')),
      },
      encoding: 'utf8',
    });
    assert.match(result.stdout, /systemMessage/, `${entry} did not run`);
  }
});
