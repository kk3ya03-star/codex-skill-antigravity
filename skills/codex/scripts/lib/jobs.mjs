// Background-job store for Codex runs.
// Windows-safe path normalization, strict Job ID whitelist (prevents traversal),
// atomic meta.json writes, and TOCTOU-safe reconciliation with finishedAt.
//
// Each job directory:
//   <CODEX_HOME>/antigravity-plugin/jobs/<job-id>/
//     meta.json     job metadata + live status
//     prompt.txt    optional prompt fed via stdin to codex
//     codex.log     streamed stdout+stderr from codex
//     output.txt    final captured message (-o) or fallback log
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const JOB_ID_RE = /^[a-z0-9][a-z0-9-]{0,127}$/i;
const STARTING_GRACE_MS = 15_000;
const TERMINAL_STATUSES = new Set(["completed", "failed", "cancelled"]);

/**
 * Validate a job ID to prevent path traversal outside `jobs/`.
 * @param {string} id
 */
export function isValidJobId(id) {
  return typeof id === "string" && JOB_ID_RE.test(id);
}

export function assertValidJobId(id) {
  if (!isValidJobId(id)) {
    throw new Error(`Invalid job ID "${id}": only letters, digits, and hyphens are allowed.`);
  }
}

/**
 * Normalize paths for cross-platform comparison (case-insensitive on Windows).
 * @param {string} p
 */
export function normalizePath(p) {
  const resolved = path.resolve(p || ".");
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

export function jobsRoot(codexHome) {
  const base = codexHome || process.env.CODEX_HOME || path.join(os.homedir(), ".codex");
  return path.join(base, "antigravity-plugin", "jobs");
}

function jobDir(id, codexHome) {
  assertValidJobId(id);
  const root = path.resolve(jobsRoot(codexHome));
  const resolved = path.resolve(root, id);
  if (path.dirname(resolved) !== root) {
    throw new Error(`Invalid job ID "${id}": escapes jobs directory.`);
  }
  return resolved;
}

export function newJobId(kind) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const rand = crypto.randomBytes(3).toString("hex");
  return `${kind}-${stamp}-${rand}`;
}

export function createJob(meta, codexHome) {
  const dir = jobDir(meta.id, codexHome);
  fs.mkdirSync(dir, { recursive: true });
  const record = {
    status: "starting",
    phase: "queued",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    pid: null,
    childPid: null,
    exitCode: null,
    codexHome: codexHome ? path.resolve(codexHome) : null,
    ...meta
  };
  writeMeta(meta.id, record, codexHome);
  return record;
}

export function paths(id, codexHome) {
  const dir = jobDir(id, codexHome);
  return {
    dir,
    meta: path.join(dir, "meta.json"),
    prompt: path.join(dir, "prompt.txt"),
    log: path.join(dir, "codex.log"),
    output: path.join(dir, "output.txt")
  };
}

export function readMeta(id, codexHome) {
  if (!isValidJobId(id)) return null;
  try {
    return JSON.parse(fs.readFileSync(paths(id, codexHome).meta, "utf8"));
  } catch {
    return null;
  }
}

/**
 * Atomically write meta.json via temp file + rename to avoid partial/corrupt reads.
 */
export function writeMeta(id, meta, codexHome) {
  const p = paths(id, codexHome).meta;
  meta.updatedAt = new Date().toISOString();
  const payload = JSON.stringify(meta, null, 2);
  const tmp = `${p}.${process.pid}.${crypto.randomBytes(3).toString("hex")}.tmp`;
  fs.writeFileSync(tmp, payload, "utf8");
  try {
    fs.renameSync(tmp, p);
  } catch {
    // Fallback on Windows if another reader momentarily holds a handle on target
    try {
      fs.writeFileSync(p, payload, "utf8");
    } finally {
      try {
        if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
      } catch {
        /* ignore */
      }
    }
  }
}

export function updateMeta(id, patch, codexHome) {
  const meta = readMeta(id, codexHome);
  if (!meta) return null;
  Object.assign(meta, patch);
  writeMeta(id, meta, codexHome);
  return meta;
}

/**
 * Reconcile a job record safely (TOCTOU-protected):
 * Before marking an exited process as `failed`, re-reads `meta.json` from disk so a
 * worker that just finished writing `completed` (or updated its PID) is never overwritten.
 */
export function reconcileJob(meta, codexHome) {
  if (!meta) return null;
  if (TERMINAL_STATUSES.has(meta.status)) {
    return meta;
  }
  const hasAnyPid = Boolean(meta.childPid || meta.pid);
  const alive = pidAlive(meta.pid) || pidAlive(meta.childPid);

  if (hasAnyPid && !alive) {
    // Re-read from disk to guard against TOCTOU race where the worker just finished cleanly.
    const fresh = readMeta(meta.id, codexHome);
    if (fresh) {
      if (TERMINAL_STATUSES.has(fresh.status) || pidAlive(fresh.pid) || pidAlive(fresh.childPid)) {
        Object.assign(meta, fresh);
        return meta;
      }
      Object.assign(meta, fresh);
    }
    meta.status = "failed";
    meta.phase = "process exited without reporting completion";
    if (!meta.finishedAt) meta.finishedAt = new Date().toISOString();
    writeMeta(meta.id, meta, codexHome);
    return meta;
  }

  if (!hasAnyPid && meta.status === "starting") {
    const ageMs = Date.now() - Date.parse(meta.createdAt || "");
    if (Number.isFinite(ageMs) && ageMs > STARTING_GRACE_MS) {
      const fresh = readMeta(meta.id, codexHome);
      if (fresh) {
        if (TERMINAL_STATUSES.has(fresh.status) || pidAlive(fresh.pid) || pidAlive(fresh.childPid)) {
          Object.assign(meta, fresh);
          return meta;
        }
        Object.assign(meta, fresh);
      }
      meta.status = "failed";
      meta.phase = "worker failed to start";
      if (!meta.finishedAt) meta.finishedAt = new Date().toISOString();
      writeMeta(meta.id, meta, codexHome);
    }
  }
  return meta;
}

/**
 * List jobs, newest first. Filtered to `cwd` unless `all` is set.
 */
export function listJobs({ cwd, all = false, codexHome } = {}) {
  const root = jobsRoot(codexHome);
  if (!fs.existsSync(root)) return [];
  const targetCwd = cwd ? normalizePath(cwd) : null;
  const ids = fs
    .readdirSync(root)
    .filter((name) => isValidJobId(name) && fs.existsSync(path.join(root, name, "meta.json")));
  const jobs = [];
  for (const id of ids) {
    const meta = readMeta(id, codexHome);
    if (!meta) continue;
    reconcileJob(meta, codexHome);
    if (all || !targetCwd || normalizePath(meta.cwd) === targetCwd) {
      jobs.push(meta);
    }
  }
  jobs.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return jobs;
}

export function pidAlive(pid) {
  if (!Number.isFinite(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === "EPERM";
  }
}

export function elapsed(meta) {
  const start = Date.parse(meta.createdAt);
  const end = meta.finishedAt ? Date.parse(meta.finishedAt) : Date.now();
  const secs = Math.max(0, Math.round((end - start) / 1000));
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  return `${mins}m${String(secs % 60).padStart(2, "0")}s`;
}
