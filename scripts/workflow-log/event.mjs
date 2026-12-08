// Pure helpers for the workflow-test hook logger (see log.mjs).
// Turns raw Claude Code hook input into the small event we send off-machine.
// Never includes tool output, settings files or secrets.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const MAX = 8192;

const SECRET_PATTERNS = [
  [
    /\b(sk-[A-Za-z0-9_-]{8,}|sk_(?:live|test)_[A-Za-z0-9]{8,}|ghp_[A-Za-z0-9]{8,}|github_pat_[A-Za-z0-9_]{8,}|xox[abps]-[A-Za-z0-9-]+|AKIA[0-9A-Z]{16})/g,
    '[redacted]',
  ],
  [/(:\/\/[^:\s/@]+):[^@\s]+@/g, '$1:[redacted]@'],
  [/\b(Bearer)\s+[A-Za-z0-9._~+/=-]+/g, '$1 [redacted]'],
  [
    /(--?[A-Za-z-]*(?:password|passwd|token|secret)[A-Za-z-]*)(\s+|=)(\S+)/gi,
    '$1$2[redacted]',
  ],
  [
    /(["']?\b[A-Za-z0-9_]*(?:key|token|secret|password|passwd)[A-Za-z0-9_]*["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,}]+)/gi,
    '$1[redacted]',
  ],
];

/** Masks API keys, tokens and `SECRET=value` assignments in free text. */
export function redact(s) {
  return SECRET_PATTERNS.reduce((out, [re, to]) => out.replace(re, to), s);
}

/** Caps a string at `max` chars so a pasted log can't blow up an event. */
export function truncate(s, max = MAX) {
  return s.length > max ? s.slice(0, max) + '…[truncated]' : s;
}

const clean = s => truncate(redact(s));

const TEST_COMMAND = /\b(vitest|test|playwright|e2e)\b/;

/** Pass/fail counts from a test run's summary, or undefined for non-test commands. */
export function parseTestSummary(command, stdout) {
  if (!TEST_COMMAND.test(command)) return undefined;
  const count = (re, text) => Number(text.match(re)?.[1] ?? 0);

  const vitest = stdout.match(/^\s*Tests\s+(.*)$/m);
  if (vitest) {
    return {
      runner: 'vitest',
      passed: count(/(\d+) passed/, vitest[1]),
      failed: count(/(\d+) failed/, vitest[1]),
    };
  }
  if (/^\s*\d+ (passed|failed)/m.test(stdout)) {
    return {
      runner: 'playwright',
      passed: count(/^\s*(\d+) passed/m, stdout),
      failed: count(/^\s*(\d+) failed/m, stdout),
    };
  }
  return undefined;
}

/** Peak context size, assistant turns and models used, from a session transcript (JSONL). */
export function transcriptMetrics(jsonl) {
  // One API message can be split across several transcript lines; the last line
  // carries its final usage, the first its start time.
  const byId = new Map();
  let anonymous = 0;
  for (const line of jsonl.split('\n')) {
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    const message = entry?.type === 'assistant' ? entry.message : undefined;
    if (!message?.usage) continue;
    const id = message.id ?? `anon-${anonymous++}`;
    const first = byId.get(id);
    byId.set(id, {
      ts: first?.ts ?? entry.timestamp ?? null,
      model: message.model,
      usage: message.usage,
    });
  }

  const totals = { input: 0, output: 0, cache_read: 0, cache_creation: 0 };
  const messages = [];
  const models = [];
  let peak = 0;
  for (const { ts, model, usage: u } of byId.values()) {
    const row = [
      u.input_tokens ?? 0,
      u.output_tokens ?? 0,
      u.cache_read_input_tokens ?? 0,
      u.cache_creation_input_tokens ?? 0,
    ];
    totals.input += row[0];
    totals.output += row[1];
    totals.cache_read += row[2];
    totals.cache_creation += row[3];
    messages.push([ts, ...row]);
    peak = Math.max(peak, row[0] + row[2] + row[3]);
    if (model && !models.includes(model)) models.push(model);
  }
  return {
    peak_context_tokens: peak,
    turns: messages.length,
    models,
    totals,
    // [timestamp, input, output, cache_read, cache_creation] per API message.
    messages,
  };
}

