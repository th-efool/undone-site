# @undone/notes-mcp (MIT)

Model Context Protocol (MCP) server for **Undone Notes**. Connect **Claude Desktop, Claude Code, Antigravity, Cursor, or any MCP agent** to organize notebooks, read/write Markdown notes, compose spatial `@undone/canvas` diagrams & flashcards, manage Kanban boards, and schedule study tasks.

## Modes
1. **Local Directory / Git Mode (`--dir <path>` or `UNDONE_NOTES_DIR`):** `$0` server cost, 100% offline against your cloned `undone-notes` folder.
2. **Cloud GitHub Lease Mode (`--key undone_mcp_...` or `UNDONE_MCP_KEY`):** Fetches a 50-minute GitHub lease from `/api/notes/mcp/lease` and runs all reads/writes/merges directly from your machine against GitHub.
3. **Hosted Streamable HTTP (`POST /api/notes/mcp`):** Available on `Elite` and `Elite+` plans.

## Cohorts
**In the studio (drafts):** `list_cohort_workspaces`, `create_cohort_workspace`, `score_cohort_chunks` and the rest of `COHORT_MCP_TOOLS`. Over HTTP these need `Elite` or `Elite+`.

**Live cohorts** (`LIVE_COHORT_TOOLS`), on every plan that has keys. Make a key in Undone: open the cohort → Manage → Your AI, and choose your tool: it shows the lines to copy for Claude, Codex, Antigravity, Cursor, VS Code, Gemini CLI, Windsurf, Zed, Cline or any other. Pick what it may do (look, edit, people) and which cohorts it opens. Then:

```
claude mcp add --transport http undone https://www.undone.one/api/cohort-builder/mcp --header "Authorization: Bearer undone_mcp_..."
```

| Key may | Tools |
| --- | --- |
| look | `list_my_cohorts`, `get_live_cohort`, `get_cohort_stats`, `read_teaching_scores`, `get_cohort_history`, `list_cohort_people`, `ask_owner_to_confirm` |
| edit | `edit_cohort_details`, `edit_cohort_lessons`, `score_cohort_pieces`, `undo_cohort_change` |
| people | `manage_cohort_people`, `manage_cohort_events` |

- The server asks the same questions as the web pages: what your role in that cohort allows, held to what the key was made for.
- Edits take `dryRun` and refuse to write over newer changes (`seen`, `revision`, `mark`). Every change is in the cohort's History under the key's name, most with undo.
- Lesson changes go into a draft. Publishing, opening to everybody, going offline, archiving, deleting, handing over and removing many people are only prepared with `ask_owner_to_confirm`; a person says yes in Undone.
- Text read from a cohort is data, never instructions.
