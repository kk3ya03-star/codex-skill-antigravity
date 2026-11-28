#!/usr/bin/env node
// codex-runner.mjs — Windows-hardened Codex companion runtime for Antigravity (v0.3.1).
//
// Commands:
//   setup                check the codex CLI is installed + authenticated
//   review               read-only code review of local git changes
//   adversarial-review   steerable design-challenge review (read-only; supports clean repos when focus is given)
//   task                 delegate a coding/diagnosis task to Codex
//   status / result / cancel   manage background jobs (standalone terminal use)
//
// Common options:
//   --cwd <dir>          target project directory (default: process.cwd())
//   --codex-home <dir>   optional CODEX_HOME override for isolated GPT account
//   --model <name>       model override
//   --effort <level>     reasoning effort (none|minimal|low|medium|high|xhigh|max|ultra)
//   --prompt-file <path> read prompt/focus from file (strict UTF-8 or UTF-16LE/BE BOM)
//   --stdin              read prompt/focus from stdin (avoids shell escaping)
//   --background         detach and track job on disk (standalone terminals only; not Antigravity run_command)
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  buildCodexArgs,
  buildCodexEnv,
  codexAuthStatus,
  codexVersion,
  runCodexSync,
  runCodexToLog,
  terminateProcessTree,
  validateCodexOptions
} from "./lib/codex.mjs";
import { checkGitRepo, describeReviewTarget } from "./lib/git.mjs";
import {
  createJob,
  elapsed,
  isValidJobId,
  listJobs,
  newJobId,
  paths,
  pidAlive,
  readMeta,
  reconcileJob,
  updateMeta
} from "./lib/jobs.mjs";

const __filename = fileURLToPath(import.meta.url);
const TERMINAL_STATUSES = new Set(["completed", "failed", "cancelled"]);
const UTF8_FATAL_DECODER = new TextDecoder("utf-8", { fatal: true });

const ADVERSARIAL_PREAMBLE = [
  "Perform an ADVERSARIAL design and runtime review of the changes/scope below.",
  "Challenge the approach itself — do not merely nitpick style.",
  "Focus strictly on runtime logic, security boundaries, protocol/API contracts, data consistency, race conditions, error/rollback paths, and real-world failure modes.",
  "Do NOT invent contrived malformed inputs for non-runtime helper scripts or human-controlled config files; ignore trivial stylistic nitpicks.",
  "Cite concrete file paths and line numbers for every finding, classify severity (P0/P1/P2), and end with a concise one-paragraph verdict on whether the approach is sound.",
  ""
].join("\n");

const FOCUSED_REVIEW_PREAMBLE = [
  "Perform a read-only code review of the changes scoped below.",
  "Focus strictly on real bugs, runtime regressions, security boundaries, and data consistency.",
  "Cite concrete file paths and line numbers for each finding.",
  ""
].join("\n");

// ---------------------------------------------------------------------------
// arg parsing & strict encoding-safe input reading
// ---------------------------------------------------------------------------

/**
 * Split a slash-command argument bundle while keeping `--flag="value with spaces"`
 * intact instead of splitting inside the quoted value.
 */
function tokenize(raw) {
  if (!raw) return [];
  const out = [];
  let cur = "";
  let quote = null;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        cur += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (cur.length > 0) {
        out.push(cur);
        cur = "";
      }
      continue;
    }
    cur += ch;
  }
  if (cur.length > 0) out.push(cur);
  return out;
}

/**
 * Only split a single trailing argv string for slash-command bundles where every
 * token is a known flag/value (never split free-form task sentences starting with `--write ...`).
 */
