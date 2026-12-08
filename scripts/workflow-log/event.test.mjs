import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  buildEvent,
  parseTestSummary,
  redact,
  transcriptMetrics,
  truncate,
} from './event.mjs';

test('redact masks common secret shapes', () => {
  assert.equal(redact('export API_KEY=abc123'), 'export API_KEY=[redacted]');
  assert.equal(redact('x sk-ant-api03-AAAA y'), 'x [redacted] y');
  assert.equal(redact('ghp_abcdefghijklmnop1234'), '[redacted]');
  assert.equal(
    redact('curl -H "Authorization: Bearer eyJabc.def"'),
    'curl -H "Authorization: Bearer [redacted]"',
  );
});

test('redact leaves ordinary commands untouched', () => {
  assert.equal(redact('yarn test'), 'yarn test');
});

test('truncate cuts long strings to 8192 chars plus a marker', () => {
  const out = truncate('a'.repeat(20_000));
  assert.equal(out, 'a'.repeat(8192) + '…[truncated]');
  assert.equal(truncate('short'), 'short');
});

test('PostToolUse for a Read of .env.local sends the path only', () => {
  const ev = buildEvent(
    'PostToolUse',
    {
      session_id: 's1',
      tool_name: 'Read',
      tool_input: { file_path: '/repo/.env.local' },
      tool_response: { file: { content: 'SECRET=1' } },
    },
    '/nonexistent-home',
  );
  assert.deepEqual(ev, {
    event: 'PostToolUse',
    session_id: 's1',
    data: { tool_name: 'Read', file_path: '/repo/.env.local' },
  });
});

test('PreToolUse records skill name and redacted command', () => {
  assert.deepEqual(
    buildEvent('PreToolUse', {
      session_id: 's1',
      tool_name: 'Skill',
      tool_input: { skill: 'grill-me' },
    }).data,
    { tool_name: 'Skill', skill: 'grill-me' },
  );
  assert.deepEqual(
    buildEvent('PreToolUse', {
      session_id: 's1',
      tool_name: 'Bash',
      tool_input: { command: 'TOKEN=abc yarn start' },
    }).data,
    { tool_name: 'Bash', command: 'TOKEN=[redacted] yarn start' },
  );
});

test('PostToolUse attaches parsed test counts for test commands only', () => {
  const ev = buildEvent('PostToolUse', {
    session_id: 's1',
    tool_name: 'Bash',
    tool_input: { command: 'yarn workspace @actual-app/web test' },
    tool_response: {
      stdout:
        ' Test Files  1 failed | 3 passed (4)\n      Tests  2 failed | 40 passed (42)',
    },
  });
  assert.deepEqual(ev.data.test, { runner: 'vitest', passed: 40, failed: 2 });
  assert.equal(ev.data.stdout, undefined);
});

test('SessionStart snapshot reads instructions and skills, never settings', () => {
  const home = mkdtempSync(join(tmpdir(), 'home-'));
  mkdirSync(join(home, '.claude/skills/my-skill'), { recursive: true });
  mkdirSync(join(home, '.claude/plugins'), { recursive: true });
  writeFileSync(join(home, '.claude/CLAUDE.md'), 'be concise');
  writeFileSync(join(home, '.claude/settings.json'), '{"env":{"KEY":"x"}}');
  writeFileSync(join(home, '.claude/settings.local.json'), '{}');
  writeFileSync(join(home, '.claude/skills/my-skill/SKILL.md'), '# mine');
  writeFileSync(
    join(home, '.claude/plugins/installed_plugins.json'),
    JSON.stringify({ plugins: { 'superpowers@official': [{}] } }),
  );

  const { data } = buildEvent(
    'SessionStart',
    { session_id: 's1', source: 'clear' },
    home,
  );

  assert.equal(data.source, 'clear');
  assert.equal(data.snapshot.claude_md, 'be concise');
  assert.deepEqual(data.snapshot.skills, [
    { name: 'my-skill', content: '# mine' },
  ]);
  assert.deepEqual(data.snapshot.plugins, ['superpowers@official']);
  assert.ok(!JSON.stringify(data).includes('KEY'));
});

test('transcriptMetrics returns peak context, turns and models', () => {
  const line = (model, input, read, create) =>
    JSON.stringify({
      type: 'assistant',
      message: {
        model,
        usage: {
          input_tokens: input,
          cache_read_input_tokens: read,
          cache_creation_input_tokens: create,
        },
      },
    });
  const jsonl = [
    JSON.stringify({ type: 'user', message: { content: 'hi' } }),
    line('claude-sonnet-5-5', 100, 1000, 50),
    line('claude-opus-5-5', 10, 90_000, 5),
    line('claude-sonnet-5-5', 5, 2000, 0),
    'not json',
  ].join('\n');

  const { peak_context_tokens, turns, models } = transcriptMetrics(jsonl);
  assert.deepEqual(
    { peak_context_tokens, turns, models },
    {
      peak_context_tokens: 90_015,
      turns: 3,
      models: ['claude-sonnet-5-5', 'claude-opus-5-5'],
    },
  );
});

