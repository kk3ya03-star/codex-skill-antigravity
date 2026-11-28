<div align="center">

<img src="assets/codex-skill-banner.svg" alt="Codex Skill for Antigravity" width="100%" />

<br />

<h1>Codex Skill for Antigravity</h1>

<p>
  <strong>专为 Google Antigravity 打造的轻量级 OpenAI Codex CLI 协同技能（纯 Skill · 零 4 倍扣费）</strong><br />
  只读代码审查 · 对抗式设计质询 · 编码任务委派 · Windows &amp; PowerShell 深度加固 · 跨轮沙箱升降权
</p>

<p>
  <a href="plugin.json"><img src="https://img.shields.io/badge/version-v0.3.3-38BDF8?style=flat-square" alt="version v0.3.3" /></a>
  <a href="#为什么做这个项目"><img src="https://img.shields.io/badge/Antigravity-Pure%20Skill%20%C2%B7%201x%20Quota-10B981?style=flat-square" alt="Antigravity Pure Skill 1x Quota" /></a>
  <img src="https://img.shields.io/badge/Codex%20CLI-%3E%3D0.172-6366F1?style=flat-square" alt="Codex CLI >= 0.172" />
  <img src="https://img.shields.io/badge/Node-%3E%3D18.18-8B5CF6?style=flat-square" alt="Node >= 18.18" />
  <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-475569?style=flat-square" alt="Platform" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-64748B?style=flat-square" alt="MIT License" /></a>
</p>

<p>
  <strong>简体中文</strong> ·
  <a href="README_EN.md">English</a> ·
  <a href="#为什么做这个项目">为什么用它</a> ·
  <a href="#核心亮点">核心亮点</a> ·
  <a href="#快速安装">快速安装</a> ·
  <a href="#日常使用指南">使用指南</a> ·
  <a href="#常见问题">常见问题</a>
</p>

</div>

---

## 为什么做这个项目？

很多开发者希望在 **Google Antigravity**（2.0 桌面端 / IDE / `agy` CLI）中直接指挥本机 **OpenAI Codex CLI** 做独立代码盲审、对抗式架构质询或编码委派，但现有方案普遍踩在三个硬坑上：

1. **自定义 Agent 触发 4 倍扣费**：移植版插件通常照搬 Claude Code 的 `agents/` 目录，在 Antigravity 中注册自定义 Agent 会带来 **4 倍额度消耗**，还容易在左下角 Agent 菜单里误选。
2. **官方 `codex mcp-server` 已移除**：新版 Codex CLI 已取消内置 `mcp-server`，第三方 MCP 包装器多一层常驻进程且在 1–3 分钟深度审查/重构任务中极易触发超时断连。
3. **社区移植版在 Windows + `codex-cli 0.172+` 上直接报错**：包括 Node 24 调 `codex.cmd` 抛出 `EINVAL`、`codex exec review --uncommitted` 与自定义 `[PROMPT]` 互斥必挂、`resume --last` 传递不支持的 `-C`/`-s`、PowerShell 5.1 编码乱码以及普通 `review` 未锁死只读沙箱等问题。

### 方案对比

| 维度 | **本仓库（纯 Skill）** | 带 `agents/` 的移植插件 | 第三方 Codex MCP 包装器 | 主模型裸拼终端命令 |
| :--- | :---: | :---: | :---: | :---: |
| **Antigravity 额度倍率** | **1x（主 Agent 原生）** | ⚠️ 4x（自定义 Agent） | 1x | 1x |
| **Windows / Node 24 `.cmd` 兼容** | ✅ 直连 `codex.js` 零报错 | ❌ 易抛 `EINVAL` / 弹窗 | ⚠️ 依赖维护质量 | ⚠️ 引号与换行易炸 |
| **1–3 分钟长任务稳定性** | ✅ 宿主原生异步唤醒 | ⚠️ `--background` 易被回收 | ❌ 易触发 MCP 超时 | ✅ 稳定 |
| **只读审查 OS 级沙箱锁** | ✅ 强锁 `read-only` | ❌ 易受全局配置越权 | 视实现而定 | ⚠️ 易漏传参数 |
| **适配 `codex-cli 0.172+`** | ✅ 全参数实测通过 | ❌ 多处参数冲突 | ⚠️ 滞后于 CLI 升级 | 依赖临场发挥 |