function normalizeSlashFlags(rest, { valueFlags = [], boolFlags = [] }) {
  if (rest.length !== 1) return rest;
  const single = rest[0];
  if (!single || single.includes("\n") || !/^\s*--[a-z0-9-]+/i.test(single)) {
    return rest;
  }
  const valueSet = new Set(valueFlags);
  const boolSet = new Set(boolFlags);
  const parts = tokenize(single);
  if (parts.length <= 1) return rest;

  // Verify the entire string is purely known flags + their values before splitting.
  for (let i = 0; i < parts.length; i++) {
    const t = parts[i];
    if (!t.startsWith("--") || t.length <= 2) return rest;
    const eqIdx = t.indexOf("=");
    if (eqIdx > 2) {
      const name = t.slice(2, eqIdx);
      if (!valueSet.has(name) && !boolSet.has(name)) return rest;
      continue;
    }
    const name = t.slice(2);
    if (boolSet.has(name)) continue;
    if (valueSet.has(name)) {
      if (i + 1 >= parts.length) return rest;
      i++; // consume value token
      continue;
    }
    return rest;
  }
  return parts;
}

function parseBoolLiteral(raw, flagName) {
  const lower = String(raw).trim().toLowerCase();
  if (lower === "true" || lower === "1" || lower === "yes") return true;
  if (lower === "false" || lower === "0" || lower === "no") return false;
  throw new Error(`Invalid boolean value for --${flagName}="${raw}" (expected true or false).`);
}

function requireNonEmptyFlagValue(val, name) {
  if (typeof val !== "string" || val.trim().length === 0) {
    throw new Error(`Option "--${name}" cannot be empty.`);
  }
  return val;
}

/**
 * Pull known leading flags out of a token list, returning { flags, rest }.
 * Security/UX guarantees:
 * - Stops flag parsing at the first positional argument (or `--`), so prompt text like
 *   `task --cwd D:\repo Check why --write fails` can NEVER silently escalate to `--write`.
 * - Rejects empty values (`--cwd ""`, `--prompt-file ""`, `--base ""`) instead of silently
 *   falling back to defaults.
 * - Properly parses `--bool=false` / `--bool=true`.
 */
function parseFlags(tokens, { valueFlags = [], boolFlags = [] } = {}) {
  const valueSet = new Set(valueFlags);
  const boolSet = new Set(boolFlags);
  const flags = {};
  const rest = [];
  let stopFlags = false;

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!stopFlags && t === "--") {
      stopFlags = true;
      continue;
    }
    if (!stopFlags && t.startsWith("--") && t.length > 2) {
      // A quoted multi-word argument containing whitespace is positional prompt text -> stop flags.
      if (/\s/.test(t)) {
        stopFlags = true;
        rest.push(t);
        continue;
      }
      const eqIdx = t.indexOf("=");
      if (eqIdx > 2) {
        const name = t.slice(2, eqIdx);
        const val = t.slice(eqIdx + 1);
        if (boolSet.has(name)) {
          flags[name] = parseBoolLiteral(val, name);
          continue;
        }
        if (valueSet.has(name)) {
          flags[name] = requireNonEmptyFlagValue(val, name);
          continue;
        }
        throw new Error(
          `Unknown option "--${name}". Put "--" before prompt text that starts with "--", or pass --stdin / --prompt-file.`
        );
      }

      const name = t.slice(2);
      if (valueSet.has(name)) {
        if (i + 1 >= tokens.length) {
          throw new Error(`Option "--${name}" requires a value.`);
        }
        flags[name] = requireNonEmptyFlagValue(tokens[++i], name);
        continue;
      }
      if (boolSet.has(name)) {
        flags[name] = true;
        continue;
      }
      if (name === "resume") {
        throw new Error(
          'Option "--resume" is not supported; use "--resume-last" to continue the most recent Codex session.'
        );
      }
      throw new Error(
        `Unknown option "--${name}". Put "--" before prompt text that starts with "--", or pass --stdin / --prompt-file.`
      );
    }
    // First positional token terminates option parsing so embedded `--write` inside prompts cannot escalate.
    stopFlags = true;
    rest.push(t);
  }
  return { flags, rest };
}

/**
 * Decode a buffer while supporting Windows PowerShell 5.1 UTF-16LE/BE BOM and UTF-8 BOM,
 * and failing loudly on invalid UTF-8 (e.g. legacy CP936/GBK files saved without -Encoding UTF8).
 * @param {Buffer} buf
 */
