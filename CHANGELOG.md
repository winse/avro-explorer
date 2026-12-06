# Changelog

All notable changes to Avro Explorer will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - 2026-12-06

### Added

- **Full Copy / Paste / Cut / Undo / Redo**:
  - Bidirectional Extension Host clipboard RPC (`clipboard.write` / `clipboard.read`) for reliable OS clipboard access inside VS Code Webviews.
  - 50-step Undo/Redo history stack (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Y`, topbar `↶ / ↷` buttons) tracking sorts, filters, search/expression commits, column pins, and staged cell edits.
  - Multi-cell RFC 4180 TSV paste and Cut/Clear-to-`NULL` in Staging Edit Mode, merged automatically during streaming CSV/JSON/JSONL export.
- **Inline Cell Editor**:
  - Double-click or press `F2` on cells to edit inline with schema-aware validation (including Avro multi-branch unions), `Tab`/`Shift+Tab` and `Enter`/`Shift+Enter` navigation, `Ctrl/Cmd+Backspace` for `NULL`, and body right-click context menu.
- **Global Custom Host-RPC Context Menus**:
  - Custom right-click menus (`Undo`, `Redo`, `Cut`, `Copy`, `Paste`, `Select All`) for search, expression filter, inline cell editor, and text selections alongside table cell menus.

### Fixed

- Preserved native Chromium `<input>` / `<textarea>` Undo/Redo stack on paste/cut via `document.execCommand`, and captured `Ctrl/Cmd+Z/Y` inside inputs so VS Code's outer keybinding forwarder does not swallow them.
- Separated input editing Undo/Redo from Explorer-level Undo/Redo (committing to Explorer history on `Enter`/blur).
- Synchronously initialized the Webview RPC client so first-render clipboard commands always use Host RPC.

## [1.0.0] - 2026-12-04

### Added

- Minimalist Studio Workbench UI redesign with English / 中文 i18n, Container Metadata view mode, Expression Filter, Column Profile histograms, and single-row pagination.
- Streaming block-indexed Avro reader with `zstandard` (`fzstd`), `snappy`, and `deflate` support plus configurable logical type formatting (`avro-explorer.timestampFormat`, `avro-explorer.dateFormat`, `avro-explorer.pageSize`).
- Unified development scripts (`setup`, `setup:link`, `compile:prod`, `test:unit`, `pkg`).

## [0.5.1] - 2026-03-06

### Added

- **Preference Configuration** - User-configurable settings for preview panel and view mode
  - `avro-explorer.preference.previewPanelOpen` - Control default preview panel state
  - `avro-explorer.preference.previewPanelHeight` - Set default preview panel height
  - `avro-explorer.preference.viewMode` - Set default view mode (both/schema/records)

### Technical

- Refactored preference storage to use VSCode configuration instead of globalState

## [0.5.0] - 2026-02-28

### Added

- **Global Search** - Search across all columns with Ctrl+F shortcut
- **Column Charts** - Visual distribution charts showing value frequencies per column
- **Tree View Schema** - Hierarchical schema display with expandable nested types
- **Column Operations** - Show/hide specific columns, drag to reorder, resize columns
- **Virtual Scrolling** - Smooth handling of large datasets with viewport-based rendering
- **Keyboard Shortcuts** - Navigate pages with Alt+Arrow keys, close panels with Escape
- **Two Schema Modes** - Switch between fields list and JSON view
- **Common Component Library** - Shared UI components with Parquet Explorer for consistent experience
- **Preview Panel State Persistence** - Remembers preview panel open/closed state across sessions

### Enhanced

- **Column Filtering** - Each column now has its own filter input in the header
- **Preview Panel** - Enhanced cell preview with better formatting

### Technical

- Migrated to shared `data-viewer` library for UI components
- Uses BlueprintJS 6 for consistent UI across data viewer extensions

## [0.3.2] - 2026-02-10

### Added

- **Cell Preview Panel**: Click any cell to preview full content with JSON syntax highlighting

### Fixed

- **Long Type Compatibility**: Fixed JavaScript BigInt compatibility issues with Avro long type values

### Improved

- **Responsive Layout**: Enhanced table display for narrow viewports with compact pagination
- **Compression Support**: Added support for deflate and snappy compressed Avro files

## [0.3.1] - 2026-01-29

### Changed

- **Blueprint 6 Upgrade**: Refactored layout using `Section` and `SectionCard` components
- **Virtualized Table**: Integrated `@blueprintjs/table` (Table2)
- **Inline Column Filtering**: Filter records directly from each table column header
- **Theme Synchronization Hook**: Automatic detection and application of `bp6-dark`

## [0.3.0] - 2024-01-24

### Added

- **Custom Editor Support**: Double-click `.avro` files to open directly in Avro Explorer
- **Split View**: Side-by-side schema and records view with resizable panel
- **Interactive Data Table**: Sortable, filterable columns
- **Theme Awareness**: Automatic light/dark theme adaptation
- **Export Functionality**: Save data as CSV or JSON with system save dialog

## [0.2.0] - 2023-07 (Original)

### Original Features (by Yasunari Ota)

- Basic Avro file preview, schema display, records table view, and copy functionality
