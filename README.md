![Codex Skill for Antigravity](assets/codex-skill-banner.svg)

# Codex Skill for Antigravity

简体中文 | [English](README_EN.md)

`codex-skill-antigravity` 是一个用于 Google Antigravity 的纯 Skill 插件。它让 Antigravity 主 Agent 直接调用本机 OpenAI Codex CLI 执行只读代码审查、对抗式设计质询和编码委派。仓库不注册自定义 Agent，只在触发 Codex 任务时按需加载 `SKILL.md`，保持 1 倍额度消耗。

运行要求为 Node.js 18.18 或更高版本，以及 OpenAI Codex CLI 0.172 或更高版本，支持 Windows、macOS 和 Linux。当前版本为 [v0.3.3](plugin.json)，采用 [MIT](LICENSE) 协议。

## 为什么做这个项目

在 Google Antigravity 2.0 桌面端、IDE 或 `agy` CLI 中调用本机 OpenAI Codex CLI 时，现有方案存在三个具体问题。

1. 照搬 Claude Code `agents/` 目录的移植插件会在 Antigravity 中注册自定义 Agent。自定义 Agent 会触发 4 倍额度消耗，还会增加左下角 Agent 菜单误选概率。
2. 新版 Codex CLI 已移除内置 `codex mcp-server` 子命令。第三方 MCP 包装器需要多维护一层常驻进程，在 1 到 3 分钟的深度审查或重构任务中经常超时断连。
3. 社区移植版在 Windows 与 `codex-cli 0.172+` 组合下会出现多处报错。Node 24 直接调 `codex.cmd` 会抛出 `EINVAL`。`codex exec review --uncommitted` 与自定义 `[PROMPT]` 互斥。`codex exec resume --last` 不接受 `-C` 与 `-s`。Windows PowerShell 5.1 容易产生编码乱码。普通 `review` 不加显式锁时会继承全局 `danger-full-access` 配置。

### 方案对比

| 维度 | 本仓库纯 Skill | 带 `agents/` 的移植插件 | 第三方 Codex MCP 包装器 | 主模型手拼终端命令 |
| :--- | :--- | :--- | :--- | :--- |
| Antigravity 额度倍率 | 1 倍，主 Agent 原生调用 | 4 倍，自定义 Agent | 1 倍 | 1 倍 |
| Windows 与 Node 24 `.cmd` 兼容 | 直连 `codex.js`，无弹窗 | 易抛 `EINVAL` 或弹黑窗 | 取决于封装实现 | 引号与换行容易出错 |
| 1 到 3 分钟长任务稳定性 | 走宿主原生异步唤醒 | `--background` 进程易被回收 | 易触发 MCP 超时 | 稳定 |
| 只读审查沙箱锁 | 强制 `-c sandbox_mode="read-only"` | 继承全局配置 | 取决于实现 | 容易漏传参数 |
| `codex-cli 0.172+` 兼容 | 全参数实测通过 | 存在多处参数冲突 | 常滞后于 CLI 升级 | 依赖临场写法 |

## 主要设计

### 纯 Skill 按需加载

- 插件声明严格为 `agents: 0, skills: 1`，不附带任何自定义 Agent。主 Agent 仅在对话明确提到 Codex 时读取 `SKILL.md`，平时不占上下文，也不触发 4 倍扣费。
- 全部运行脚本都放在 `skills/codex/scripts/` 内，同一份仓库同时支持 Antigravity 插件安装和 `npx skills add` 独立安装。

### Windows 与 Codex 0.172+ 加固

- 运行器自动解析 npm、pnpm 和 yarn 生成的 `.cmd` 垫片，支持 `%dp0%`、`%~dp0` 和带空格引号路径，并通过 `node` 直接启动底层 `codex.js` 且附加 `windowsHide: true`。这避免了 `EINVAL`、`[DEP0190]` 警告和终端黑窗闪烁。
- 提示词支持 `--stdin` 和 `--prompt-file` 两种输入方式。运行器自动按 BOM 解码 UTF-16LE 和 UTF-16BE，并对 UTF-8 启用 `fatal: true` 严格校验，直接拦截 PowerShell 5.1 写出的 CP936 乱码。

### 沙箱硬锁与参数防提权

