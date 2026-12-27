#!/usr/bin/env node
import path from "node:path";
import { validateVault } from "../src/schema.mjs";
import { initWorkspace, loadConfig, localBench, pullSync, pushSync } from "../src/sync.mjs";
import { startMcpStdioServer } from "../src/mcp_server.mjs";

function parseArgs(argv) {
  const out = { cmd: "mcp", flags: {} };
  const rest = [...argv];
  if (rest[0] && !rest[0].startsWith("-")) {
    out.cmd = rest.shift();
  }
  for (let i = 0; i < rest.length; i += 1) {
    const a = rest[i];
    if (a === "--dry-run" || a === "--prune") {
      out.flags[a.slice(2)] = true;
    } else if (a.startsWith("--") && i + 1 < rest.length) {
      out.flags[a.slice(2)] = rest[i + 1];
      i += 1;
    }
  }
  return out;
}

async function main() {
  const { cmd, flags } = parseArgs(process.argv.slice(2));
  if (cmd === "mcp") {
    startMcpStdioServer();
    return;
  }

  const targetDir = path.resolve(flags.dir || process.cwd());
  const cfg = loadConfig(targetDir);
  if (flags.token) cfg.token = flags.token;
  if (flags.url) cfg.apiUrl = flags.url;

  if (cmd === "init") {
    const res = initWorkspace(cfg);
    console.log(JSON.stringify({ ok: true, ...res }, null, 2));
    return;
  }
  if (cmd === "validate") {
    const res = validateVault(cfg.dir);
    console.log(JSON.stringify({ valid: res.valid, files_count: res.files_count, errors: res.errors }, null, 2));
    process.exitCode = res.valid ? 0 : 1;
    return;
  }
  if (cmd === "pull") {
    const res = await pullSync(cfg);
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  if (cmd === "push") {
    const res = await pushSync({ ...cfg, dryRun: Boolean(flags["dry-run"]), prune: Boolean(flags.prune) });
    console.log(JSON.stringify(res, null, 2));
    if (!res.ok) process.exitCode = 1;
    return;
  }
  if (cmd === "bench") {
    const res = localBench(cfg.dir);
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  console.error("Usage: talentus-mcp [mcp|init|validate|pull|push|bench] [--dir path] [--token pat] [--dry-run] [--prune]");
  process.exitCode = 2;
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exitCode = 1;
});
