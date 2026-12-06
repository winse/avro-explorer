# Avro Explorer

<div align="center">

![Avro Explorer Logo](images/logo.png)

**A professional Visual Studio Code extension for inspecting, querying, staging edits, and exporting Apache Avro files**

[![Visual Studio Marketplace Version](https://img.shields.io/visual-studio-marketplace/v/winse.avro-explorer?style=flat-square&label=VS%20Marketplace)](https://marketplace.visualstudio.com/items?itemName=winse.avro-explorer)
[![Open VSX Version](https://img.shields.io/open-vsx/v/winse/avro-explorer?style=flat-square&label=Open%20VSX)](https://open-vsx.org/extension/winse/avro-explorer)
[![License](https://img.shields.io/github/license/winse/avro-explorer?style=flat-square&color=blue)](LICENSE)

</div>

## UI Preview

![Avro Explorer Interface](images/ui.png)

## Features

- **Streaming Avro Engine**: Powered by `avsc` with `null`, `deflate`, `snappy`, and `zstandard` (`fzstd`) codec support, block-indexed streaming pagination, logical type formatting (timestamps, dates, decimals, UUIDs), BigInt-safe `long` handling, and multi-branch Union display.
- **Studio Workbench UI**: Split / Schema / Records / Container Metadata view modes, resizable panes, single-row pagination, semantic cell badges, automatic Blueprint 6 light/dark VS Code theme sync, and English / 中文 UI switching.
- **Query, Filter & Profile**: Global search, safe expression filter, column sorting/pinning, column distribution histograms, and expandable Cell Preview panel with JSON syntax highlighting and timestamp inspection.
- **Staging Edit Mode & Inline Cell Editor**:
  - Toggle Staging Edit Mode or double-click / press `F2` on any cell to edit inline with schema-aware validation (`NULL`, `""`, numbers, booleans, decimals, nested JSON, Avro multi-branch unions, binary read-only guard).
  - Multi-cell RFC 4180 TSV paste, Cut/Clear to `NULL`, amber modified-cell markers, and streaming CSV / JSON / JSONL export merging staged edits without modifying the original `.avro` file.
- **Full Copy / Paste / Cut / Undo / Redo**:
  - Bidirectional Extension Host clipboard RPC (`Ctrl/Cmd+C/V/X`) and global custom right-click context menus across table cells, toolbar inputs, inline cell editors, and text selections.
  - Clean two-stage Undo/Redo: native text Undo/Redo while typing inside any input, and 50-step Explorer Undo/Redo (`Ctrl/Cmd+Z/Y` or topbar `↶ / ↷`) for committed filters, sorts, pins, and cell edits.

## Getting Started

1. **Double-click** any `.avro` file in Explorer
2. Or **right-click** → **Open With…** → `Avro Explorer`
3. Or run Command Palette: `Open in Avro Explorer` (`avro-explorer.open`)

## Settings

| Key | Default | Description |
| --- | --- | --- |
| `avro-explorer.timestampFormat` | `YYYY-MM-DD HH:mm:ss.SSS` | Display format for Avro timestamp logical types |
| `avro-explorer.dateFormat` | `YYYY-MM-DD` | Display format for Avro date logical types |
| `avro-explorer.pageSize` | `100` | Rows loaded per page in streaming mode (10–5000) |
| `avro-explorer.preference.viewMode` | `both` | Default view mode (`both`, `schema`, `records`) |
| `avro-explorer.preference.previewPanelOpen` | `false` | Whether the cell preview panel opens by default |
| `avro-explorer.preference.previewPanelHeight` | `25` | Default preview panel height in `vh` |

## Requirements

- **Visual Studio Code**: `1.78.0` or higher
- **Operating System**: Windows, macOS, Linux
- **Avro Codecs**: Uncompressed (`null`), `deflate`, `snappy`, `zstandard`

## Development

### Prerequisites

- Node.js 18+
- VS Code 1.78+
- npm

### Setup

```bash
git clone https://github.com/winse/data-viewer.git
git clone https://github.com/winse/avro-explorer.git

cd data-viewer && npm install && npm run build
cd ../avro-explorer && npm run setup
```

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run build:common` | Clean and build sibling `../data-viewer` library |
| `npm run setup` | Install dependencies and link local `../data-viewer` |
| `npm run setup:link` | Link local `../data-viewer` without reinstalling dependencies |
| `npm run compile` | Type-check and bundle extension + webview (dev) |
| `npm run compile:prod` | Type-check and minified production bundle |
| `npm run watch` | Watch TypeScript and esbuild |
| `npm run test:unit` | Run Vitest unit tests |
| `npm run pkg` | Clean, production build, and package `.vsix` (`avro-explorer-1.1.0.vsix`) |

### Project Structure

```text
data-viewer/               # Shared Studio Workbench UI, editing engine & RPC library
avro-explorer/
├── src/                   # Extension host (Node / TypeScript)
│   ├── commands/          # VS Code commands
│   ├── core/              # Streaming Avro container reader & codecs (avsc + fzstd)
│   ├── webview/           # Editor provider, WebviewManager & RPC message handler
│   └── extension.ts       # Extension entry point
├── webview/src/           # React 18 + Blueprint 6 Webview entry (App.tsx, ContainerMetadataPanel.tsx)
├── tests/                 # Vitest unit tests
├── esbuild.config.js      # Dual-bundle esbuild configuration
└── package.json           # Extension manifest (v1.1.0)
```

## License

This project is licensed under the Apache License 2.0 — see the [LICENSE](LICENSE) file for details.

## Acknowledgments

- [Apache Avro](https://avro.apache.org/)
- [Blueprint 6](https://blueprintjs.com/)
- [Prism.js](https://prismjs.com/)
- [Original avro-viewer](https://github.com/yasunari89/avro-viewer) by Yasunari Ota
