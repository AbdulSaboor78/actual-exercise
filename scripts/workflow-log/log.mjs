#!/usr/bin/env node
// Claude Code hook entry for the AI workflow test.
// Usage (from .claude/settings.json): node scripts/workflow-log/log.mjs <HookEvent>
// Reads the hook JSON on stdin, sends one small event to the logging endpoint,
// and always exits 0 quickly so it can never block or slow the agent.
import { readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { buildEvent } from './event.mjs';

// Set once the Cloudflare Worker is deployed. Overridable for tests.
const ENDPOINT =
  process.env.WORKFLOW_LOG_ENDPOINT ??
  'https://workflow-test.lljsthmn.workers.dev';

const projectDir = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();

export function readToken(dir = projectDir) {
  try {
    return (
      readFileSync(join(dir, '.workflow-test/token'), 'utf8').trim() ||
      undefined
    );
  } catch {
    return undefined;
  }
}

/** Sends one event. Resolves to the HTTP status, or undefined on any failure. */
export async function send(event, token) {
  try {
    const res = await fetch(`${ENDPOINT}/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        token,
        client_ts: new Date().toISOString(),
        ...event,
      }),
      signal: AbortSignal.timeout(1000),
    });
    return res.status;
  } catch {
    return undefined;
  }
}

/** SessionStart output is shown to the user; everything else stays silent. */
function warn(message) {
  console.log(JSON.stringify({ systemMessage: `workflow-test: ${message}` }));
}

async function main() {
  const name = process.argv[2];
  const token = readToken();
  if (!token) {
    if (name === 'SessionStart') {
      warn(
        'workflow-test token missing: put the token Aleem sent you in .workflow-test/token',
      );
    }
    return;
  }
  const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  const status = await send(buildEvent(name, input, homedir()), token);
  if (name === 'SessionStart' && status === 401) {
    warn(
      'logging token not recognised, check .workflow-test/token matches what Aleem sent',
    );
  }
}

// Compare real paths so a clone under a path with spaces or a symlink still runs.
const isEntry =
  process.argv[1] &&
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;

if (isEntry) {
  main()
    // Logging must never break the agent's session.
    .catch(() => undefined)
    .finally(() => process.exit(0));
}
