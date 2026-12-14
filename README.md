English | [简体中文](README.zh-CN.md)

# Workdesk

A local-first task workspace for people and AI agents. Give each task its own canvas, organize documents and materials as cards, and let an external AI client read and update the workspace through the Model Context Protocol (MCP).

Workdesk runs as a local Node.js service with a browser interface. It does not include a model or require a Workdesk account.

The interface supports **English and Simplified Chinese**, including buttons, menus, dialogs, help and status messages. It follows your browser language on first visit; open **Settings → Language** to change it. Your choice is remembered in this browser. Switching languages preserves your task and document content.

Choose **System**, **Light** or **Dark** under **Settings → Appearance**. Appearance follows your system by default, updates immediately and is remembered in this browser. Dark mode covers the canvas, cards, minimap, editor, tables, menus and dialogs; images keep their original colors.

Screenshots show English mode with fictional sample content.

![Workdesk task canvas with documents, to-dos and reference materials](docs/screenshots/canvas-overview.jpg)

*Task canvas with documents, to-dos and reference materials.*

![Workdesk in dark mode, with its canvas, minimap and Markdown table preview](docs/screenshots/dark-mode.jpg)

*Dark mode keeps the canvas, cards and editor comfortable to read.*

## Diagrams

Choose **Diagram** in the task toolbar. Start with a sequential flow, a decision branch or a review loop, or build your own from 12 flowchart shapes and three annotation tools. Drag from a round handle to another shape to connect them. The diagram saves to the task card as you edit.

- Double-click the page or press **T** to insert a transparent text box. The library also has folded notes and speech-bubble callouts. Double-click a shape to edit its text in place. Enter starts a new line, ⌘/Ctrl+Enter finishes, and Esc cancels the edit.
- Text boxes wrap and grow taller as you type. Use **Properties** to add a fill or border, change the font size, underline text, or align it horizontally and vertically.
- In **Properties**, choose a theme or set an individual shape’s fill, border and text. Connectors support straight, orthogonal and curved paths, with separate start and end markers.
- Drag a shape past any edge to expand the canvas in that direction, or drop a new shape outside the page. Open **Properties → Canvas size** to enter an exact width and height, up to 32,768 px per side. Resizing is saved with the diagram and can be undone.
- Drag the background to pan. Hold Space and drag, or drag with the middle mouse button, to pan from a shape. Two-finger scrolling pans the view. Use ⌘/Ctrl + scroll to zoom around the pointer. **Fit to window** recenters the page.
- **Focus mode** hides both side panels. Press **Esc** to bring them back. Press **F** to zoom to the selected shapes, or to the whole drawing if nothing is selected. **Shift+F** always fits the whole drawing.
- Shift-drag the background, turn on **Box select**, or Shift-click individual shapes to select them for moving, alignment or distribution. Use ⌘D on Mac or Ctrl+D on Windows to duplicate the selection and its internal connectors.
- To style the task card itself, open its **⋯** menu and choose **Card appearance**. Apply an outline, a colored edge or a tinted background to any card type.

![Workdesk diagram editor showing a release review with a decision and a feedback loop](docs/screenshots/diagram-editor.jpg)

Use **Export PNG** to crop to the drawing or include the full page. Choose an available resolution and an optional transparent background. Large pages offer a reduced PNG scale. SVG retains the full page dimensions. The dialog shows the output size in pixels. **Export SVG** downloads an editable vector image.

The MCP tools `create_card` and `update_card` accept a `diagram` with `shapes`, `connections` and optional `theme` and `page` fields. Use `page: {width, height}` for custom dimensions. Optional `x` and `y` specify the top-left corner. Annotations are shapes with `kind` set to `text`, `note` or `callout`. Shapes and connectors accept individual `style` settings. Use `card_style` for the outer card. Read the current card before replacing its drawing.

## Features

- **A canvas for each task:** track goals, next actions, status and activity; search, archive and restore tasks; switch between canvas and list views.
- **Collapsible task groups:** create and rename groups, move tasks between them, and remember collapsed groups in this browser. Search expands matching results; removing a group keeps its tasks under Ungrouped.
- **Seven card types:** to-do lists, Markdown documents, notes, links, images, files and diagrams. Link cards can also reference local folders; file cards can reference original local files.
- **Direct manipulation:** drag cards, pan and zoom the canvas, and connect cards with labeled relationships. Resize the right-hand inspector by dragging its left edge; its width is remembered in the browser.
- **Markdown editing and preview:** headings, lists, bold text, quotes, fenced code, links and tables, including column alignment and horizontal scrolling. Download documents as `.md` files.
- **Materials alongside your work:** drag in files, paste screenshots, and open or reveal files through Windows Explorer or macOS Finder.
- **Shared work with agents:** 20 MCP tools cover groups, tasks, cards, to-dos, connections and attachments, with pagination, revision checks and atomic card batches.
- **Local persistence:** automatic incremental saves, Markdown copies on disk and JSON backup export. Read-only previews and activity panels receive agent updates while preserving scroll position.
- **Appearance:** light and dark themes, automatic system matching and a remembered browser preference. Switch themes without interrupting your editing.

