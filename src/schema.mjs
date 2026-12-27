import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const SCHEMA_VERSION = "living-memory/v1";
export const VALID_CLASSES = new Set([
  "insider_rubric",
  "career_intel",
  "production_playbook",
  "project_framing",
  "foundational_ref",
]);
export const VALID_VISIBILITY = new Set(["private_only", "match_capsule", "playable_asset"]);

export function sha256(text) {
  return crypto.createHash("sha256").update(text || "", "utf8").digest("hex");
}

export function parseFrontmatter(raw) {
  const normalized = (raw || "").replace(/\r\n/g, "\n");
  const match = normalized.match(/^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/);
  if (!match) return { meta: {}, body: normalized };
  const meta = {};
  for (const line of match[1].split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes(":")) continue;
    const idx = trimmed.indexOf(":");
    const key = trimmed.slice(0, idx).trim();
    let val = trimmed.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    } else if (/^\d+$/.test(val)) {
      val = Number(val);
    }
    meta[key] = val;
  }
  return { meta, body: match[2] };
}

export function serializeLivingMemoryMd(meta, body) {
  const lines = [
    `schema: ${SCHEMA_VERSION}`,
    `node_path: ${meta.node_path}`,
    `title: "${String(meta.title || "").replace(/"/g, '\\"')}"`,
    `memory_class: ${meta.memory_class || "production_playbook"}`,
    `origin_tier: ${meta.origin_tier || "user_original"}`,
    `visibility_scope: ${meta.visibility_scope || "private_only"}`,
    `version: ${Number(meta.version || 1)}`,
    `content_sha256: ${meta.content_sha256 || sha256(body)}`,
  ];
  return `---\n${lines.join("\n")}\n---\n\n${(body || "").trim()}\n`;
}

export function walkMarkdownFiles(dir, root = dir, out = []) {
  if (!fs.existsSync(root)) return out;
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) {
      walkMarkdownFiles(dir, full, out);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) {
      out.push({
        absPath: full,
        relPath: path.relative(dir, full).replace(/\\/g, "/"),
      });
    }
  }
  return out;
}

export function readLockfile(dir) {
  const lockPath = path.join(dir, ".talentus-memory.json");
  if (!fs.existsSync(lockPath)) return { schema: SCHEMA_VERSION, nodes: {} };
  try {
    return JSON.parse(fs.readFileSync(lockPath, "utf8")) || { schema: SCHEMA_VERSION, nodes: {} };
  } catch {
    return { schema: SCHEMA_VERSION, nodes: {} };
  }
}

export function writeLockfile(dir, lockData) {
  const lockPath = path.join(dir, ".talentus-memory.json");
  fs.writeFileSync(lockPath, JSON.stringify({ schema: SCHEMA_VERSION, ...lockData }, null, 2) + "\n", "utf8");
}

export function validateVault(dir) {
  const files = walkMarkdownFiles(dir);
  const errors = [];
  const items = [];
  const lock = readLockfile(dir);

  for (const f of files) {
    if (f.relPath.includes("..")) {
      errors.push({ file: f.relPath, code: "MEM_INVALID_PATH", message: "Path traversal not allowed" });
      continue;
    }
    const raw = fs.readFileSync(f.absPath, "utf8");
    const { meta, body } = parseFrontmatter(raw);
    const nodePath = String(meta.node_path || f.relPath);
    if (body.trim().length < 8) {
      errors.push({ file: f.relPath, code: "MEM_CONTENT_TOO_SHORT", message: "Body must be >= 8 characters" });
      continue;
    }
    const memClass = String(meta.memory_class || "production_playbook");
    const visScope = String(meta.visibility_scope || "private_only");
    if (meta.memory_class && !VALID_CLASSES.has(memClass)) {
      errors.push({ file: f.relPath, code: "MEM_INVALID_CLASS", message: `Unsupported memory_class: ${memClass}` });
    }
    if (meta.visibility_scope && !VALID_VISIBILITY.has(visScope)) {
      errors.push({ file: f.relPath, code: "MEM_INVALID_VIS", message: `Unsupported visibility_scope: ${visScope}` });
    }
    const lockMeta = (lock.nodes || {})[nodePath] || {};
    items.push({
      node_path: nodePath,
      title: String(meta.title || path.basename(nodePath, ".md")),
      content_md: body.trim() + "\n",
      raw_markdown: raw,
      memory_class: VALID_CLASSES.has(memClass) ? memClass : "production_playbook",
      visibility_scope: VALID_VISIBILITY.has(visScope) ? visScope : "private_only",
      base_version: meta.version ?? lockMeta.version ?? null,
      base_sha256: String(meta.content_sha256 || lockMeta.content_sha256 || ""),
    });
  }
  return { valid: errors.length === 0, files_count: files.length, errors, items };
}