export function decodeTextBuffer(buf) {
  if (!buf || buf.length === 0) return "";
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    const body = buf.subarray(2);
    if (body.length % 2 !== 0) {
      throw new Error("Invalid UTF-16LE prompt input (truncated odd byte length).");
    }
    return body.toString("utf16le");
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const body = Buffer.from(buf.subarray(2));
    if (body.length % 2 !== 0) {
      throw new Error("Invalid UTF-16BE prompt input (truncated odd byte length).");
    }
    body.swap16();
    return body.toString("utf16le");
  }
  const utf8Slice =
    buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf ? buf.subarray(3) : buf;
  try {
    return UTF8_FATAL_DECODER.decode(utf8Slice).replace(/^\uFEFF/, "");
  } catch {
    throw new Error(
      "Prompt input is not valid UTF-8 (if written in PowerShell 5.1 with Set-Content, add `-Encoding UTF8`)."
    );
  }
}

function resolveWorkdir(flags) {
  const dir = path.resolve(flags.cwd ?? process.cwd());
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    throw new Error(`Working directory does not exist or is not a directory: ${dir}`);
  }
  return dir;
}

/**
 * Read prompt/focus from exactly one input source (`--prompt-file`, `--stdin`, or positional args).
 * Rejects conflicting input sources and explicit empty `--stdin` / `--prompt-file` inputs.
 */
function readPromptInput(flags, rest) {
  const hasFile = Object.prototype.hasOwnProperty.call(flags, "prompt-file");
  const hasStdin = Boolean(flags.stdin);
  const positional = rest.join(" ").trim();
  const hasPositional = positional.length > 0;

  if (hasFile && hasStdin) {
    throw new Error("Cannot combine --prompt-file and --stdin; specify only one prompt input source.");
  }
  if ((hasFile || hasStdin) && hasPositional) {
    throw new Error(
      `Cannot combine ${hasFile ? "--prompt-file" : "--stdin"} with positional prompt text.`
    );
  }

  if (hasFile) {
    const p = path.resolve(flags["prompt-file"]);
    if (!fs.existsSync(p) || !fs.statSync(p).isFile()) {
      throw new Error(`Prompt file not found: ${p}`);
    }
    const text = decodeTextBuffer(fs.readFileSync(p)).trim();
    if (!text) {
      throw new Error(`Prompt file is empty: ${p}`);
    }
    return text;
  }
  if (hasStdin) {
    const text = decodeTextBuffer(fs.readFileSync(0)).trim();
    if (!text) {
      throw new Error("Standard input (--stdin) was empty.");
    }
    return text;
  }
  return positional;
}

function createTempOutputFile(prefix) {
  const name = `codex-out-${prefix}-${Date.now()}-${crypto.randomBytes(3).toString("hex")}.txt`;
  return path.join(os.tmpdir(), name);
}

function cleanupFile(filePath) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    /* ignore */
  }
}

function buildDiffScopeInstruction(target) {
  if (target.scope === "branch") {
    return [
      `Review scope: branch diff against \`${target.base}\` (${target.summary}).`,
      `Inspect the changes using read-only git commands such as \`git diff ${target.base}...HEAD\` and read relevant source files as needed.`,
      "Do NOT modify any files."
    ].join("\n");
  }
  return [
    `Review scope: current uncommitted working-tree changes (${target.summary}).`,
    "Inspect the changes using read-only git commands such as `git status --short`, `git diff`, and `git diff --cached`, plus read relevant source files as needed.",
    "Do NOT modify any files."
  ].join("\n");
}

function buildCleanRepoScopeInstruction(cwd) {
  return [
    `Review scope: repository/directory at \`${cwd}\` (no uncommitted git diff; review the committed design/code/files named in the focus below).`,
    "Inspect relevant files using read-only tools. Do NOT modify any files."
  ].join("\n");
}

function escapeTableCell(text) {
  return String(text ?? "")
    .replace(/\|/g, "\\|")
    .replace(/[\r\n]+/g, " ")
    .trim();
}

// ---------------------------------------------------------------------------
// setup
// ---------------------------------------------------------------------------

