![Codex Skill for Antigravity](assets/codex-skill-banner.svg)

# Codex Skill for Antigravity

[简体中文](README.md) | English

`codex-skill-antigravity` is a pure skill plugin for Google Antigravity. It lets the Antigravity main Agent delegate read-only code reviews, adversarial design critiques, and coding tasks to your local OpenAI Codex CLI. The repository registers zero custom agents and loads `SKILL.md` only when you ask for Codex. That keeps quota usage at 1x.

It requires Node.js 18.18 or later and OpenAI Codex CLI 0.172 or later on Windows, macOS, and Linux. Current version is [v0.3.3](plugin.json) under the [MIT](LICENSE) license.

## Why this project

Delegating blind code reviews, adversarial critiques, or debugging tasks from Google Antigravity 2.0 Desktop, IDE, or `agy` CLI to local OpenAI Codex CLI runs into three concrete issues in existing setups.

1. Plugins ported from Claude Code often ship an `agents/` directory. In Antigravity, custom agents incur a 4x quota multiplier and clutter the agent selector.
2. Newer Codex CLI versions removed the standalone `codex mcp-server` subcommand. Third-party MCP wrappers add a daemon layer that times out on 1 to 3 minute reviews or refactors.
3. Upstream ports fail on Windows with `codex-cli 0.172+`. Node 24 throws `EINVAL` when spawning `.cmd` shims directly. `codex exec review --uncommitted` no longer accepts a custom `[PROMPT]`. `codex exec resume --last` rejects `-C` and `-s`. PowerShell 5.1 corrupts non-ASCII text unless encoding is validated. Plain `review` inherits `danger-full-access` from user config unless locked explicitly.

### Comparison

| Aspect | This repo (pure skill) | Ported plugins with `agents/` | Third-party MCP wrappers | Ad-hoc raw CLI commands |
| :--- | :--- | :--- | :--- | :--- |
| Antigravity quota multiplier | 1x on main Agent | 4x on custom Agent | 1x | 1x |
| Windows and Node 24 `.cmd` handling | Direct `codex.js` spawn | `EINVAL` or console flashes | Wrapper dependent | Quoting and newline errors |
| 1 to 3 minute task stability | Native host async wakeup | `--background` child reaped | Frequent MCP timeouts | Stable |
| Read-only review sandbox lock | Forced `read-only` | Inherits global config | Varies | Easy to omit flags |
| `codex-cli 0.172+` support | Verified end to end | Argument conflicts | Often lags CLI releases | Inconsistent |

## What it does

### Pure skill loading

- The plugin declares `agents: 0, skills: 1`. The main Agent loads `SKILL.md` only when your message references Codex. It adds no background context and no 4x agent charge.
- All runner scripts stay inside `skills/codex/scripts/`. The same repository works for Antigravity plugin installs and `npx skills add`.

### Windows and Codex 0.172+ hardening

- The runner parses `.cmd` shims created by npm, pnpm, and yarn, handles `%dp0%`, `%~dp0`, and quoted paths with spaces, and spawns `codex.js` directly via `node` with `windowsHide: true`. That eliminates `EINVAL`, `[DEP0190]`, and console window flashes.
- Prompts accept `--stdin` or `--prompt-file`. The decoder reads UTF-16LE and UTF-16BE by BOM and validates UTF-8 with `fatal: true` so CP936 mojibake from PowerShell 5.1 fails immediately.

### Sandbox locks and option safety

- Plain `review` injects `-c sandbox_mode="read-only"` so a global `danger-full-access` config cannot turn a review into a write session.
- Option parsing stops at the first positional token. That prevents `--write` inside prompt text from escalating permissions. Empty option values like `--cwd ""` raise an error instead of falling back. `--resume-last` supports verified bidirectional sandbox changes between runs.

### Review, adversarial critique, and delegation

- Supports uncommitted diffs, branch diffs with automatic detection of `origin/HEAD`, `main`, or `master`, and `adversarial-review` against committed design docs in clean repositories.
- Supports `--effort` levels through `max` and `ultra`, extracts clean final answers via `-o`, and provides a TOCTOU-safe job store plus Windows `taskkill /T /F` tree cleanup for standalone terminal background jobs.

## Architecture

```mermaid
flowchart LR
    U["Natural Language Prompt"] --> M["Antigravity Main Agent (1x Quota)"]
    M -->|"Progressive Disclosure"| S["skills/codex/SKILL.md"]
    S -->|"stdin + Sandbox Lock"| R["codex-runner.mjs (Direct Node)"]
    R -->|"codex exec / exec review -o"| C["Local OpenAI Codex CLI (0.172+)"]
    C -->|"Verbatim Final Output"| M
```

## Installation

### Prerequisites

- Node.js 18.18 or later.
- OpenAI Codex CLI 0.172 or later. Install it with `npm install -g @openai/codex`.
- An authenticated session via `codex login` with a ChatGPT subscription or OpenAI API key.

### Antigravity global plugin install

This method allows in-place updates with `git pull`.

Windows PowerShell:

```powershell
git clone https://github.com/kk3ya03-star/codex-skill-antigravity.git "$env:USERPROFILE\.gemini\config\plugins\codex"
```

macOS and Linux:

```bash
git clone https://github.com/kk3ya03-star/codex-skill-antigravity.git ~/.gemini/config/plugins/codex
```

Update later:

```powershell
git -C "$env:USERPROFILE\.gemini\config\plugins\codex" pull
```

### Install with agy CLI

```bash
git clone https://github.com/kk3ya03-star/codex-skill-antigravity.git
agy plugin install ./codex-skill-antigravity
agy plugin validate ./codex-skill-antigravity --strict
```