---

## 核心亮点

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>⚡ 纯 Skill 渐进加载 · 拒绝 4 倍扣费</h3>
      <ul>
        <li><strong>严格 <code>agents: 0, skills: 1</code></strong>：不包含任何自定义 Agent，主 Agent 仅在你提到 Codex 时按需读取 <code>SKILL.md</code>，不占常驻上下文、不触发 4 倍扣费。</li>
        <li><strong>自包含目录结构</strong>：脚本全部封装在 <code>skills/codex/scripts/</code> 内，同一份仓库同时兼容 <strong>Antigravity 插件安装</strong> 与 <strong><code>npx skills add</code> 独立安装</strong>。</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🪟 Windows &amp; Codex 0.172+ 原生加固</h3>
      <ul>
        <li><strong>直连底层 <code>codex.js</code></strong>：自动解析 npm / pnpm / yarn 的 <code>.cmd</code> 垫片（支持 <code>%dp0%</code>、<code>%~dp0</code> 与带空格引号路径），加 <code>windowsHide: true</code>，告别 <code>EINVAL</code>、<code>[DEP0190]</code> 与黑窗闪烁。</li>
        <li><strong>严防 PowerShell 编码乱码</strong>：支持 <code>--stdin</code> 与 <code>--prompt-file</code>，自动识别 UTF-16LE/BE BOM 并对 UTF-8 开启 <code>fatal: true</code> 校验，第一时间拦住 CP936 乱码。</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🛡️ OS 级沙箱硬锁与参数防提权</h3>
      <ul>
        <li><strong>审查强制只读</strong>：普通 <code>review</code> 强制附加 <code>-c sandbox_mode="read-only"</code>，即使全局 <code>config.toml</code> 配了 <code>danger-full-access</code> 也无法越界写入。</li>
        <li><strong>参数安全护栏</strong>：遇到首个位置参数立即停止解析 flag，彻底阻断 prompt 中出现 <code>--write</code> 静默提权；拒绝 <code>--cwd ""</code> 空变量回落；<code>--resume-last</code> 经 OS 级实测支持双向沙箱升降权。</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🎯 审查 · 对抗质询 · 委派全场景闭环</h3>
      <ul>
        <li><strong>多模式审查</strong>：未提交改动审查、分支对比（自动探测 <code>origin/HEAD</code> / <code>main</code> / <code>master</code>），以及在干净仓库中针对已提交设计文档的 <code>adversarial-review</code>。</li>
        <li><strong>全推理档位 &amp; 稳健收口</strong>：完整支持 <code>--effort</code> 至 <code>max</code> / <code>ultra</code>，前台 <code>-o</code> 干净提取正文，独立终端下支持 TOCTOU-safe 后台任务与 Windows <code>taskkill /T /F</code> 进程树清理。</li>
      </ul>
    </td>
  </tr>
</table>

---

## 工作架构

```mermaid
flowchart LR
    U["用户自然语言指令"] --> M["Antigravity 主 Agent (1x 额度)"]
    M -->|"按需渐进加载"| S["skills/codex/SKILL.md"]
    S -->|"stdin 安全喂参 + 沙箱锁"| R["codex-runner.mjs (Node 直跑)"]
    R -->|"codex exec / exec review -o"| C["本地 OpenAI Codex CLI (0.172+)"]
    C -->|"干净正文原样回传"| M
```

---

## 快速安装

### 前置要求

- **Node.js** `>= 18.18`
- **OpenAI Codex CLI**：`npm install -g @openai/codex`（推荐 `0.172+`）
- **已完成登录**：在终端运行 `codex login`（支持 ChatGPT 订阅账号或 OpenAI API Key）