Connections express relationships; they do not execute scripts or run workflows.

## Quick start

Install **Node.js 22 or later**, including npm, then run:

```sh
git clone https://github.com/msly5/workdesk.git
cd workdesk
npm ci
npm start
```

Open **http://127.0.0.1:4317**. Keep the terminal open and press **Ctrl+C** there to stop the service. Dependency installation requires internet access; the workspace can run offline afterward.

For a background service, use the included launchers instead:

| Platform | Start | Stop |
| --- | --- | --- |
| Windows | Double-click `start.cmd` | Double-click `stop.cmd` |
| macOS | Double-click `start.command` | Double-click `stop.command` |

The launchers check Node.js, install missing dependencies and open the browser. Closing the browser does not stop the background service. This is a browser-based application, not a native macOS `.app`.

On macOS, if a ZIP download loses script permissions, run `chmod +x start.command stop.command` in the project directory. You can also run `bash start.command` from a terminal configured with Node.js. Standard Node.js and common Homebrew paths are supported; custom environments such as nvm may need that terminal route.

The macOS launcher only reuses the service recorded for this project directory. If the port is occupied, stop the other service or choose another port, for example `WORKDESK_PORT=4318 ./start.command`. Use Ctrl+C to stop a service started with `npm start`; the stop launcher only stops the matching service it manages. Startup diagnostics appear in the launcher window, `install.log` and `server-error.log`.

## Using the workspace

Create a task in the left sidebar and add cards from the bottom toolbar. Double-click a card to open its inspector. Drag a card's right-side connection handle onto another card and release to link them. A preview line follows the pointer and highlights the target; release over empty space or press Esc to cancel. Click a line to edit its label or remove it. To-dos can be checked directly on the canvas.