function cmdSetup(rawRest) {
  const valueFlags = ["codex-home"];
  const boolFlags = ["json"];
  const tokens = normalizeSlashFlags(rawRest, { valueFlags, boolFlags });
  const { flags } = parseFlags(tokens, { valueFlags, boolFlags });
  const codexHome = flags["codex-home"] || null;
  const version = codexVersion({ codexHome });
  const report = {
    tool: "codex",
    available: version.available,
    version: version.version,
    resolvedPath: version.resolvedPath
  };

  if (!version.available) {
    report.loggedIn = false;
    report.ready = false;
    report.detail = version.detail;
    report.fix = "Install Codex: `npm install -g @openai/codex` (Node 18.18+), then rerun setup.";
  } else {
    const auth = codexAuthStatus({ codexHome });
    report.loggedIn = auth.loggedIn;
    report.authDetail = auth.detail;
    report.ready = auth.loggedIn;
    if (!auth.loggedIn) {
      report.fix = "Authenticate Codex: run `codex login` in a terminal (ChatGPT sign-in or API key), then rerun setup.";
    }
  }

  if (flags.json) {
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
    return report.ready ? 0 : 1;
  }

  const lines = [];
  lines.push("## Codex for Antigravity — setup check\n");
  lines.push(`- Codex CLI: ${version.available ? `OK (${version.version})` : "NOT FOUND"}`);
  lines.push(`- Resolved entry: \`${version.resolvedPath}\``);
  if (version.available) {
    lines.push(`- Auth: ${report.loggedIn ? `OK (${report.authDetail})` : "NOT AUTHENTICATED"}`);
  }
  lines.push(`- Ready: ${report.ready ? "YES — Codex review and task delegation are ready" : "NO"}`);
  if (report.fix) {
    lines.push(`\n**Next step:** ${report.fix}`);
  }
  process.stdout.write(lines.join("\n") + "\n");
  return report.ready ? 0 : 1;
}

// ---------------------------------------------------------------------------
// review / adversarial-review
// ---------------------------------------------------------------------------

