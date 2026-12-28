# @undone/notes-mcp (MIT)

Model Context Protocol (MCP) server for **Undone Notes**. Connect **Claude Desktop, Claude Code, Antigravity, Cursor, or any MCP agent** to organize notebooks, read/write Markdown notes, compose spatial `@undone/canvas` diagrams & flashcards, manage Kanban boards, and schedule study tasks.

## Modes
1. **Local Directory / Git Mode (`--dir <path>` or `UNDONE_NOTES_DIR`):** `$0` server cost, 100% offline against your cloned `undone-notes` folder.
2. **Cloud GitHub Lease Mode (`--key undone_mcp_...` or `UNDONE_MCP_KEY`):** Fetches a 50-minute GitHub lease from `/api/notes/mcp/lease` and runs all reads/writes/merges directly from your machine against GitHub.
3. **Hosted Streamable HTTP (`POST /api/notes/mcp`):** Available on `Elite` and `Elite+` plans.