- 普通 `review` 命令强制注入 `-c sandbox_mode="read-only"`，即便用户全局 `config.toml` 配了 `danger-full-access` 也不能写入文件。
- 参数解析器在遇到首个位置参数时立即停止解析 flag，防止提示词正文中的 `--write` 字样意外提权。空值参数如 `--cwd ""` 会直接报错，不会静默回退。`--resume-last` 经过 OS 级实测，支持按需在只读与可写沙箱之间切换。

### 审查、对抗质询与委派

- 支持未提交改动审查、分支差异审查，以及在干净仓库中针对已提交设计文档运行 `adversarial-review`。分支审查会自动探测 `origin/HEAD`、`main` 或 `master`。
- 完整支持 `--effort` 档位直至 `max` 与 `ultra`。前台模式通过 `-o` 提取干净的最终答复。在独立终端里使用时，提供防竞态的后台任务记录以及 Windows `taskkill /T /F` 进程树清理。

## 工作流程

```mermaid
flowchart LR
    U["用户自然语言指令"] --> M["Antigravity 主 Agent (1x 额度)"]
    M -->|"按需渐进加载"| S["skills/codex/SKILL.md"]
    S -->|"stdin 安全喂参 + 沙箱锁"| R["codex-runner.mjs (Node 直跑)"]
    R -->|"codex exec / exec review -o"| C["本地 OpenAI Codex CLI (0.172+)"]
    C -->|"干净正文原样回传"| M
```

## 安装

### 前置要求

- Node.js 18.18 或更高版本。
- OpenAI Codex CLI 0.172 或更高版本，运行 `npm install -g @openai/codex` 安装。
- 在终端运行 `codex login` 完成登录，支持 ChatGPT 订阅账号或 OpenAI API Key。

### Antigravity 全局插件安装

这种方式支持后续用 `git pull` 原地更新。

Windows PowerShell：

```powershell
git clone https://github.com/kk3ya03-star/codex-skill-antigravity.git "$env:USERPROFILE\.gemini\config\plugins\codex"
```

macOS 与 Linux：

```bash
git clone https://github.com/kk3ya03-star/codex-skill-antigravity.git ~/.gemini/config/plugins/codex
```

原地升级：

```powershell
git -C "$env:USERPROFILE\.gemini\config\plugins\codex" pull
```

### 通过 agy CLI 安装并校验

```bash
git clone https://github.com/kk3ya03-star/codex-skill-antigravity.git
agy plugin install ./codex-skill-antigravity
agy plugin validate ./codex-skill-antigravity --strict
```

### 作为独立 Agent Skill 安装

```bash
npx skills add kk3ya03-star/codex-skill-antigravity
```

### 验证安装

安装完成后，在 Antigravity 中直接提问"检查一下 Codex 配置好了没有"，或在终端手动运行：

```powershell
node "$env:USERPROFILE\.gemini\config\plugins\codex\skills\codex\scripts\codex-runner.mjs" setup
```

输出 `Ready: YES` 表示 CLI 路径和登录状态均已正常。

## 使用指南

### 自然语言触发

保持使用 Antigravity 默认的主 Agent，不需要切换左下角 Agent，直接对话即可触发：

| 对话示例 | 底层执行命令 | 沙箱权限 |
| :--- | :--- | :--- |
| 检查 Codex 有没有配置好 | `codex-runner.mjs setup` | 只读检查 |
| 让 Codex 审一下我当前未提交的代码改动 | `codex-runner.mjs review --cwd "<repo>"` | 强制 `read-only` |
| 让 Codex 对比 `main` 分支审查当前分支 | `codex-runner.mjs review --cwd "<repo>" --base main` | 强制 `read-only` |
| 用 Codex 对这份架构设计做一次对抗式审查 | `codex-runner.mjs adversarial-review --cwd "<repo>" --stdin` | 强制 `read-only` |
| 把 `tests/auth.test.ts` 的报错交给 Codex 诊断 | `codex-runner.mjs task --cwd "<repo>" --stdin` | 默认 `read-only` |
| 让 Codex 直接修改 `src/parser.ts` 修好边界 bug | `codex-runner.mjs task --cwd "<repo>" --write --stdin` | `workspace-write` |
| 让 Codex 接着上一轮的排查继续改 | `codex-runner.mjs task --cwd "<repo>" --resume-last --stdin` | 按需切换 |