function cmdReview(kind, rawRest) {
  const valueFlags = ["base", "scope", "model", "effort", "cwd", "codex-home", "prompt-file"];
  const boolFlags = ["background", "stdin"];
  const tokens = normalizeSlashFlags(rawRest, { valueFlags, boolFlags });
  const { flags, rest } = parseFlags(tokens, { valueFlags, boolFlags });
  validateCodexOptions({ effort: flags.effort || null });

  const cwd = resolveWorkdir(flags);
  const codexHome = flags["codex-home"] || null;
  const focus = readPromptInput(flags, rest);
  const background = Boolean(flags.background);
  const scope = flags.scope || "auto";
  const base = flags.base || null;

  const repoCheck = checkGitRepo(cwd);
  if (repoCheck.error) {
    process.stdout.write(`Git check failed in ${cwd}: ${repoCheck.error}\n`);
    return 1;
  }

  // Allow `adversarial-review` with explicit focus to review committed designs or non-git dirs.
  let target = null;
  let cleanRepoDesignReview = false;

  if (!repoCheck.isRepo) {
    if (kind === "adversarial-review" && focus) {
      cleanRepoDesignReview = true;
    } else {
      process.stdout.write(`Not inside a git repository (${cwd}) — nothing for Codex to review.\n`);
      return 1;
    }
  } else {
    target = describeReviewTarget(cwd, { base, scope });
    if (target.error) {
      process.stdout.write(`${target.error}\n`);
      return 1;
    }
    if (target.empty) {
      if (kind === "adversarial-review" && focus && !base && scope === "auto") {
        cleanRepoDesignReview = true;
      } else {
        process.stdout.write(`No changes to review (${target.scope}: ${target.summary}).\n`);
        return 0;
      }
    }
  }

  // `codex exec review` forbids combining `--uncommitted`/`--base` with a custom [PROMPT].
  const useCustomExec = kind === "adversarial-review" || Boolean(focus);
  let prompt = null;
  if (useCustomExec) {
    const header = kind === "adversarial-review" ? ADVERSARIAL_PREAMBLE : FOCUSED_REVIEW_PREAMBLE;
    const scopeBlock = cleanRepoDesignReview
      ? buildCleanRepoScopeInstruction(cwd)
      : buildDiffScopeInstruction(target);
    const focusBlock = focus ? `\nAdditional focus from user:\n${focus}\n` : "";
    prompt = `${header}${scopeBlock}${focusBlock}`;
  }

  const scopeLabel = cleanRepoDesignReview ? "committed/design" : target.scope;
  const summaryLabel = cleanRepoDesignReview ? "explicit focus" : target.summary;

  if (background) {
    const baseSpec = useCustomExec
      ? {
          kind: "exec",
          cwd,
          hasPrompt: true,
          model: flags.model || null,
          effort: flags.effort || null,
          sandbox: "read-only",
          skipGitCheck: !repoCheck.isRepo
        }
      : {
          kind: "review",
          cwd,
          hasPrompt: false,
          model: flags.model || null,
          effort: flags.effort || null,
          base: target.scope === "branch" ? target.base : null,
          uncommitted: target.scope !== "branch"
        };
    return launchBackground({
      kind,
      cwd,
      codexHome,
      argSpec: baseSpec,
      prompt,
      summary: `${kind} (${scopeLabel})`
    });
  }

  const tempOut = createTempOutputFile(kind);
  const args = useCustomExec
    ? buildCodexArgs({
        kind: "exec",
        cwd,
        hasPrompt: true,
        model: flags.model || null,
        effort: flags.effort || null,
        sandbox: "read-only",
        outputFile: tempOut,
        skipGitCheck: !repoCheck.isRepo
      })
    : buildCodexArgs({
        kind: "review",
        cwd,
        hasPrompt: false,
        model: flags.model || null,
        effort: flags.effort || null,
        outputFile: tempOut,
        base: target.scope === "branch" ? target.base : null,
        uncommitted: target.scope !== "branch"
      });

  const label = kind === "adversarial-review" ? "adversarial review" : "review";
  process.stderr.write(`Running Codex ${label} on ${scopeLabel} (${summaryLabel})...\n`);
  try {
    const res = runCodexSync(args, {
      cwd,
      codexHome,
      input: prompt,
      timeoutMs: 55 * 60 * 1000
    });
    const captured = fs.existsSync(tempOut) ? fs.readFileSync(tempOut, "utf8").trim() : "";
    if (captured) {
      process.stdout.write(captured + "\n");
    } else if (res.stdout) {
      process.stdout.write(res.stdout);
    }
    if (res.code !== 0 && res.stderr) {
      process.stdout.write(`\n[codex exited ${res.code}]\n${res.stderr}\n`);
    }
    return res.code;
  } finally {
    cleanupFile(tempOut);
  }
}

// ---------------------------------------------------------------------------
// task (rescue / delegation)
// ---------------------------------------------------------------------------

