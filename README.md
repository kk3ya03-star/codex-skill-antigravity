# Codex Skill for Antigravity (`codex-skill-antigravity`)

[中文说明](#中文说明) | [English](#english)

---

## 中文说明

让 **Google Antigravity**（2.0 桌面端 / IDE / `agy` CLI）直接指挥本地 **OpenAI Codex CLI** 完成代码审查、对抗式设计质询、盲审与编码任务委派。

### 为什么采用「纯 Skill」设计（不含自定义 Agent）

- **规避 Antigravity 自定义 Agent 的 4 倍扣费**：本仓库刻意**不包含 `agents/` 目录**，仅通过轻量渐进式加载的 `skills/codex/SKILL.md` 赋能主 Agent 按需调用本地 `codex-runner.mjs`。
- **自包含目录结构**：所有脚本封装在 `skills/codex/scripts/` 下，一套仓库同时兼容 **Antigravity 插件安装** 与 **`npx skills add` 独立 Skill 安装**。

### 核心特性与 Windows / `codex-cli 0.172+` 加固

- **Windows 原生直跑**：自动解析 npm / pnpm / yarn 的 `codex.cmd` 垫片（兼容 `%dp0%`、`%~dp0` 与引号内带空格路径），直接用当前 `node` 拉起底层 `codex.js` 并设置 `windowsHide: true`，彻底规避 Node 24 调 `.cmd` 的 `EINVAL` / `[DEP0190]` 与 `cmd.exe` 转义风险。
- **严格只读沙箱与 CLI 兼容**：
  - 普通 `review` 强制附加 `-c sandbox_mode="read-only"`，即便全局 `config.toml` 配了 `danger-full-access` 也不会越界写文件。
  - `adversarial-review` 与带自定义关注点的 `review` 改走只读 `codex exec -s read-only -o <file> -`，绕开 `codex-cli 0.172+` 中 `--uncommitted`/`--base` 与 `[PROMPT]` 互斥报错，并支持在干净仓库中针对已提交设计/文档做对抗审查。
  - `task --resume-last` 去掉 `codex exec resume` 不支持的 `-C`/`-s`，改由 `cwd` + `-c sandbox_mode=...` 实现 OS 级双向沙箱升降权。
  - 完整支持 `--effort`（`none` / `minimal` / `low` / `medium` / `high` / `xhigh` / `max` / `ultra`）。
- **参数安全与编码保护**：
  - 遇到首个位置参数即停止解析 flag，彻底阻断 prompt 中出现 `--write` 引发静默提权；拒绝 `--cwd ""` / `--base ""` 等空值静默回落；正确解析 `--write=false`。
  - `--stdin` / `--prompt-file` 严格校验 UTF-8（拦截 PowerShell 5.1 漏加 `-Encoding UTF8` 产生的 CP936 乱码）并自动兼容 UTF-16LE/BE BOM。
- **适配 Antigravity 异步机制**：在 Antigravity 内默认走前台模式 + 宿主原生异步命令；独立终端下仍支持 `--background` 与 TOCTOU-safe 任务状态机（`status` / `result` / `cancel` + Windows `taskkill /T /F` 进程树清理）。

### 前置依赖

- **Node.js** `>= 18.18`
- **OpenAI Codex CLI**：`npm install -g @openai/codex`
- 已完成登录：`codex login`（ChatGPT 订阅或 OpenAI API Key）

### 安装方式（三选一）

#### 方式 1：作为 Antigravity 全局插件安装（推荐，支持 `git pull` 原地更新）

**Windows PowerShell：**
```powershell
git clone https://github.com/kk3ya03-star/codex-skill-antigravity.git "$env:USERPROFILE\.gemini\config\plugins\codex"
```

**macOS / Linux：**
```bash
git clone https://github.com/kk3ya03-star/codex-skill-antigravity.git ~/.gemini/config/plugins/codex
```

#### 方式 2：使用 `agy` CLI 安装

```bash
git clone https://github.com/kk3ya03-star/codex-skill-antigravity.git
agy plugin install ./codex-skill-antigravity
agy plugin validate ./codex-skill-antigravity --strict
```

#### 方式 3：作为独立 Agent Skill 安装（`skills.sh`）

```bash
npx skills add kk3ya03-star/codex-skill-antigravity
```

### 日常使用

安装后在 Antigravity 对话中**保持使用主 Agent**，直接用自然语言触发：

- “检查一下 Codex 配置好了没有”
- “让 Codex 审查一下当前未提交的代码改动”
- “用 Codex 对当前分支相对 `main` 的改动做一次对抗式设计审查”
- “把 `tests/auth.test.ts` 的失败问题交给 Codex 排查（只读）”
- “让 Codex 修改 `src/parser.ts` 修好边界 bug，并用 `high` 推理强度”

### Runner CLI 参考

| 命令 | 作用 | 常用参数 |
| :--- | :--- | :--- |
| `setup` | 检查 Codex CLI 与登录状态 | `--json`, `--codex-home <dir>` |
| `review` | 只读代码审查 | `--cwd <dir>`, `--base <ref>`, `--scope auto\|working-tree\|branch`, `--model`, `--effort` |
| `adversarial-review` | 只读对抗式设计审查（支持干净仓库传焦点） | `--cwd <dir>`, `--base <ref>`, `--stdin` / `--prompt-file <path>` |
| `task` | 委派排查或改代码任务 | `--cwd <dir>`, `--write`, `--resume-last`, `--model`, `--effort`, `--stdin` / `--prompt-file` |
| `status` / `result` / `cancel` | 管理独立终端的 `--background` 后台任务 | `[job-id]`, `--cwd <dir>`, `--all`, `--codex-home <dir>` |

---

## English

A **pure Skill** (no custom `agents/`, avoiding Antigravity's 4x custom-agent quota overhead) that lets **Google Antigravity** (2.0 app, IDE, or `agy` CLI) delegate read-only code reviews, adversarial design reviews, and coding tasks to your local **OpenAI Codex CLI**.

### Highlights

- **Zero custom-agent overhead**: Ships `skills/codex/` only (`agents: 0, skills: 1`), activated progressively by the main Agent when you mention Codex.
- **Self-contained layout**: Scripts live under `skills/codex/scripts/`, making the exact same repository installable via Antigravity plugins (`git clone` / `agy plugin install`) **and** standalone skill managers (`npx skills add`).
- **Windows & `codex-cli 0.172+` hardened**:
  - Resolves npm/pnpm/yarn `codex.cmd` shims (`%dp0%` / `%~dp0`, including quoted paths with spaces) directly to `codex.js` via `node` (`windowsHide: true`, no `EINVAL`/`DEP0190` or `cmd.exe` quoting hazards).
  - Enforces `-c sandbox_mode="read-only"` on plain `review` even if `config.toml` sets `danger-full-access`.
  - Routes `adversarial-review` and custom-focus `review` through read-only `codex exec -s read-only -o <file> -` (avoiding clap's mutual exclusion between `--uncommitted`/`--base` and `[PROMPT]`, and supporting committed design reviews on clean repos).
  - Properly handles `codex exec resume --last` without unsupported `-C`/`-s` flags, supports `--effort` up to `max`/`ultra`, prevents positional `--write` flag escalation, rejects empty value flags (`--cwd ""`), validates UTF-8 strictly while decoding UTF-16LE/BE BOM, and guards background job reconciliation against TOCTOU races.

### Requirements

- **Node.js** `>= 18.18`
- **OpenAI Codex CLI**: `npm install -g @openai/codex`
- Authenticated session: `codex login`

### Installation

**Option 1 — Antigravity global plugin (recommended):**
```powershell
# Windows PowerShell
git clone https://github.com/kk3ya03-star/codex-skill-antigravity.git "$env:USERPROFILE\.gemini\config\plugins\codex"
```
```bash
# macOS / Linux
git clone https://github.com/kk3ya03-star/codex-skill-antigravity.git ~/.gemini/config/plugins/codex
```

**Option 2 — `agy` CLI:**
```bash
git clone https://github.com/kk3ya03-star/codex-skill-antigravity.git
agy plugin install ./codex-skill-antigravity
```

**Option 3 — Standalone skill (`skills.sh`):**
```bash
npx skills add kk3ya03-star/codex-skill-antigravity
```

### Credits & License

- Adapted and hardened from [`vacuityv/codex-plugin-antigravity`](https://github.com/vacuityv/codex-plugin-antigravity) (inspired by [`openai/codex-plugin-cc`](https://github.com/openai/codex-plugin-cc)).
- Licensed under the **MIT License** — see [LICENSE](./LICENSE).
