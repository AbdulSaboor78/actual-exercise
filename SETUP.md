# Setup (do this before the test starts)

Do this before you start on the brief.

1. **Install the tools:** Node 22.18+ (`.nvmrc` pins the exact version), Yarn (`corepack enable`), `jq`, and Claude Code.
2. **Fork** this repo on GitHub, then clone **your fork**.
3. Run `yarn install` at the repo root. It takes a few minutes.
4. Run `yarn start` and open the URL it prints. Click **"Try the demo"** and check the app loads. Then stop the server.
5. **Logging token:** Aleem sent you a personal token by DM. Save it:

   ```bash
   mkdir -p .workflow-test && echo "<your token>" > .workflow-test/token
   ```

   `.workflow-test/` is gitignored, so your token never gets committed.

6. **Check logging works:**

   ```bash
   node scripts/workflow-log/smoke.mjs
   ```

   You should see `logging OK`. Anything else: message Aleem.

7. Open Claude Code in the repo once (CLI or T3 Code). If it asks you to approve the project's hooks, approve them.
8. **Don't** read `BRIEF.md` in depth until you're ready to start.

## During the test

- Work the way you'd work on a real ticket. Your own workflow, prompts and skills are all fine. Nobody expects you to follow one particular method; good engineering is what counts.
- Matt Pocock's skills come pre-installed in `.claude/skills/` if you want them: `grill-me`, `to-spec`, `to-tickets`, `tdd`, `improve-codebase-architecture` and `code-review`. His local issue-tracker setup is in `docs/agents/`.
- Watch the team channel: the client may send updates.