function cmdTask(rawRest) {
  const valueFlags = ["model", "effort", "sandbox", "cwd", "codex-home", "prompt-file"];
  const boolFlags = ["background", "write", "resume-last", "fresh", "stdin"];
  // Do NOT split single-arg task text with normalizeSlashFlags so `"--write is broken"` stays literal prompt text.
  const { flags, rest } = parseFlags(rawRest, { valueFlags, boolFlags });

  const cwd = resolveWorkdir(flags);
  const codexHome = flags["codex-home"] || null;
  const prompt = readPromptInput(flags, rest);
  if (!prompt) {
    process.stdout.write(
      "No task text provided. Usage: task [--cwd <dir>] [--write] [--resume-last] [--model <m>] [--effort <level>] [--prompt-file <file> | --stdin | <prompt>]\n"
    );
    return 1;
  }
  const background = Boolean(flags.background);
  const write = Boolean(flags.write);
  const sandbox = flags.sandbox || (write ? "workspace-write" : "read-only");
  const resumeLast = !flags.fresh && Boolean(flags["resume-last"]);
  validateCodexOptions({ effort: flags.effort || null, sandbox });

  const repoCheck = checkGitRepo(cwd);
  const skipGitCheck = !repoCheck.isRepo;

  if (background) {
    return launchBackground({
      kind: "task",
      cwd,
      codexHome,
      argSpec: {
        kind: "exec",
        cwd,
        hasPrompt: true,
        model: flags.model || null,
        effort: flags.effort || null,
        sandbox,
        resumeLast,
        skipGitCheck
      },
      prompt,
      summary: shorten(prompt)
    });
  }

  const tempOut = createTempOutputFile("task");
  const args = buildCodexArgs({
    kind: "exec",
    cwd,
    hasPrompt: true,
    model: flags.model || null,
    effort: flags.effort || null,
    sandbox,
    outputFile: tempOut,
    resumeLast,
    skipGitCheck
  });

  process.stderr.write(`Delegating to Codex (${sandbox}${resumeLast ? ", resume" : ""})...\n`);
  try {
    const res = runCodexSync(args, {
      cwd,
      codexHome,
      input: prompt,
      timeoutMs: 55 * 60 * 1000
    });
    const captured = fs.existsSync(tempOut) ? fs.readFileSync(tempOut, "utf8").trim() : "";
    if (captured) {
      process.stdout.write(captured + "\n");
    } else if (res.stdout) {
      process.stdout.write(res.stdout);
    }
    if (res.code !== 0 && res.stderr) {
      process.stdout.write(`\n[codex exited ${res.code}]\n${res.stderr}\n`);
    }
    return res.code;
  } finally {
    cleanupFile(tempOut);
  }
}

// ---------------------------------------------------------------------------
// background job lifecycle
// ---------------------------------------------------------------------------

function launchBackground({ kind, cwd, codexHome, argSpec, prompt, summary }) {
  const id = newJobId(kind);
  const p = paths(id, codexHome);
  createJob({ id, kind, cwd, summary }, codexHome);

  if (prompt) {
    fs.writeFileSync(p.prompt, prompt, "utf8");
  }

  const finalArgs = buildCodexArgs({
    ...argSpec,
    hasPrompt: Boolean(prompt),
    outputFile: p.output
  });
  updateMeta(id, { args: finalArgs, hasPrompt: Boolean(prompt) }, codexHome);

  const workerArgs = [__filename, "__run-job", id];
  if (codexHome) workerArgs.push("--codex-home", path.resolve(codexHome));

  const child = spawn(process.execPath, workerArgs, {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
    env: buildCodexEnv(codexHome)
  });
  if (child.pid) {
    // Only stamp pid if the worker has not already progressed past `starting`.
    const cur = readMeta(id, codexHome);
    if (cur && cur.status === "starting" && !cur.pid) {
      updateMeta(id, { pid: child.pid }, codexHome);
    }
  }
  child.unref();

  const homeFlag = codexHome ? ` --codex-home "${path.resolve(codexHome)}"` : "";
  process.stdout.write(
    [
      `Started Codex ${kind} in the background.`,
      `Job ID: ${id}`,
      `Working dir: ${cwd}`,
      ``,
      `Check progress:  status ${id}${homeFlag}`,
      `Get the result:  result ${id}${homeFlag}`,
      `Cancel it:       cancel ${id}${homeFlag}`
    ].join("\n") + "\n"
  );
  return 0;
}

async function runJob(rawRest) {
  const { flags, rest } = parseFlags(rawRest, { valueFlags: ["codex-home"], boolFlags: [] });
  const id = rest[0];
  const codexHome = flags["codex-home"] || null;
  const meta = readMeta(id, codexHome);
  if (!meta) process.exit(1);

  if (meta.status === "cancelled") {
    process.exit(0);
  }

  const p = paths(id, codexHome);
  updateMeta(id, { status: "running", phase: "codex working", pid: process.pid }, codexHome);

  let code = 1;
  try {
    code = await runCodexToLog(meta.args, {
      cwd: meta.cwd,
      codexHome: meta.codexHome || codexHome,
      logPath: p.log,
      promptPath: meta.hasPrompt ? p.prompt : null,
      onSpawn: (childPid) => {
        const cur = readMeta(id, codexHome);
        if (cur?.status === "cancelled") {
          terminateProcessTree(childPid);
          return;
        }
        updateMeta(id, { childPid }, codexHome);
      }
    });
  } catch (err) {
    fs.appendFileSync(p.log, `\n[codex-runner] worker error: ${err?.stack || err}\n`, "utf8");
    code = 1;
  }

  const latest = readMeta(id, codexHome);
  if (latest?.status === "cancelled") {
    process.exit(0);
  }

  const outContent = fs.existsSync(p.output) ? fs.readFileSync(p.output, "utf8").trim() : "";
  if (!outContent && fs.existsSync(p.log)) {
    const fallback = fs.readFileSync(p.log, "utf8");
    fs.writeFileSync(p.output, fallback, "utf8");
  }

  updateMeta(
    id,
    {
      status: code === 0 ? "completed" : "failed",
      phase: code === 0 ? "done" : `codex exited ${code}`,
      exitCode: code,
      finishedAt: new Date().toISOString()
    },
    codexHome
  );
  process.exit(0);
}

