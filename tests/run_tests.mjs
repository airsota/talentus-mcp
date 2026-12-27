import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { parseFrontmatter, serializeLivingMemoryMd, validateVault } from "../src/schema.mjs";
import { initWorkspace, localBench } from "../src/sync.mjs";
import { handleRpcMessage } from "../src/mcp_server.mjs";

test("Living Memory Schema v1 roundtrip & validation", () => {
  const md = serializeLivingMemoryMd(
    {
      node_path: "original/latency-playbook.md",
      title: "Latency Playbook",
      memory_class: "insider_rubric",
      visibility_scope: "match_capsule",
      version: 2,
    },
    "# Latency Playbook\n\nReduced P99 latency by 45% across 120 QPS traffic."
  );
  const parsed = parseFrontmatter(md);
  assert.equal(parsed.meta.schema, "living-memory/v1");
  assert.equal(parsed.meta.memory_class, "insider_rubric");
  assert.equal(parsed.meta.version, 2);
});

test("CLI init, validate & local bench workflow", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tmem-"));
  try {
    initWorkspace({ dir: tmp, token: "tu_mem_demo1234", apiUrl: "http://127.0.0.1:8002" });
    const val = validateVault(tmp);
    assert.equal(val.valid, true);
    assert.equal(val.files_count, 1);

    const bench = localBench(tmp);
    assert.equal(bench.total_files, 1);
    assert.ok(bench.avg_readiness_score > 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("MCP stdio JSON-RPC initialize, tools/list & validate tool call", async () => {
  const initResp = await handleRpcMessage({ jsonrpc: "2.0", id: 1, method: "initialize" });
  assert.equal(initResp.result.serverInfo.name, "talentus-mcp");

  const listResp = await handleRpcMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.ok(listResp.result.tools.some((t) => t.name === "memory_sync_commit"));

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tmcp-"));
  try {
    initWorkspace({ dir: tmp, token: "tu_mem_demo", apiUrl: "http://127.0.0.1:8002" });
    const callResp = await handleRpcMessage({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "memory_validate_local", arguments: { dir: tmp } },
    });
    const parsed = JSON.parse(callResp.result.content[0].text);
    assert.equal(parsed.valid, true);
    assert.equal(parsed.files_count, 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
