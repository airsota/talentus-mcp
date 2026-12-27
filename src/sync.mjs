import fs from "node:fs";
import path from "node:path";
import { serializeLivingMemoryMd, validateVault, walkMarkdownFiles, parseFrontmatter, writeLockfile } from "./schema.mjs";

export function loadConfig(dir = process.cwd()) {
  const rcPath = path.join(dir, ".talentus-rc.json");
  let rc = {};
  if (fs.existsSync(rcPath)) {
    try {
      rc = JSON.parse(fs.readFileSync(rcPath, "utf8")) || {};
    } catch {}
  }
  return {
    apiUrl: process.env.TALENTUS_API_URL || rc.apiUrl || "https://talentus.airsota.com",
    token: process.env.TALENTUS_MEM_TOKEN || rc.token || "",
    dir: process.env.TALENTUS_MEM_DIR || dir,
  };
}

export function initWorkspace({ dir, token, apiUrl }) {
  fs.mkdirSync(path.join(dir, "original"), { recursive: true });
  fs.mkdirSync(path.join(dir, "learning"), { recursive: true });

  const rcPath = path.join(dir, ".talentus-rc.json");
  fs.writeFileSync(rcPath, JSON.stringify({ apiUrl, token }, null, 2) + "\n", { mode: 0o600 });

  const starterPath = path.join(dir, "original", "playbook-template.md");
  if (!fs.existsSync(starterPath)) {
    const content = serializeLivingMemoryMd(
      {
        node_path: "original/playbook-template.md",
        title: "AI System Architecture Playbook",
        memory_class: "production_playbook",
        visibility_scope: "private_only",
        version: 1,
      },
      "# AI System Architecture Playbook\n\n## Core Bottleneck\n- Describe P99 latency, throughput, and real trade-offs.\n\n## Bar-Raiser Follow-up\n- How did you verify offline/online parity?"
    );
    fs.writeFileSync(starterPath, content, "utf8");
  }
  writeLockfile(dir, { nodes: {} });
  return { dir, rcPath, starterPath };
}

async function apiJson(url, token, init = {}) {
  if (!token) throw new Error("Missing TALENTUS_MEM_TOKEN. Run `talentus-mcp init --token tu_mem_...` first.");
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(init.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.detail?.message || data?.detail || `HTTP ${res.status}`);
  }
  return data;
}

export async function pushSync({ dir, token, apiUrl, dryRun = false, prune = false }) {
  const checked = validateVault(dir);
  if (!checked.valid) {
    return { ok: false, validation_errors: checked.errors };
  }
  const endpoint = dryRun ? "/api/memory/sync/preview" : "/api/memory/sync/commit";
  const result = await apiJson(`${apiUrl.replace(/\/$/, "")}${endpoint}`, token, {
    method: "POST",
    body: JSON.stringify({ items: checked.items, prune }),
  });
  return { ok: true, dryRun, result };
}

export async function pullSync({ dir, token, apiUrl }) {
  const data = await apiJson(`${apiUrl.replace(/\/$/, "")}/api/memory/sync/export?format=json`, token);
  let written = 0;
  for (const item of data.items || []) {
    const safeRel = String(item.node_path || "").replace(/^\/+/, "");
    if (!safeRel || safeRel.includes("..")) continue;
    const target = path.join(dir, safeRel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, String(item.raw_markdown || ""), "utf8");
    written += 1;
  }
  writeLockfile(dir, { exported_at: data.exported_at, nodes: data.nodes || {} });
  return { ok: true, written, total: (data.items || []).length };
}

export function localBench(dir) {
  const files = walkMarkdownFiles(dir);
  const details = files.map((f) => {
    const raw = fs.readFileSync(f.absPath, "utf8");
    const { meta, body } = parseFrontmatter(raw);
    const hasMetrics = /\d+(?:\.\d+)?%|\d+\s?(?:ms|s|x|qps|k|m)/i.test(body);
    const wordScore = Math.min(60, Math.round((body.trim().length / 600) * 60));
    const metricBonus = hasMetrics ? 40 : 0;
    return {
      node_path: meta.node_path || f.relPath,
      memory_class: meta.memory_class || "production_playbook",
      chars: body.trim().length,
      has_quantitative_metrics: hasMetrics,
      readiness_score: wordScore + metricBonus,
    };
  });
  const avg = details.length ? Math.round(details.reduce((s, d) => s + d.readiness_score, 0) / details.length) : 0;
  return { total_files: details.length, avg_readiness_score: avg, modules: details };
}