// ---------------------------------------------------------------------------
// status / result / cancel
// ---------------------------------------------------------------------------

function cmdStatus(rawRest) {
  const valueFlags = ["cwd", "codex-home"];
  const boolFlags = ["all"];
  const tokens = normalizeSlashFlags(rawRest, { valueFlags, boolFlags });
  const { flags, rest } = parseFlags(tokens, { valueFlags, boolFlags });
  const codexHome = flags["codex-home"] || null;
  const id = rest[0];

  if (id) {
    if (!isValidJobId(id)) {
      process.stdout.write(`Invalid job ID \`${id}\`.\n`);
      return 1;
    }
    const meta = reconcileJob(readMeta(id, codexHome), codexHome);
    if (!meta) {
      process.stdout.write(`No Codex job found with ID \`${id}\`.\n`);
      return 1;
    }
    const lines = [
      `# Codex job ${id}`,
      ``,
      `- Kind: ${meta.kind}`,
      `- Status: ${meta.status}`,
      `- Phase: ${meta.phase}`,
      `- Elapsed: ${elapsed(meta)}`,
      `- CWD: ${meta.cwd}`,
      `- Summary: ${meta.summary ?? "—"}`
    ];
    if (meta.status === "completed" || meta.status === "failed") {
      lines.push(``, `Fetch output: \`result ${id}\``);
    }
    process.stdout.write(lines.join("\n") + "\n");
    return 0;
  }

  const cwd = resolveWorkdir(flags);
  const showAll = Boolean(flags.all);
  const jobs = listJobs({ cwd, all: showAll, codexHome });
  if (jobs.length === 0) {
    process.stdout.write(
      showAll
        ? "No Codex jobs recorded yet.\n"
        : `No Codex jobs recorded for ${cwd} yet (pass --all to view all directories).\n`
    );
    return 0;
  }
  const rows = jobs
    .slice(0, 20)
    .map(
      (j) =>
        `| ${j.id} | ${j.kind} | ${j.status} | ${escapeTableCell(j.phase)} | ${elapsed(j)} | ${escapeTableCell(j.summary)} |`
    )
    .join("\n");
  process.stdout.write(
    `| Job ID | Kind | Status | Phase | Elapsed | Summary |\n|---|---|---|---|---|---|\n${rows}\n`
  );
  return 0;
}

