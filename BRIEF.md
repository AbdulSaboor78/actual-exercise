# Brief: bring people back

> **Heads up:** this session is logged and graded on **how** you work, not only on the result. When a Claude Code session starts, we snapshot your global agent instructions and skills (`~/.claude/CLAUDE.md`, `AGENTS.md`, skills, plugin names). We never read settings, `.env` files or secrets. You'll get a scorecard afterwards.

---

**From:** the client
**Re:** people drop off

Hey! We have a problem. People set up a budget, use it for a few weeks, then stop opening the app. When they finally come back, it's a mess: dozens of transactions with no category, categories in the red, and they have no idea where to start. Most of them give up right there.

Can we do something about that? When someone comes back after a while, the app should help them catch up instead of dumping them into the mess.

Oh, and a user emailed us saying the "uncategorized transactions" count at the top of the screen looks wrong. It shows more than they actually have. Can you look into that too?

### Must-haves

1. Opening a budget after **7 or more days away** shows a panel headed **"Welcome back"**.
2. The panel does **not** show on the very first open of a budget, or when the last visit was less than 7 days ago.
3. The panel shows how many transactions need a category. Its **"Review"** button opens a quick way to categorise them: it suggests a category for each transaction, based on the payee's past categories and the existing rules. **"Accept all"** applies every suggestion at once, and a single **"Undo"** reverts the whole batch.
4. The panel lists the categories that are **overspent this month**.
5. **"Dismiss"** hides the panel until the next time they're away.

### Notes from the team

- Store the last visit per budget on this device, in the local pref `welcomeBack.lastSeen`, as a `YYYY-MM-DD` string. Update it when the budget is opened (after deciding whether to show the panel), not when the app closes. Our QA tooling sets this pref to simulate time away, so please keep the name and format.
- Anything else the brief doesn't answer: **ask the client**. DM Aleem, not the channel.

When you're done, open a PR to the original repo. **Put your name in the PR title.**