### 多 GPT 账号切换

- 如果你使用 [CC Switch](https://github.com/farion1231/cc-switch) 管理多个 ChatGPT 官方账号，因为本技能每次调用 `codex exec` 都会启动新的 CLI 进程，在 CC Switch 托盘切换账号后，下一次让 Antigravity 调用 Codex 就会直接使用新账号，不需要重启终端。
- 如果你使用独立目录隔离多个账号，在调用时传入 `--codex-home "<dir>"` 即可临时覆写本次调用的 `CODEX_HOME`。

### codex-runner.mjs 命令参考

| 子命令 | 作用 | 常用参数 |
| :--- | :--- | :--- |
| `setup` | 检查 Codex CLI 入口路径与登录状态 | `--json`, `--codex-home <dir>` |
| `review` | 只读代码审查，支持未提交改动或分支对比 | `--cwd <dir>`, `--base <ref>`, `--scope auto\|working-tree\|branch`, `--model`, `--effort` |
| `adversarial-review` | 对抗式设计审查，干净仓库传 focus 可审已提交设计 | `--cwd <dir>`, `--base <ref>`, `--model`, `--effort`, `--stdin`, `--prompt-file <path>` |
| `task` | 委派排障、盲审或改代码任务 | `--cwd <dir>`, `--write`, `--resume-last`, `--fresh`, `--model`, `--effort`, `--sandbox`, `--stdin`, `--prompt-file` |
| `status`, `result`, `cancel` | 管理独立终端中的 `--background` 后台任务 | `[job-id]`, `--cwd <dir>`, `--all`, `--codex-home <dir>` |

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
│       │   └── prompting.md                 # GPT-5/6 提示词参考
│       └── scripts/
│           ├── codex-runner.mjs             # 主运行时入口
│           └── lib/
│               ├── codex.mjs                # Windows 原生直连与沙箱参数构造
│               ├── git.mjs                  # Git 变更探测与错误区分
│               └── jobs.mjs                 # 防竞态后台任务存储与清理
├── README.md                                # 简体中文说明
├── README_EN.md                             # English README
└── LICENSE                                  # MIT License
```

## 常见问题

<details>
<summary>安装完成后，需要切换 Antigravity 左下角的 Agent 吗？</summary>

不需要。本仓库只包含纯 Skill，没有自定义 Agent，一直使用默认的主 Agent 即可。普通聊天不提 Codex 时不会触发加载，也不消耗 GPT 额度。只有明确要求让 Codex 审查、排查或修改时，主 Agent 才会加载本技能。
</details>

<details>
<summary>在 Windows PowerShell 5.1 下传中文提示词会乱码吗？</summary>

- 在 Antigravity 内部调用时，宿主默认以 UTF-8 管道传输，走 `--stdin` 传中文可以正常解码。
- 使用 `--prompt-file` 时，如果在 PowerShell 5.1 中用 `Set-Content` 写文件，必须加上 `-Encoding UTF8`。未加该参数会写出 CP936 字节，运行器开启了严格 UTF-8 校验，会直接报错拦住而不是发送乱码。用 `>` 或 `Out-File` 写出的 UTF-16LE 文件会自动按 BOM 正确解码。
- 在独立的老版 PowerShell 5.1 窗口中手动使用 `--stdin` 时，先执行 `$OutputEncoding = [Text.UTF8Encoding]::new($false)`，或改用 PowerShell 7。
</details>

<details>
<summary>为什么在 Antigravity 中不要给 runner 传 <code>--background</code>？</summary>

实测在 Windows 下，Antigravity 的 `run_command` 进程退出时会连带回收它派生的 detached 子进程树。因此 `SKILL.md` 约定在 Antigravity 内始终以前台模式运行 runner，把 1 到 3 分钟的长任务交给 Antigravity 自身的异步终端管理。`--background` 和 `status`、`result`、`cancel` 仅留给独立终端手动使用。
</details>

## 致谢与协议

- 基于 [vacuityv/codex-plugin-antigravity](https://github.com/vacuityv/codex-plugin-antigravity) 改造并做 Windows 加固，架构参考 OpenAI 官方 [openai/codex-plugin-cc](https://github.com/openai/codex-plugin-cc)。
- 采用 [MIT License](./LICENSE) 开源。