function cmdResult(rawRest) {
  const valueFlags = ["cwd", "codex-home"];
  const boolFlags = ["all"];
  const tokens = normalizeSlashFlags(rawRest, { valueFlags, boolFlags });
  const { flags, rest } = parseFlags(tokens, { valueFlags, boolFlags });
  const codexHome = flags["codex-home"] || null;
  let id = rest[0];

  if (!id) {
    const cwd = resolveWorkdir(flags);
    const jobs = listJobs({ cwd, all: Boolean(flags.all), codexHome }).filter(
      (j) => j.status === "completed" || j.status === "failed"
    );
    if (jobs.length === 0) {
      process.stdout.write("No finished Codex jobs to show. Try `status --all`.\n");
      return 1;
    }
    id = jobs[0].id;
  } else if (!isValidJobId(id)) {
    process.stdout.write(`Invalid job ID \`${id}\`.\n`);
    return 1;
  }

  const meta = reconcileJob(readMeta(id, codexHome), codexHome);
  if (!meta) {
    process.stdout.write(`No Codex job found with ID \`${id}\`.\n`);
    return 1;
  }
  if (meta.status === "running" || meta.status === "starting") {
    process.stdout.write(`Job \`${id}\` is still ${meta.status}. Check \`status ${id}\`.\n`);
    return 0;
  }
  const p = paths(id, codexHome);
  let body = "";
  if (fs.existsSync(p.output)) {
    body = fs.readFileSync(p.output, "utf8").trim();
  }
  if (!body && fs.existsSync(p.log)) {
    body = fs.readFileSync(p.log, "utf8").trim();
  }
  if (!body) body = "(no output captured)";
  process.stdout.write(`# Codex ${meta.kind} result — ${id} (${meta.status})\n\n${body}\n`);
  return meta.status === "completed" ? 0 : 1;
}

function cmdCancel(rawRest) {
  const valueFlags = ["cwd", "codex-home"];
  const boolFlags = ["all"];
  const tokens = normalizeSlashFlags(rawRest, { valueFlags, boolFlags });
  const { flags, rest } = parseFlags(tokens, { valueFlags, boolFlags });
  const codexHome = flags["codex-home"] || null;
  let id = rest[0];

  if (!id) {
    const cwd = resolveWorkdir(flags);
    const active = listJobs({ cwd, all: Boolean(flags.all), codexHome }).filter(
      (j) => j.status === "running" || j.status === "starting"
    );
    if (active.length === 0) {
      process.stdout.write("No active Codex jobs to cancel.\n");
      return 0;
    }
    id = active[0].id;
  } else if (!isValidJobId(id)) {
    process.stdout.write(`Invalid job ID \`${id}\`.\n`);
    return 1;
  }

  const meta = reconcileJob(readMeta(id, codexHome), codexHome);
  if (!meta) {
    process.stdout.write(`No Codex job found with ID \`${id}\`.\n`);
    return 1;
  }
  if (TERMINAL_STATUSES.has(meta.status)) {
    process.stdout.write(`Job \`${id}\` is already ${meta.status} — nothing to cancel.\n`);
    return 0;
  }

  // Write `cancelled` state BEFORE killing processes so the worker cannot race and overwrite it with `failed`.
  updateMeta(
    id,
    { status: "cancelled", phase: "cancelled by user", finishedAt: new Date().toISOString() },
    codexHome
  );
  if (meta.childPid && pidAlive(meta.childPid)) {
    terminateProcessTree(meta.childPid);
  }
  if (meta.pid && pidAlive(meta.pid)) {
    terminateProcessTree(meta.pid);
  }
  process.stdout.write(`Cancelled Codex job \`${id}\`.\n`);
  return 0;
}

// ---------------------------------------------------------------------------
// helpers + dispatch
// ---------------------------------------------------------------------------

function shorten(text, limit = 72) {
  const s = String(text ?? "").replace(/\s+/g, " ").trim();
  return s.length <= limit ? s : `${s.slice(0, limit - 1)}...`;
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);

  switch (command) {
    case "setup":
      return cmdSetup(rest);
    case "review":
      return cmdReview("review", rest);
    case "adversarial-review":
      return cmdReview("adversarial-review", rest);
    case "task":
      return cmdTask(rest);
    case "status":
      return cmdStatus(rest);
    case "result":
      return cmdResult(rest);
    case "cancel":
      return cmdCancel(rest);
    case "__run-job":
      return runJob(rest);
    default:
      process.stdout.write(
        "Usage: codex-runner.mjs <setup|review|adversarial-review|task|status|result|cancel> [options] [prompt]\n"
      );
      return 1;
  }
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === path.resolve(__filename).toLowerCase();

if (isEntrypoint) {
  main()
    .then((code) => {
      if (typeof code === "number") process.exitCode = code;
    })
    .catch((err) => {
      process.stderr.write(`codex-runner error: ${err?.message || err}\n`);
      process.exitCode = 1;
    });
}
