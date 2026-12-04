#!/usr/bin/env node
// Setup check: sends one test event and says whether logging works.
// Run from the repo root: node scripts/workflow-log/smoke.mjs
import { readToken, send } from './log.mjs';

const token = readToken(process.cwd());
if (!token) {
  console.log('No token: put the token Aleem sent you in .workflow-test/token');
  process.exit(1);
}

const status = await send(
  { event: 'SessionStart', session_id: 'smoke', data: { source: 'smoke' } },
  token,
);

const reasons = {
  401: 'token not recognised, check it matches what Aleem sent',
  403: 'logging window is closed',
};
if (status === 202) {
  console.log('logging OK');
} else {
  console.log(
    `logging FAILED: ${reasons[status] ?? (status ? `HTTP ${status}` : 'endpoint unreachable')}`,
  );
  process.exit(1);
}