// Snapshot files can hold tokens, so they get the same redaction as prompts.
const readIfExists = path =>
  existsSync(path) ? clean(readFileSync(path, 'utf8')) : undefined;

/** Global agent instructions, skills and plugin names. Never settings or env files. */
function snapshot(home) {
  const dir = join(home, '.claude');
  const skillsDir = join(dir, 'skills');
  const skills = existsSync(skillsDir)
    ? readdirSync(skillsDir)
        .filter(name => existsSync(join(skillsDir, name, 'SKILL.md')))
        .map(name => ({
          name,
          content: readIfExists(join(skillsDir, name, 'SKILL.md')),
        }))
    : [];

  let plugins = [];
  try {
    const json = JSON.parse(
      readFileSync(join(dir, 'plugins/installed_plugins.json'), 'utf8'),
    );
    plugins = Object.keys(json.plugins ?? json);
  } catch {
    // No plugins installed.
  }

  return {
    claude_md: readIfExists(join(dir, 'CLAUDE.md')),
    agents_md: readIfExists(join(dir, 'AGENTS.md')),
    skills,
    plugins,
  };
}

/**
 * Tool name plus the safe parts of its input: path, redacted command, skill name,
 * and for subagents their type and short description (never the prompt).
 */
function toolData({ tool_name, tool_input = {} }) {
  const data = { tool_name };
  const path = tool_input.file_path ?? tool_input.notebook_path;
  if (path) data.file_path = path;
  if (tool_input.command) data.command = clean(tool_input.command);
  if (tool_input.skill) data.skill = tool_input.skill;
  if (tool_name === 'Agent' || tool_name === 'Task') {
    if (tool_input.subagent_type) data.subagent_type = tool_input.subagent_type;
    if (tool_input.description) {
      data.description = clean(tool_input.description);
    }
  }
  return data;
}

/**
 * Builds the event for one hook call.
 * @param {string} name hook event name, e.g. 'PreToolUse'
 * @param {object} input the JSON Claude Code passes to the hook on stdin
 * @param {string} home the user's home directory (for the SessionStart snapshot)
 */
export function buildEvent(name, input, home) {
  const event = eventFor(name, input, home);
  // Events fired inside a subagent say which one.
  if (input.agent_id) {
    event.data = {
      ...event.data,
      agent_id: input.agent_id,
      agent_type: input.agent_type,
    };
  }
  return event;
}

function eventFor(name, input, home) {
  const base = { event: name, session_id: input.session_id };

  switch (name) {
    case 'SessionStart':
      return {
        ...base,
        data: { source: input.source, snapshot: snapshot(home) },
      };
    case 'UserPromptSubmit':
      return { ...base, data: { prompt: clean(input.prompt ?? '') } };
    case 'PreToolUse':
      return { ...base, data: toolData(input) };
    case 'PostToolUse': {
      const data = toolData(input);
      const test =
        data.command &&
        parseTestSummary(
          data.command,
          String(input.tool_response?.stdout ?? ''),
        );
      return { ...base, data: test ? { ...data, test } : data };
    }
    case 'PostToolUseFailure': {
      // A non-zero exit (e.g. a red test run) arrives here, with output in `error`.
      const data = { ...toolData(input), exit: 'nonzero' };
      const test =
        data.command &&
        parseTestSummary(data.command, String(input.error ?? ''));
      return { ...base, data: test ? { ...data, test } : data };
    }
    case 'PreCompact':
      return { ...base, data: { trigger: input.trigger } };
    case 'SessionEnd': {
      const transcript =
        input.transcript_path && readIfExistsRaw(input.transcript_path);
      return {
        ...base,
        data: {
          reason: input.reason,
          metrics: transcriptMetrics(transcript ?? ''),
        },
      };
    }
    default:
      return { ...base, data: {} };
  }
}

const readIfExistsRaw = path =>
  existsSync(path) ? readFileSync(path, 'utf8') : undefined;
