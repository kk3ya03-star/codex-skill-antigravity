<div align="center">

<img src="assets/codex-skill-banner.svg" alt="Codex Skill for Antigravity" width="100%" />

<br />

<h1>Codex Skill for Antigravity</h1>

<p>
  <strong>A lightweight OpenAI Codex CLI companion skill for Google Antigravity (Pure Skill · 1x Quota)</strong><br />
  Read-Only Code Review · Adversarial Design Critique · Task Delegation · Windows &amp; PowerShell Hardened · Bidirectional Sandbox Transitions
</p>

<p>
  <a href="plugin.json"><img src="https://img.shields.io/badge/version-v0.3.3-38BDF8?style=flat-square" alt="version v0.3.3" /></a>
  <a href="#why-this-project"><img src="https://img.shields.io/badge/Antigravity-Pure%20Skill%20%C2%B7%201x%20Quota-10B981?style=flat-square" alt="Antigravity Pure Skill 1x Quota" /></a>
  <img src="https://img.shields.io/badge/Codex%20CLI-%3E%3D0.172-6366F1?style=flat-square" alt="Codex CLI >= 0.172" />
  <img src="https://img.shields.io/badge/Node-%3E%3D18.18-8B5CF6?style=flat-square" alt="Node >= 18.18" />
  <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-475569?style=flat-square" alt="Platform" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-64748B?style=flat-square" alt="MIT License" /></a>
</p>

<p>
  <a href="README.md">简体中文</a> ·
  <strong>English</strong> ·
  <a href="#why-this-project">Why</a> ·
  <a href="#key-highlights">Highlights</a> ·
  <a href="#installation">Install</a> ·
  <a href="#usage-guide">Usage</a> ·
  <a href="#faq">FAQ</a>
</p>

</div>

---

## Why This Project?

If you want **Google Antigravity** (2.0 Desktop App, IDE, or `agy` CLI) to delegate blind code reviews, adversarial design critiques, or debugging tasks directly to your local **OpenAI Codex CLI**, existing options run into three practical walls:

1. **Custom Agents trigger 4x quota overhead**: Ports that carry over Claude Code's `agents/` directory register custom Agents in Antigravity, costing **4x quota** and cluttering the Agent picker.
2. **Official `codex mcp-server` has been removed**: Newer Codex CLI releases dropped the standalone `mcp-server` subcommand, and third-party MCP wrappers add an extra daemon layer that frequently times out on 1–3 minute deep reviews or refactors.
3. **Windows + `codex-cli 0.172+` breakage in upstream ports**: Node 24 throws `EINVAL` when spawning `.cmd` shims without shell handling; `codex exec review --uncommitted` is now mutually exclusive with `[PROMPT]`; `codex exec resume --last` rejects `-C`/`-s`; PowerShell 5.1 causes silent encoding corruption; and plain `review` inherits `danger-full-access` from user config unless explicitly locked.

### Approach Comparison

| Dimension | **This Repo (Pure Skill)** | Ported Plugins with `agents/` | Third-Party Codex MCP Wrappers | Ad-Hoc Raw CLI Commands |
| :--- | :---: | :---: | :---: | :---: |
| **Antigravity Quota Multiplier** | **1x (Main Agent native)** | ⚠️ 4x (Custom Agent) | 1x | 1x |
| **Windows / Node 24 `.cmd` Safety** | ✅ Direct `codex.js` spawn | ❌ `EINVAL` / popup flashes | ⚠️ Wrapper-dependent | ⚠️ Quoting & newline hazards |
| **1–3 Min Long-Task Reliability** | ✅ Host native async wakeup | ⚠️ `--background` reaped | ❌ Frequent MCP timeouts | ✅ Reliable |
| **OS-Level Read-Only Review Lock** | ✅ Forced `read-only` | ❌ Inherits global config | Varies | ⚠️ Easy to forget flags |
| **`codex-cli 0.172+` Compatibility** | ✅ Live-verified end-to-end | ❌ Argument collisions | ⚠️ Often lags CLI | Hit-or-miss |

---

