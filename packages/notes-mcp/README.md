# Undone MCP (MIT)

Your Undone notes, tasks and cohorts in Claude Code, Claude Desktop, Cursor and every other tool that speaks the Model Context Protocol.

## Set up
Make a key in Undone: Settings, AI tools. Then, in Claude Code:

```
claude mcp add --env UNDONE_MCP_KEY=undone_mcp_... --scope user undone -- npx -y https://www.undone.one/mcp/undone-mcp.tgz
```

In Claude Desktop, Cursor and others, in the file with the MCP servers:

```json
{ "mcpServers": { "undone": { "command": "npx", "args": ["-y", "https://www.undone.one/mcp/undone-mcp.tgz"], "env": { "UNDONE_MCP_KEY": "undone_mcp_..." } } } }
```

If Windows can't start `npx`, use `"command": "cmd", "args": ["/c", "npx", …]`. Add `--check` in a terminal to see whether it works.

| Way | What it needs | Where notes are read and written |
| --- | --- | --- |
| `--dir <folder>` | nothing, works offline | a folder on this computer, such as a clone of the notes repository |
| `UNDONE_MCP_KEY` or `--key` | a plan with keys | the notes repository on GitHub, straight from this computer, with leave for that one repository for up to an hour |
| `https://www.undone.one/api/notes/mcp` | Elite or Elite+ | the same, over HTTP with nothing installed |

`--read-only` never changes notes. With a folder and a key, notes come from the folder and cohorts from Undone.

## Notes
| Tool | What for |
| --- | --- |
| `list_notes`, `search_notes`, `read_note` | finding and reading: pages as tiles, boards as lists with cards |
| `create_note` | a page from Markdown or from tiles (text, table, board, plot, link, area), joined, linked or as a mind map; or a board |
| `edit_note` | changes single tiles: add, change, append, replace words, join, link, remove, tidy, map |
| `edit_board` | lists and cards, with due dates, labels, time, repeats, priority and steps; finishing and archiving work as in the app |
| `organize_notes`, `organize_notebooks` | rename, move, tag, star, copy, archive, trash and bring back |
| `list_tasks`, `edit_tasks` | tasks with day, time, length and repeats |
| `list_study_cards`, `grade_study_cards` | what is due today, and how it went |

- All steps of a call are saved as one commit, or none. If another device saved in between, the change is made again on top of its version. `seen` refuses an edit of something that changed since it was read.
- Nothing is deleted for good: that only a person can do, in the Trash.
- Drawings from before tiles can be read, not changed.
- Prompts: `quiz-me`, `make-study-cards`, `make-mind-map`, `tidy-my-notes`, `plan-my-week`.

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