### 方式一：Antigravity 全局插件安装（推荐，支持 `git pull` 原地升级）

**Windows PowerShell：**
```powershell
git clone https://github.com/kk3ya03-star/codex-skill-antigravity.git "$env:USERPROFILE\.gemini\config\plugins\codex"
```

**macOS / Linux：**
```bash
git clone https://github.com/kk3ya03-star/codex-skill-antigravity.git ~/.gemini/config/plugins/codex
```

**原地升级：**
```powershell
git -C "$env:USERPROFILE\.gemini\config\plugins\codex" pull
```

### 方式二：通过 `agy` CLI 安装并校验

```bash
git clone https://github.com/kk3ya03-star/codex-skill-antigravity.git
agy plugin install ./codex-skill-antigravity
agy plugin validate ./codex-skill-antigravity --strict
```

### 方式三：作为独立 Agent Skill 安装（`skills.sh`）

```bash
npx skills add kk3ya03-star/codex-skill-antigravity
```

### 验证就绪

安装完成后，在 Antigravity 里直接问一句：**「检查一下 Codex 配置好了没有」**，或手动运行：

```powershell
node "$env:USERPROFILE\.gemini\config\plugins\codex\skills\codex\scripts\codex-runner.mjs" setup
```

看到 `Ready: YES` 即表示环境与登录态已全部打通。

---

## 日常使用指南

### 1. 自然语言直接触发（保持使用「主 Agent」）

不需要背命令，也**不需要切换左下角 Agent**，直接像平时对话一样说即可：

| 你对 Antigravity 说的话 | 实际触发的底层动作 | 沙箱权限 |
| :--- | :--- | :---: |
| 「检查 Codex 有没有配置好」 | `codex-runner.mjs setup` | 只读检查 |
| 「让 Codex 审一下我当前未提交的代码改动」 | `codex-runner.mjs review --cwd "<repo>"` | 强制 `read-only` |
| 「让 Codex 对比 `main` 分支审查当前分支」 | `codex-runner.mjs review --cwd "<repo>" --base main` | 强制 `read-only` |
| 「用 Codex 对这份架构设计做一次对抗式审查」 | `codex-runner.mjs adversarial-review --cwd "<repo>" --stdin` | 强制 `read-only` |
| 「把 `tests/auth.test.ts` 的报错交给 Codex 诊断」 | `codex-runner.mjs task --cwd "<repo>" --stdin` | 默认 `read-only` |
| 「让 Codex 直接修改 `src/parser.ts` 修好边界 bug」 | `codex-runner.mjs task --cwd "<repo>" --write --stdin` | `workspace-write` |
| 「让 Codex 接着上一轮的排查继续改」 | `codex-runner.mjs task --cwd "<repo>" --resume-last --stdin` | 按需升降权 |

### 2. 进阶：配合 CC Switch 多 GPT 账号无缝切换