## Key Highlights

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>⚡ Pure Skill · Zero 4x Custom-Agent Overhead</h3>
      <ul>
        <li><strong>Strict <code>agents: 0, skills: 1</code></strong>: No custom agents bundled. The main Agent progressively loads <code>SKILL.md</code> only when you ask for Codex.</li>
        <li><strong>Self-contained layout</strong>: Runner scripts live inside <code>skills/codex/scripts/</code>, working seamlessly for both <strong>Antigravity plugin installs</strong> and <strong><code>npx skills add</code></strong>.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🪟 Windows &amp; Codex 0.172+ Hardened</h3>
      <ul>
        <li><strong>Direct <code>codex.js</code> execution</strong>: Resolves npm / pnpm / yarn <code>.cmd</code> shims (<code>%dp0%</code>, <code>%~dp0</code>, quoted paths with spaces) directly via <code>node</code> with <code>windowsHide: true</code> — zero <code>EINVAL</code> or <code>[DEP0190]</code>.</li>
        <li><strong>Strict encoding protection</strong>: Supports <code>--stdin</code> and <code>--prompt-file</code> with UTF-16LE/BE BOM decoding and <code>fatal: true</code> UTF-8 validation to stop CP936 mojibake cold.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🛡️ OS-Level Sandbox Lock &amp; Anti-Escalation</h3>
      <ul>
        <li><strong>Locked read-only reviews</strong>: Plain <code>review</code> explicitly injects <code>-c sandbox_mode="read-only"</code> so global <code>danger-full-access</code> config can never escalate a review.</li>
        <li><strong>Safe option parsing</strong>: Stops parsing flags at the first positional arg (preventing embedded <code>--write</code> in prompts from escalating), rejects empty value flags (<code>--cwd ""</code>), and supports OS-verified bidirectional <code>--resume-last</code> sandbox changes.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🎯 Review · Adversarial Critique · Delegation</h3>
      <ul>
        <li><strong>Full review coverage</strong>: Uncommitted working-tree diffs, branch diffs (auto-detecting <code>origin/HEAD</code> / <code>main</code> / <code>master</code>), and committed design <code>adversarial-review</code> on clean repos.</li>
        <li><strong>Full effort tiers &amp; clean outputs</strong>: Supports <code>--effort</code> up to <code>max</code> / <code>ultra</code>, captures clean final answers via <code>-o</code>, and includes a TOCTOU-safe job store + Windows <code>taskkill /T /F</code> cleanup for standalone terminals.</li>
      </ul>
    </td>
  </tr>
</table>

---

## Architecture

```mermaid
flowchart LR
    U["Natural Language Prompt"] --> M["Antigravity Main Agent (1x Quota)"]
    M -->|"Progressive Disclosure"| S["skills/codex/SKILL.md"]
    S -->|"stdin + Sandbox Lock"| R["codex-runner.mjs (Direct Node)"]
    R -->|"codex exec / exec review -o"| C["Local OpenAI Codex CLI (0.172+)"]
    C -->|"Verbatim Final Output"| M
```

---

## Installation

### Prerequisites

- **Node.js** `>= 18.18`
- **OpenAI Codex CLI**: `npm install -g @openai/codex` (`0.172+` recommended)
- **Authenticated session**: run `codex login` (ChatGPT subscription or OpenAI API key)

### Option 1: Antigravity Global Plugin (Recommended — supports in-place `git pull`)

**Windows PowerShell:**
```powershell
git clone https://github.com/kk3ya03-star/codex-skill-antigravity.git "$env:USERPROFILE\.gemini\config\plugins\codex"
```

**macOS / Linux:**
```bash
git clone https://github.com/kk3ya03-star/codex-skill-antigravity.git ~/.gemini/config/plugins/codex
```

**Update later:**
```powershell
git -C "$env:USERPROFILE\.gemini\config\plugins\codex" pull
```

### Option 2: `agy` CLI

```bash
git clone https://github.com/kk3ya03-star/codex-skill-antigravity.git
agy plugin install ./codex-skill-antigravity
agy plugin validate ./codex-skill-antigravity --strict
```

### Option 3: Standalone Agent Skill (`skills.sh`)

```bash
npx skills add kk3ya03-star/codex-skill-antigravity
```

### Verify Setup

Ask Antigravity **"Check if Codex is set up"**, or run directly:

```powershell
node "$env:USERPROFILE\.gemini\config\plugins\codex\skills\codex\scripts\codex-runner.mjs" setup
```

`Ready: YES` confirms your CLI path and login state are ready.

---

## Usage Guide

### 1. Natural Language Triggers (Stay on the Main Agent)

Keep using Antigravity's default **Main Agent** and simply mention Codex:

