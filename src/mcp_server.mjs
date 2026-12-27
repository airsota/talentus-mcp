import readline from "node:readline";
import { validateVault } from "./schema.mjs";
import { loadConfig, pullSync, pushSync, localBench } from "./sync.mjs";

const TOOLS = [
  {
    name: "memory_validate_local",
    description: "Validate local Markdown files against Living Memory Schema v1",
    inputSchema: {
      type: "object",
      properties: { dir: { type: "string", description: "Optional workspace path" } },
    },
  },
  {
    name: "memory_sync_preview",
    description: "Dry-run diff of local Living Memory vault against TalentUs cloud",
    inputSchema: {
      type: "object",
      properties: { dir: { type: "string" }, prune: { type: "boolean" } },
    },
  },
  {
    name: "memory_sync_commit",
    description: "Commit local Living Memory updates to TalentUs cloud (creates conflict proposals instead of overwriting)",
    inputSchema: {
      type: "object",
      properties: { dir: { type: "string" }, prune: { type: "boolean" } },
    },
  },
  {
    name: "memory_sync_pull",
    description: "Pull latest Living Memory modules & lockfile from TalentUs cloud",
    inputSchema: {
      type: "object",
      properties: { dir: { type: "string" } },
    },
  },
  {
    name: "memory_local_bench",
    description: "Evaluate local memory modules for quantitative metrics and personalization readiness",
    inputSchema: {
      type: "object",
      properties: { dir: { type: "string" } },
    },
  },
];

export async function handleRpcMessage(msg) {
  const { id, method, params } = msg || {};
  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "talentus-mcp", version: "0.1.0" },
      },
    };
  }
  if (method === "notifications/initialized") {
    return null;
  }
  if (method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  }
  if (method === "tools/call") {
    const name = params?.name;
    const args = params?.arguments || {};
    const cfg = loadConfig(args.dir || process.cwd());
    try {
      let out;
      if (name === "memory_validate_local") out = validateVault(cfg.dir);
      else if (name === "memory_sync_preview") out = await pushSync({ ...cfg, dryRun: true, prune: Boolean(args.prune) });
      else if (name === "memory_sync_commit") out = await pushSync({ ...cfg, dryRun: false, prune: Boolean(args.prune) });
      else if (name === "memory_sync_pull") out = await pullSync(cfg);
      else if (name === "memory_local_bench") out = localBench(cfg.dir);
      else throw new Error(`Unknown tool: ${name}`);

      return {
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] },
      };
    } catch (err) {
      return {
        jsonrpc: "2.0",
        id,
        result: { isError: true, content: [{ type: "text", text: String(err?.message || err) }] },
      };
    }
  }
  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}

export function startMcpStdioServer() {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const msg = JSON.parse(trimmed);
      const resp = await handleRpcMessage(msg);
      if (resp) process.stdout.write(JSON.stringify(resp) + "\n");
    } catch (err) {
      process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: String(err) } }) + "\n");
    }
  });
}