- **日常单号轮换（免重启）**：如果你用 [CC Switch](https://github.com/farion1231/cc-switch) 管理多个 ChatGPT 官方账号，由于本 Skill 每次调用 `codex exec` 都是**新起独立进程**，在 CC Switch 托盘切完官方卡后，**下一次让 Antigravity 调 Codex 会立刻生效用上新号**，不需要手动重启任何终端。
- **多号隔离并发**：如果希望用独立目录隔离特定账号，可在调用时传入 `--codex-home "<dir>"`（临时覆盖本次调用的 `CODEX_HOME`）。

### 3. `codex-runner.mjs` 命令行参考

| 子命令 | 说明 | 常用参数 |
| :--- | :--- | :--- |
| `setup` | 检查 Codex CLI 入口路径与登录状态 | `--json`, `--codex-home <dir>` |
| `review` | 只读代码审查（未提交改动或分支对比） | `--cwd <dir>`, `--base <ref>`, `--scope auto\|working-tree\|branch`, `--model`, `--effort` |
| `adversarial-review` | 对抗式设计审查（干净仓库传 focus 亦可审已提交设计） | `--cwd <dir>`, `--base <ref>`, `--model`, `--effort`, `--stdin` / `--prompt-file <path>` |
| `task` | 委派排障、盲审或改代码任务 | `--cwd <dir>`, `--write`, `--resume-last`, `--fresh`, `--model`, `--effort`, `--sandbox`, `--stdin` / `--prompt-file` |
| `status` / `result` / `cancel` | 独立终端 `--background` 后台任务管理 | `[job-id]`, `--cwd <dir>`, `--all`, `--codex-home <dir>` |

---

## 目录结构

```text
codex-skill-antigravity/
├── plugin.json                              # Antigravity 插件清单 (agents: 0, skills: 1)
├── assets/
│   ├── logo.svg                             # 插件正方形矢量图标
│   └── codex-skill-banner.svg               # 仓库顶部矢量横幅
├── skills/
│   └── codex/
│       ├── SKILL.md                         # Antigravity 按需加载的主技能说明
│       ├── references/
│       │   └── prompting.md                 # GPT-5/6 提示词精炼参考（按需读取）
│       └── scripts/
│           ├── codex-runner.mjs             # 主运行时入口
│           └── lib/
│               ├── codex.mjs                # Windows 原生直连与沙箱/参数构造
│               ├── git.mjs                  # Git 变更探测与严格错误区分
│               └── jobs.mjs                 # TOCTOU-safe 后台任务存储与清理
├── README.md                                # 简体中文说明
├── README_EN.md                             # English README
└── LICENSE                                  # MIT License
```

---

## 常见问题

<details>
<summary><strong>Q1：装完之后，需要手动把 Antigravity 左下角切换成别的 Agent 吗？</strong></summary>

不需要。本仓库只包含纯 Skill（无自定义 Agent），左下角一直保持默认的**「主 Agent」**即可。平时聊天不提 Codex 时完全零干扰、不扣 GPT 额度；只有当你明确提到「让 Codex 审 / 查 / 改」时，主 Agent 才会按需激活本技能。
</details>

<details>
<summary><strong>Q2：在 Windows PowerShell 5.1 下传中文提示词会乱码吗？</strong></summary>

- **在 Antigravity 内部调用**：Antigravity 宿主默认将通道设为 UTF-8，直接走 `--stdin` 传中文完全正常。
- **使用 `--prompt-file` 传文件**：若在 Windows PowerShell 5.1 中用 `Set-Content` 写文件，请务必带上 `-Encoding UTF8`（未加该参数会写出 CP936，本 runner 已开启严格 UTF-8 校验，会直接报错拦住而不会静默乱码）；如果用 `>` / `Out-File` 写出了 UTF-16LE 文件，runner 会自动按 BOM 正确解码。
- **在独立老版 PowerShell 5.1 窗口里手敲 `--stdin`**：先执行一次 `$OutputEncoding = [Text.UTF8Encoding]::new($false)`，或升级至 PowerShell 7（`pwsh`）。
</details>

<details>
<summary><strong>Q3：为什么在 Antigravity 里不建议给 runner 传 <code>--background</code>？</strong></summary>

实测在 Windows 下，Antigravity 的 `run_command` 命令退出时会连带回收该进程派生的 detached 子进程树。因此 `SKILL.md` 已明确约定：在 Antigravity 内始终以**前台模式**运行 runner，把 1–3 分钟的长任务交给 Antigravity 自身的原生异步终端管理（完成后自动唤醒，无需轮询）；`--background` 与 `status/result/cancel` 仅保留给你在独立终端里手动使用。
</details>

---

## 致谢与协议

- 本项目基于 [`vacuityv/codex-plugin-antigravity`](https://github.com/vacuityv/codex-plugin-antigravity) 深度改造与 Windows 加固而来（架构灵感源自 OpenAI 官方 [`openai/codex-plugin-cc`](https://github.com/openai/codex-plugin-cc)）。
- 基于 **[MIT License](./LICENSE)** 开源发布。