### Install as a standalone skill

```bash
npx skills add kk3ya03-star/codex-skill-antigravity
```

### Verify setup

Ask Antigravity "Check if Codex is set up", or run the check directly:

```powershell
node "$env:USERPROFILE\.gemini\config\plugins\codex\skills\codex\scripts\codex-runner.mjs" setup
```

`Ready: YES` confirms the CLI path and authentication state are valid.

## Usage guide

### Natural language triggers

Stay on Antigravity's default main Agent and ask for Codex directly:

| Prompt | Runner command | Sandbox |
| :--- | :--- | :--- |
| "Is Codex set up?" | `codex-runner.mjs setup` | Read-only check |
| "Review my uncommitted changes with Codex" | `codex-runner.mjs review --cwd "<repo>"` | Forced `read-only` |
| "Have Codex review this branch against `main`" | `codex-runner.mjs review --cwd "<repo>" --base main` | Forced `read-only` |
| "Run an adversarial Codex review on this architecture" | `codex-runner.mjs adversarial-review --cwd "<repo>" --stdin` | Forced `read-only` |
| "Ask Codex to diagnose the failure in `tests/auth.test.ts`" | `codex-runner.mjs task --cwd "<repo>" --stdin` | Default `read-only` |
| "Delegate fixing `src/parser.ts` edge cases to Codex" | `codex-runner.mjs task --cwd "<repo>" --write --stdin` | `workspace-write` |
| "Have Codex continue from its previous run" | `codex-runner.mjs task --cwd "<repo>" --resume-last --stdin` | Explicit sandbox |

### Switching multiple GPT accounts

- If you manage ChatGPT official accounts with [CC Switch](https://github.com/farion1231/cc-switch), switching accounts from the tray takes effect on the next Antigravity run without restarting terminals because each `codex exec` call starts a fresh CLI process.
- If you isolate accounts in separate directories, pass `--codex-home "<dir>"` to override `CODEX_HOME` for that single run.

### Runner CLI reference

| Command | Purpose | Common flags |
| :--- | :--- | :--- |
| `setup` | Verify Codex CLI resolution and auth status | `--json`, `--codex-home <dir>` |
| `review` | Read-only git diff code review | `--cwd <dir>`, `--base <ref>`, `--scope auto\|working-tree\|branch`, `--model`, `--effort` |
| `adversarial-review` | Steerable design-challenge review, also works on clean repos with focus | `--cwd <dir>`, `--base <ref>`, `--model`, `--effort`, `--stdin`, `--prompt-file <path>` |
| `task` | Delegate diagnosis, blind review, or file edits | `--cwd <dir>`, `--write`, `--resume-last`, `--fresh`, `--model`, `--effort`, `--sandbox`, `--stdin`, `--prompt-file` |
| `status`, `result`, `cancel` | Manage standalone terminal `--background` jobs | `[job-id]`, `--cwd <dir>`, `--all`, `--codex-home <dir>` |

## Layout

```text
codex-skill-antigravity/
├── plugin.json                              # Antigravity plugin manifest (agents: 0, skills: 1)
├── assets/
│   ├── logo.svg                             # Square plugin vector icon
│   └── codex-skill-banner.svg               # Repository header SVG banner
├── skills/
│   └── codex/
│       ├── SKILL.md                         # Main progressive-disclosure skill
│       ├── references/
│       │   └── prompting.md                 # On-demand GPT-5/6 prompt guide
│       └── scripts/
│           ├── codex-runner.mjs             # Main runner entrypoint
│           └── lib/
│               ├── codex.mjs                # Direct Windows codex.js spawn and sandbox args
│               ├── git.mjs                  # Git target detection and error differentiation
│               └── jobs.mjs                 # TOCTOU-safe job store and process-tree kill
├── README.md                                # Simplified Chinese README
├── README_EN.md                             # English README
└── LICENSE                                  # MIT License
```

## FAQ

<details>
<summary>Do I need to switch Antigravity's Agent picker after installing?</summary>

No. This repository ships a pure skill with zero custom agents (`agents: 0`). Stay on the default main Agent. Codex runs only when you mention it, and normal chats incur no extra cost.
</details>

<details>
<summary>How do I avoid encoding issues with non-ASCII prompts on Windows PowerShell 5.1?</summary>

- Inside Antigravity, `run_command` pipes UTF-8 to `--stdin` directly.
- With `--prompt-file`, always pass `-Encoding UTF8` when saving files via PowerShell 5.1 `Set-Content`. Without it, PowerShell writes legacy codepage bytes, which the runner rejects rather than sending corrupted text. UTF-16LE files written by `>` or `Out-File` decode automatically via BOM.
- In a standalone PowerShell 5.1 window, run `$OutputEncoding = [Text.UTF8Encoding]::new($false)` before piping non-ASCII text to `--stdin`, or use PowerShell 7 (`pwsh`).
</details>

<details>
<summary>Why should I avoid <code>--background</code> inside Antigravity's <code>run_command</code>?</summary>

On Windows, Antigravity kills detached child process trees when a `run_command` shell exits. `SKILL.md` therefore runs `codex-runner.mjs` in foreground mode inside Antigravity and relies on Antigravity's own async command runner to wake up when long Codex jobs finish. `--background`, `status`, `result`, and `cancel` are intended for standalone terminals.
</details>

## Credits and license

- Adapted and hardened for Windows from [vacuityv/codex-plugin-antigravity](https://github.com/vacuityv/codex-plugin-antigravity), inspired by OpenAI's [openai/codex-plugin-cc](https://github.com/openai/codex-plugin-cc).
- Licensed under the [MIT License](./LICENSE).
