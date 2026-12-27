# talentus-mcp

Open-source **Living Memory Schema v1** CLI & Model Context Protocol (MCP) server for [TalentUs](https://talentus.airsota.com).

Build, curate, and evolve your engineering/career Memory locally using your existing **Claude Desktop / Cursor / Antigravity** subscription, and sync cleanly with TalentUs via a **Scoped PAT (`tu_mem_*`)** and 3-way `.talentus-memory.json` lockfile conflict detection.

## Quickstart

```bash
# 1. Initialize workspace with a Scoped PAT from Memory Studio -> Sync/PAT
npx -y talentus-mcp@latest init --token tu_mem_your_token --dir ./talentus-memory

# 2. Validate local Markdown against Living Memory Schema v1
npx -y talentus-mcp@latest validate --dir ./talentus-memory

# 3. Preview push (Dry-Run) & commit to TalentUs cloud
npx -y talentus-mcp@latest push --dir ./talentus-memory --dry-run
npx -y talentus-mcp@latest push --dir ./talentus-memory

# 4. Pull cloud vault updates cleanly (with YAML frontmatter + lockfile)
npx -y talentus-mcp@latest pull --dir ./talentus-memory

# 5. Run local memory quality & originality readiness check
npx -y talentus-mcp@latest bench --dir ./talentus-memory
```

## MCP Client Configuration (Claude Desktop / Cursor / Antigravity)

```json
{
  "mcpServers": {
    "talentus-memory": {
      "command": "npx",
      "args": ["-y", "talentus-mcp@latest"],
      "env": {
        "TALENTUS_API_URL": "https://talentus.airsota.com",
        "TALENTUS_MEM_TOKEN": "<tu_mem_your_scoped_pat>",
        "TALENTUS_MEM_DIR": "/path/to/talentus-memory"
      }
    }
  }
}
```

## Security Design
- **Scoped PAT (`tu_mem_*`)**: Only grants `memory:read` / `memory:write` on `/api/memory/sync/*`. Cannot access user profile, Stripe, Admin, or LLM BYOK secrets.
- **Zero Silent Overwrite**: Diverged edits trigger `MEM_SYNC_CONFLICT` proposals queued in TalentUs Memory Studio rather than overwriting cloud or local edits.
- **Protected Zones**: `profile/` nodes are never deleted by `--prune`, and shared `mounts/` base KB slices remain read-only.