Press **/** to search the current task filter. Use **↑ / ↓** and **Enter** to jump to a matching task or card. Results include text in diagrams, checklists, notes and documents, plus file names, local paths and URLs. **Esc** clears the query while searching. Your groups return to their previous expanded or collapsed state.

The top-left panel button toggles the sidebar. Workdesk remembers your sidebar and minimap choices in this browser. When you first open a task, the minimap starts collapsed if the cards already fit or the workspace is narrow.

Drag empty canvas space to pan, scroll to move, and use **Ctrl+scroll** to zoom; macOS also supports **Cmd+scroll**. The minimap in the upper-right corner shows all cards, connections and the current viewport. Click it to jump to an area, or drag the viewport frame to pan. Focus it and use the arrow keys for keyboard navigation. You can collapse it with the header button. Use the fit-content button to bring cards into view. **Ctrl+S / Cmd+S** saves immediately, and **Ctrl+V / Cmd+V** pastes a screenshot when you are not editing a text field.

![Workdesk minimap in the upper-right corner with cards, connections and the current viewport](docs/screenshots/minimap-overview.jpg)

*Navigate a larger board with the minimap while keeping the current area in focus.*

![Markdown table displayed in Workdesk's right-hand inspector](docs/screenshots/markdown-preview.jpg)

*Markdown table preview in the resizable inspector.*

### File copies and local references

**Import attachment copy** and drag-and-drop copy files into Workdesk's `data` directory. Opening one of these cards edits the Workdesk copy. Later downloads and backups read that same copy, including external edits.

**Add local file** records an absolute path without copying the file. Opening it edits the original. Folder cards likewise record a directory path without copying its contents. Update these paths if files move or you migrate to another computer. On macOS, select a file or folder in Finder and press **Option+Cmd+C** to copy its path.

Both attachment and local-file cards can open a file with its default application or reveal it in Explorer/Finder. Program, script and installer types blocked from direct opening can be inspected through **Open containing folder** instead. Older extensionless attachments are preserved; the first open/reveal operation creates a named copy used by subsequent opens, downloads and backups.

### Limits and saving

| Item | Limit |
| --- | --- |
| Card body | 200,000 characters, measured as JavaScript string length |
| Browser attachment upload | 25 MiB per file |
| MCP attachment upload | 4 MiB per file |
| MCP attachment read | 256 KiB by default; up to 4 MiB per request |
| MCP task/card list | 50 entries by default; up to 100 per page |
| Atomic card batch | 100 operations and 2 MiB of arguments |

The editor shows remaining body capacity. An oversized paste is rejected as a whole with an explanation, rather than silently truncated. An oversized input-method draft remains in the page and can be downloaded in full; shorten it to resume saving. Some emoji count as two characters toward the limit.

The browser checks for revisions about every two seconds while idle and fetches the workspace only when it changes. Read-only Markdown previews and activity panels update automatically. Editing, text selection, input-method composition, dialogs and dragging pause refreshes to protect your interaction.

Changes to independent fields can merge. Concurrent changes to the same field produce a conflict instead of silently overwriting either version. The save indicator offers a page backup before loading the latest state. Unsaved changes also trigger a browser warning when closing the page. Markdown copies are rewritten only when their content changes, not when you pan the canvas or rename a task.

## Connect an AI client

Start Workdesk first. The **Connect AI** button provides the local endpoint, example configuration and a configuration download. These examples do not automatically configure your AI client.

![Workdesk MCP connection dialog with a local endpoint and client configuration](docs/screenshots/mcp-connection.jpg)

*Local MCP endpoint and client configuration. The screenshot uses a separate demo instance on port 4318; the default is 4317, as shown below.*

### Streamable HTTP

Use **`http://127.0.0.1:4317/mcp`** with a client that supports Streamable HTTP:

```json
{
  "mcpServers": {
    "workdesk": {
      "url": "http://127.0.0.1:4317/mcp"
    }
  }
}
```

See [mcp-config.json](mcp-config.json). Client formats vary: some require `"type": "http"` or a transport selection in their settings.

### stdio bridge

For a client that launches MCP servers as commands:

```json
{
  "mcpServers": {
    "workdesk": {
      "command": "node",
      "args": ["/absolute/path/to/workdesk/mcp-stdio.mjs"]
    }
  }
}
```

On Windows, use an absolute path such as `C:/path/to/workdesk/mcp-stdio.mjs`. See [mcp-stdio-config.json](mcp-stdio-config.json). If the client cannot find `node`, set `command` to the executable's absolute path.

Both transports require the workspace service to be running. The stdio entry point bridges to that same HTTP service; it does not start a second data store. After changing ports, update the HTTP URL or set `WORKDESK_MCP_URL` in the stdio client's environment, for example `http://127.0.0.1:4318/mcp`. Update the script path if the project moves.

Try asking your agent: “Create a task for this week's work, add a meeting-notes document and a to-do list with three actions.” Or: “Read the notes in this task, add today's progress and check off the completed actions.”

### Task groups and settings

Use the folder-plus button beside **My tasks** to create a group. Click its chevron to collapse or expand it; the group menu lets you rename it or add a task directly. Move an existing task using **Task menu → Move to group** or the group selector in **Edit task**. Groups are saved with workspace data, including empty groups. Collapse preferences are local to each browser.

Open **Settings** at the bottom of the sidebar for language and appearance. The settings page can also be opened at `http://127.0.0.1:4317/#/settings`.

### MCP coverage

| Tools | Purpose |
| --- | --- |
| `list_groups`, `create_group`, `update_group`, `delete_group` | List, create, rename or remove groups; removing a group keeps all member tasks |
| `list_tasks`, `get_task` | Search tasks and read a complete task canvas |
| `create_task`, `update_task` | Create tasks; update titles, goals, next actions and status; archive or restore |
| `list_cards`, `get_card` | Search and paginate card summaries; read complete card content |
| `create_card`, `update_card`, `delete_card` | Manage card content, properties and positions; remove cards and their connections |
| `batch_cards` | Atomically create, update, delete or duplicate cards within one task |
| `set_todo_item`, `remove_todo_item` | Add, edit, check or remove individual to-do items |
| `connect_cards`, `delete_connection` | Create or relabel connections, or remove them |
| `attach_file` | Upload base64-encoded bytes and add an attachment/image card |
| `read_attachment` | Read an uploaded attachment in bounded chunks |

There are **20 tools, one fixed resource and two resource templates**:

| Resource or template | Content |
| --- | --- |
| `workdesk://tasks` | First 50 unarchived tasks |
| `workdesk://tasks/{taskId}` | Complete task, cards and connections |
| `workdesk://tasks/pages/{offset}/{limit}` | Paginated unarchived tasks |

`list_tasks` and `list_cards` return `total`, `has_more` and `next_offset`. Task-list resources provide `next_uri` when another page exists. Use the list tools for search and status/type filters.

`create_task` and `update_task` accept `group_id`; pass `null` to move a task to Ungrouped. `list_tasks` accepts the same filter (omit it for all groups). `list_groups` includes empty groups and task counts including archived tasks.

Tools return the current `revision`. Pass it as `expected_revision` when writing to reject stale changes, then reread if it no longer matches. Writes share one persistence queue. `update_card.content` replaces the whole body, so read the latest card before editing; omitted fields are preserved. Tasks are archived rather than permanently deleted. Removing a card returns its removed card and connection data, while retaining attachment files.

`batch_cards` runs operations in order and saves nothing if any operation fails. A successful batch advances the revision once. Give a `create` or `duplicate` operation a `ref` and use `card_ref` to address it later in the same batch; use `card_id` for an existing card. Duplicating keeps attachment references within the same task and generates fresh to-do IDs; it does not copy connections.

```json
{
  "task_id": "your-task-id",
  "expected_revision": 12,
  "operations": [
    {
      "operation": "create",
      "type": "markdown",
      "title": "Meeting notes",
      "content": "# Meeting notes",
      "ref": "minutes"
    },
    { "operation": "update", "card_ref": "minutes", "x": 50, "y": 60 },
    {
      "operation": "create",
      "type": "todo",
      "title": "Follow-up actions",
      "items": [{ "text": "Summarize decisions", "done": false }]
    }
  ]
}
```

`read_attachment` requires `task_id` and `asset_id`. It returns `base64`, `offset`, `next_offset`, `total_bytes` and `has_more`; use the returned `next_offset` for the next chunk. UTF-8 text also receives a `text` field when the chunk contains valid text, with sequential reads accounting for character boundaries. A complete supported PNG, JPEG, GIF, WebP or AVIF image also returns MCP image content. PDF and Office files are returned as bytes, without text extraction.

Local references use `file_path` on a `file` card or `folder_path` on a `link` card. `file_path` is mutually exclusive with `asset_id`; `folder_path` is mutually exclusive with `url`. MCP only stores these path references: it does not read, open or validate the original files or directories. `read_attachment` reads uploaded Workdesk attachments, not arbitrary paths or `file_path` references. File opening happens when a person clicks the corresponding browser action.

## Data, privacy and backups

Workdesk listens on `127.0.0.1`, serves its interface locally and stores workspace data in the project's **`data`** directory. It does not require an account or API key and does not include model calls. Its interface does not load hosted fonts, images or scripts.

**Connecting an external AI client changes the data boundary.** That client can read and modify workspace content through MCP. Content an agent reads is provided to the client and may be sent to its AI service provider, depending on the client's configuration. Only connect clients you trust with that content. MCP does not expose arbitrary local-file reads or system-command execution.

| Path under `data/` | Contents |
| --- | --- |
| `state.json` | Tasks, cards, connections and canvas positions |
| `state.backup.json` | State from the previous save, not a full version history |
| `files/` and `files.json` | Attachment bytes and their index |
| `tasks/<task-id>/docs/` | Markdown copies maintained by Workdesk |

New attachment names preserve extensions as `<attachment-id>--<filename>`; older extensionless files remain supported. Edit Markdown through the browser or MCP: the `.md` files are exported copies, and edits made directly to them are not imported into the canvas. Removing a card or archiving a task does not delete stored attachments.

To back up or migrate, **stop the service and copy the entire `data` directory**. The workspace menu also exports a JSON backup containing workspace state and copied attachments. **There is currently no JSON import interface**, so keep the original data directory. Local-file references contain paths only: neither a data-directory copy nor a JSON export includes those original files or folder contents.

## Development and platform support

```sh
npm test
```

Tests cover persistence, task isolation, incremental saves and conflicts, rollback, conditional Markdown writes, attachment round trips and UTF-8 chunks, atomic batches, pagination, local-access protections, and HTTP/stdio MCP clients. macOS launcher tests use temporary directories to check start, reuse, stop and process identity. File-opening tests stub the OS boundary rather than launching desktop applications.

Windows and macOS have launcher and Explorer/Finder integrations. Tests that require a particular OS are skipped elsewhere; a passing macOS suite does not establish Windows runtime compatibility. Linux does not have the provided desktop file/folder-opening integration or launchers, and is not claimed as a fully validated platform. Windows PowerShell scripts target the built-in PowerShell 5.1; preserve their UTF-8 BOM when editing them.

## License

Workdesk is available under the [MIT License](LICENSE). Dependencies and other third-party components retain their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
