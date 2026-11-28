---
name: codex
description: Delegate coding, debugging, design verification, or code review tasks to the local OpenAI Codex CLI from inside Antigravity. Activate whenever the user asks to "use Codex", "ask Codex", "review with Codex", "adversarial review with Codex", "get a second opinion from Codex", or "delegate to Codex".
---

# Use Codex from Antigravity

Delegate work to the local **OpenAI Codex CLI** via the bundled cross-platform, Windows-hardened Node runner ([codex-runner.mjs](./scripts/codex-runner.mjs)). It invokes `codex exec` / `codex exec review` directly, enforces read-only sandboxing on reviews, and feeds prompts over stdin (avoiding PowerShell quoting/length limits).

## Runner Path

Resolve [codex-runner.mjs](./scripts/codex-runner.mjs) relative to this `SKILL.md` file's directory (`<skill-dir>/scripts/codex-runner.mjs`).

- **Default Antigravity global plugin install (Windows PowerShell)**:

```powershell
$runner = "$env:USERPROFILE\.gemini\config\plugins\codex\skills\codex\scripts\codex-runner.mjs"
node $runner <command> [options]
```

- **Default Antigravity global plugin install (macOS / Linux)**:

```bash
RUNNER="$HOME/.gemini/config/plugins/codex/skills/codex/scripts/codex-runner.mjs"
node "$RUNNER" <command> [options]
```

*(If this skill is installed in another location such as `~/.agents/skills/codex` or `<workspace>/.agents/skills/codex`, point `$runner` to `scripts/codex-runner.mjs` alongside this `SKILL.md`.)*

Always pass `--cwd "<target-repo-path>"` when operating on a repository outside the current shell working directory.

## Commands

| User intent | Command |
| :--- | :--- |
| Check Codex install & login | `node $runner setup` |
| Read-only review of uncommitted changes | `node $runner review --cwd "<repo>"` |
| Read-only review against a base branch | `node $runner review --cwd "<repo>" --base main` |
| Adversarial / focused design review (read-only; works on clean repos too when focus is given) | `node $runner adversarial-review --cwd "<repo>" --stdin` |
| Delegate diagnosis / blind review (read-only) | `node $runner task --cwd "<repo>" --stdin` |
| Delegate file edits (`workspace-write`) | `node $runner task --cwd "<repo>" --write --stdin` |
| Continue previous Codex session | `node $runner task --cwd "<repo>" --resume-last --stdin` |
| Standalone terminal background jobs (filtered to `--cwd` by default; pass `--all` for all dirs) | `node $runner status [id] [--all]` / `result [id]` / `cancel [id]` |

Useful optional flags on `task`, `review`, `adversarial-review`:
- `--model <name>` / `--effort <none|minimal|low|medium|high|xhigh|max|ultra>`: override Codex model or reasoning effort when requested.
- `--prompt-file "<path>"` or `--stdin`: **preferred** for multi-line or non-ASCII prompts so PowerShell never mangles quotes or newlines (`--prompt-file` requires valid UTF-8 or UTF-16LE/BE BOM; when saving with Windows PowerShell 5.1 `Set-Content`, always add `-Encoding UTF8`).
- `--codex-home "<dir>"`: optional isolated `CODEX_HOME` directory if targeting a separate GPT account.
- `--background`: **only for standalone terminal usage** — do **not** pass `--background` inside Antigravity `run_command` (the host reaps detached child trees when the command exits).

## Passing Multi-Line Prompts Safely (PowerShell)

```powershell
@'
Review src/auth/session.ts for race conditions and token refresh edge cases.
Focus strictly on runtime logic, security boundaries, and data consistency.
'@ | node $runner task --cwd "D:\path\to\repo" --stdin
```

Or save to a UTF-8 file (`Set-Content -Path $f -Value $prompt -Encoding UTF8`) and pass `--prompt-file "$f"`.
*(Note: Antigravity's `run_command` and PowerShell 7 already pipe UTF-8 cleanly; if piping Chinese/non-ASCII text to `--stdin` from a standalone legacy Windows PowerShell 5.1 window, set `$OutputEncoding = [Text.UTF8Encoding]::new($false)` first.)*

## Operating Rules

1. **Prompt shaping**: Before forwarding a complex task, consult [prompting.md](./references/prompting.md) to state the concrete goal, target files/symbols, constraints, and acceptance check without pre-solving the task.
2. **Sandbox discipline**: Keep reviews and investigations **read-only** by default. Only add `--write` when the user clearly asks Codex to modify files.
3. **Foreground + native async in Antigravity**: Always invoke `codex-runner.mjs` in **foreground mode** from Antigravity's `run_command`, relying on Antigravity's native async command execution (low `WaitMsBeforeAsync` + reactive completion wakeup) for long tasks. Never use `--background` from `run_command`.
4. **Verbatim reporting**: Surface Codex's findings/output faithfully without silently rewriting its judgment; clearly distinguish Codex's findings from your own verification.
5. **Adversarial review focus**: Keep reviews anchored to runtime behavior, security boundaries, protocol contracts, and data consistency—never chase contrived malformed-text nitpicks on helper scripts or human-edited configs.
6. **Failure handling**: If `setup` or a run reports Codex missing, unauthenticated, or out of credits, stop and tell the user to check `codex login` or switch accounts in CC Switch.