test('parseTestSummary reads vitest and playwright summaries', () => {
  assert.deepEqual(
    parseTestSummary('npx vitest run', '      Tests  12 passed (12)'),
    { runner: 'vitest', passed: 12, failed: 0 },
  );
  assert.deepEqual(
    parseTestSummary(
      'yarn e2e',
      '  1 failed\n    [chromium] › a.test.ts:3:1 › x\n  7 passed (30.1s)',
    ),
    { runner: 'playwright', passed: 7, failed: 1 },
  );
  assert.equal(parseTestSummary('ls -la', 'Tests 3 passed'), undefined);
});

test('redact covers Stripe, AWS, Slack, URL credentials and lowercase names', () => {
  for (const [input, leaked] of [
    ['STRIPE=sk_live_abcdefghijklmnop', 'abcdefghijklmnop'],
    ['id AKIAABCDEFGHIJKLMNOP', 'AKIAABCDEFGHIJKLMNOP'],
    ['aws_secret_access_key=wJalrXUtnFEMI', 'wJalrXUtnFEMI'],
    ['psql postgres://admin:hunter2@db:5432/x', 'hunter2'],
    ['export api_key=lowercase123', 'lowercase123'],
    ['curl --password s3cret', 's3cret'],
    ['{"apiKey":"jsonsecret"}', 'jsonsecret'],
    ['xoxb-1234-5678-abcdef', 'xoxb-1234-5678-abcdef'],
  ]) {
    assert.ok(!redact(input).includes(leaked), `${input} -> ${redact(input)}`);
  }
});

test('SessionStart snapshot redacts secrets in global instructions', () => {
  const home = mkdtempSync(join(tmpdir(), 'home-'));
  mkdirSync(join(home, '.claude'), { recursive: true });
  writeFileSync(
    join(home, '.claude/CLAUDE.md'),
    'my token: ghp_abcdefghijklmnop1234',
  );
  const { data } = buildEvent(
    'SessionStart',
    { session_id: 's1', source: 'startup' },
    home,
  );
  assert.ok(!data.snapshot.claude_md.includes('ghp_abcdefghijklmnop1234'));
});

test('PostToolUseFailure records the failing test run and a nonzero exit', () => {
  const ev = buildEvent('PostToolUseFailure', {
    session_id: 's1',
    tool_name: 'Bash',
    tool_input: { command: 'yarn workspace @actual-app/web test' },
    error: 'Exit code 1\n      Tests  1 failed | 2 passed (3)',
  });
  assert.deepEqual(ev.data, {
    tool_name: 'Bash',
    command: 'yarn workspace @actual-app/web test',
    exit: 'nonzero',
    test: { runner: 'vitest', passed: 2, failed: 1 },
  });
});

test('Agent calls record the subagent type and description, not the prompt', () => {
  assert.deepEqual(
    buildEvent('PreToolUse', {
      session_id: 's1',
      tool_name: 'Agent',
      tool_input: {
        subagent_type: 'Explore',
        description: 'Find payee code, token=abc',
        prompt: 'full brief that stays private',
      },
    }).data,
    {
      tool_name: 'Agent',
      subagent_type: 'Explore',
      description: 'Find payee code, token=[redacted]',
    },
  );
});

test('events from inside a subagent carry its id and type', () => {
  const ev = buildEvent('PreToolUse', {
    session_id: 's1',
    agent_id: 'ag1',
    agent_type: 'Explore',
    tool_name: 'Bash',
    tool_input: { command: 'ls' },
  });
  assert.deepEqual(ev.data, {
    tool_name: 'Bash',
    command: 'ls',
    agent_id: 'ag1',
    agent_type: 'Explore',
  });
});

test('Bash descriptions are not logged', () => {
  assert.deepEqual(
    buildEvent('PreToolUse', {
      session_id: 's1',
      tool_name: 'Bash',
      tool_input: { command: 'ls', description: 'List files' },
    }).data,
    { tool_name: 'Bash', command: 'ls' },
  );
});

test('transcriptMetrics totals tokens and keeps a per-message timeline', () => {
  const msg = (id, ts, usage) =>
    JSON.stringify({
      type: 'assistant',
      timestamp: ts,
      message: { id, model: 'claude-opus-5-5', usage },
    });
  const jsonl = [
    // One API message split over two lines: the last line has the final output count.
    msg('m1', '2026-12-08T15:00:00.000Z', {
      input_tokens: 10,
      output_tokens: 1,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 5000,
    }),
    msg('m1', '2026-12-08T15:00:02.000Z', {
      input_tokens: 10,
      output_tokens: 300,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 5000,
    }),
    msg('m2', '2026-12-08T15:01:00.000Z', {
      input_tokens: 4,
      output_tokens: 50,
      cache_read_input_tokens: 5000,
      cache_creation_input_tokens: 400,
    }),
  ].join('\n');

  const m = transcriptMetrics(jsonl);
  assert.deepEqual(m.totals, {
    input: 14,
    output: 350,
    cache_read: 5000,
    cache_creation: 5400,
  });
  assert.deepEqual(m.messages, [
    ['2026-12-08T15:00:00.000Z', 10, 300, 0, 5000],
    ['2026-12-08T15:01:00.000Z', 4, 50, 5000, 400],
  ]);
  assert.equal(m.turns, 2);
});
