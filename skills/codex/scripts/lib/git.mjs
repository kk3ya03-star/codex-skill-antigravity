// Git scope detection for Codex reviews (Windows-safe, surfaces git errors instead of swallowing them).
import { spawnSync } from "node:child_process";

export const VALID_SCOPES = new Set(["auto", "working-tree", "branch"]);

/**
 * Run a git command synchronously and preserve exit status + stderr.
 * @param {string[]} args
 * @param {string} cwd
 * @returns {{ ok: boolean, status: number, stdout: string, stderr: string }}
 */
export function gitRun(args, cwd) {
  const result = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
    windowsHide: true
  });
  const stderr = (result.stderr || (result.error ? String(result.error.message) : "")).trim();
  return {
    ok: !result.error && result.status === 0,
    status: result.status ?? 1,
    stdout: (result.stdout ?? "").trim(),
    stderr
  };
}

/**
 * Legacy helper returning trimmed stdout or "" on error.
 */
export function git(args, cwd) {
  const res = gitRun(args, cwd);
  return res.ok ? res.stdout : "";
}

/**
 * Check whether `cwd` is inside a git work tree, distinguishing real git errors
 * (such as Windows `safe.directory` / dubious ownership or bare/`.git` dirs)
 * from simply not being a git repository.
 * @param {string} cwd
 * @returns {{ isRepo: boolean, error: string|null }}
 */
export function checkGitRepo(cwd) {
  const res = gitRun(["rev-parse", "--is-inside-work-tree"], cwd);
  if (res.ok && res.stdout === "true") {
    return { isRepo: true, error: null };
  }
  if (res.ok && res.stdout === "false") {
    return {
      isRepo: false,
      error: "Path is inside a .git directory or bare repository (no working tree)."
    };
  }
  if (/not a git repository/i.test(res.stderr)) {
    return { isRepo: false, error: null };
  }
  return {
    isRepo: false,
    error: res.stderr || `git rev-parse exited ${res.status}`
  };
}

/** @param {string} cwd */
export function isGitRepo(cwd) {
  return checkGitRepo(cwd).isRepo;
}

/**
 * Verify a git ref resolves to a commit.
 */
function refExists(cwd, ref) {
  return gitRun(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], cwd).ok;
}

/**
 * Auto-detect default base branch when `--scope branch` is used without `--base`.
 */
function detectDefaultBranch(cwd) {
  const originHead = gitRun(["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"], cwd);
  if (originHead.ok && originHead.stdout) {
    const shortName = originHead.stdout.replace(/^origin\//, "");
    if (refExists(cwd, shortName)) return shortName;
    if (refExists(cwd, originHead.stdout)) return originHead.stdout;
  }
  for (const candidate of ["main", "master"]) {
    if (refExists(cwd, candidate)) return candidate;
  }
  return null;
}

/**
 * Summarise what would be reviewed so the caller can size the run.
 * Returns `error` on invalid scope, conflicting flags, missing base ref, or git failures.
 * @param {string} cwd
 * @param {{ base?: string|null, scope?: string }} options
 * @returns {{ empty: boolean, summary: string, base: string|null, scope: string, error: string|null }}
 */
export function describeReviewTarget(cwd, options = {}) {
  const scope = options.scope ?? "auto";
  const base = options.base ?? null;

  if (!VALID_SCOPES.has(scope)) {
    return {
      empty: false,
      summary: "",
      base,
      scope,
      error: `Invalid --scope "${scope}". Allowed values: auto, working-tree, branch.`
    };
  }

  if (scope === "working-tree" && base) {
    return {
      empty: false,
      summary: "",
      base,
      scope,
      error: `Cannot combine --scope working-tree with --base "${base}". Use --scope branch (or omit --scope) when specifying --base.`
    };
  }

  if (scope === "branch" || (scope === "auto" && base)) {
    let ref = base;
    if (!ref) {
      ref = detectDefaultBranch(cwd);
      if (!ref) {
        return {
          empty: false,
          summary: "",
          base: null,
          scope: "branch",
          error: "Could not detect default base branch (tried origin/HEAD, main, master). Pass `--base <ref>` explicitly."
        };
      }
    } else if (!refExists(cwd, ref)) {
      return {
        empty: false,
        summary: "",
        base: ref,
        scope: "branch",
        error: `Base ref "${ref}" does not exist or has no commits in ${cwd}.`
      };
    }

    const namesRes = gitRun(["diff", "--name-only", `${ref}...HEAD`], cwd);
    if (!namesRes.ok) {
      return {
        empty: false,
        summary: "",
        base: ref,
        scope: "branch",
        error: `git diff failed against "${ref}": ${namesRes.stderr || `exit ${namesRes.status}`}`
      };
    }
    const statRes = gitRun(["diff", "--shortstat", `${ref}...HEAD`], cwd);
    return {
      empty: namesRes.stdout.length === 0,
      summary: (statRes.ok && statRes.stdout) || "no committed differences from base",
      base: ref,
      scope: "branch",
      error: null
    };
  }

  // working-tree (default): staged + unstaged + untracked
  const statusRes = gitRun(["status", "--short", "--untracked-files=all"], cwd);
  if (!statusRes.ok) {
    return {
      empty: false,
      summary: "",
      base,
      scope: "working-tree",
      error: `git status failed: ${statusRes.stderr || `exit ${statusRes.status}`}`
    };
  }
  const stagedRes = gitRun(["diff", "--shortstat", "--cached"], cwd);
  const unstagedRes = gitRun(["diff", "--shortstat"], cwd);
  const summaryParts = [];
  if (stagedRes.ok && stagedRes.stdout) summaryParts.push(`staged: ${stagedRes.stdout}`);
  if (unstagedRes.ok && unstagedRes.stdout) summaryParts.push(`unstaged: ${unstagedRes.stdout}`);
  return {
    empty: statusRes.stdout.length === 0,
    summary:
      summaryParts.join("; ") ||
      (statusRes.stdout ? "untracked changes only" : "clean working tree"),
    base,
    scope: "working-tree",
    error: null
  };
}