| What you ask Antigravity | Underlying runner command | Sandbox |
| :--- | :--- | :---: |
| "Is Codex set up?" | `codex-runner.mjs setup` | Read-only check |
| "Review my uncommitted changes with Codex" | `codex-runner.mjs review --cwd "<repo>"` | Forced `read-only` |
| "Have Codex review this branch against `main`" | `codex-runner.mjs review --cwd "<repo>" --base main` | Forced `read-only` |
| "Run an adversarial Codex review on this architecture" | `codex-runner.mjs adversarial-review --cwd "<repo>" --stdin` | Forced `read-only` |
| "Ask Codex to diagnose the failure in `tests/auth.test.ts`" | `codex-runner.mjs task --cwd "<repo>" --stdin` | Default `read-only` |
| "Delegate fixing `src/parser.ts` edge cases to Codex" | `codex-runner.mjs task --cwd "<repo>" --write --stdin` | `workspace-write` |
| "Have Codex continue from its previous run" | `codex-runner.mjs task --cwd "<repo>" --resume-last --stdin` | Explicit sandbox |

### 2. Multi-Account Workflow with CC Switch

- **Instant tray switching (no restarts)**: Because every `codex exec` call launches a fresh CLI process, switching your ChatGPT official account card in [CC Switch](https://github.com/farion1231/cc-switch) takes effect immediately on the very next Antigravity delegation.
- **Parallel isolated accounts**: Pass `--codex-home "<dir>"` to target an isolated `CODEX_HOME` profile for a specific invocation.

### 3. Runner CLI Reference

| Command | Purpose | Common Flags |
| :--- | :--- | :--- |
| `setup` | Verify Codex CLI resolution & auth status | `--json`, `--codex-home <dir>` |
| `review` | Read-only git diff code review | `--cwd <dir>`, `--base <ref>`, `--scope auto\|working-tree\|branch`, `--model`, `--effort` |
| `adversarial-review` | Steerable design-challenge review (also works on clean repos with focus) | `--cwd <dir>`, `--base <ref>`, `--model`, `--effort`, `--stdin` / `--prompt-file <path>` |
| `task` | Delegate diagnosis, blind review, or file edits | `--cwd <dir>`, `--write`, `--resume-last`, `--fresh`, `--model`, `--effort`, `--sandbox`, `--stdin` / `--prompt-file` |
| `status` / `result` / `cancel` | Manage standalone terminal `--background` jobs | `[job-id]`, `--cwd <dir>`, `--all`, `--codex-home <dir>` |

---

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
│       │   └── prompting.md                 # On-demand GPT-5/6 prompt-shaping guide
│       └── scripts/
│           ├── codex-runner.mjs             # Main runner entrypoint
│           └── lib/
│               ├── codex.mjs                # Direct Windows codex.js spawn & sandbox args
│               ├── git.mjs                  # Git target detection & error differentiation
│               └── jobs.mjs                 # TOCTOU-safe job store & process-tree kill
├── README.md                                # Simplified Chinese README
├── README_EN.md                             # English README
└── LICENSE                                  # MIT License
```

---

## FAQ

<details>
<summary><strong>Q1: Do I need to switch Antigravity's Agent picker after installing?</strong></summary>

No. This repository intentionally ships a **pure Skill** with zero custom agents (`agents: 0`). Stay on the default Main Agent — Codex is only invoked when you explicitly mention it, so normal chats incur zero extra overhead.
</details>

<details>
<summary><strong>Q2: How do I avoid encoding issues with non-ASCII prompts on Windows PowerShell 5.1?</strong></summary>

- **Inside Antigravity**: `run_command` pipes UTF-8 cleanly to `--stdin`.
- **With `--prompt-file`**: Always pass `-Encoding UTF8` when saving via PowerShell 5.1 `Set-Content` (otherwise PowerShell writes legacy codepage bytes, which the runner strictly rejects rather than sending mojibake); UTF-16LE files from `>` / `Out-File` are automatically decoded via BOM.
- **In a standalone legacy PowerShell 5.1 window**: Run `$OutputEncoding = [Text.UTF8Encoding]::new($false)` before piping non-ASCII text to `--stdin`, or use PowerShell 7 (`pwsh`).
</details>

<details>
<summary><strong>Q3: Why shouldn't I use <code>--background</code> inside Antigravity's <code>run_command</code>?</strong></summary>

On Windows, Antigravity terminates detached child process trees when a `run_command` shell exits. `SKILL.md` therefore runs `codex-runner.mjs` in **foreground mode** inside Antigravity and lets Antigravity's own native async command runner wait for long Codex jobs (with automatic wakeup and zero polling). `--background` + `status/result/cancel` remain available for standalone terminal usage.
</details>

---

## Credits & License

- Adapted and Windows-hardened from [`vacuityv/codex-plugin-antigravity`](https://github.com/vacuityv/codex-plugin-antigravity) (inspired by OpenAI's [`openai/codex-plugin-cc`](https://github.com/openai/codex-plugin-cc)).
- Licensed under the **[MIT License](./LICENSE)**.
