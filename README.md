# Garmin .ACE Checklist Editor

A browser-based editor for Garmin avionics checklist files (`.ace` format). Load, edit, validate, and export checklists for Garmin G3X and similar avionics systems.

## Install & Run

```bash
npm install
npm run dev
```

The app opens at `http://localhost:5173`.

## Build for Production

```bash
npm run build
npm run preview
```

## Features

- **Load & export .ace files** with full binary compatibility (CP1252 encoding, prefix/suffix byte preservation)
- **Import from .docx** — converts Word checklist tables into ACE format
- **Export to .docx** — generates a print-ready A5 booklet (black on white, minimal ink)
- **Drag-and-drop** item reordering within checklists
- **Undo / redo** (Ctrl+Z / Ctrl+Shift+Z)
- **Keyboard shortcuts** (Ctrl+S to export)
- **Inline validation** — fields with errors highlighted in red, warnings in orange
- **Click-to-navigate** — click a validation issue to jump to the offending field
- **Duplicate** groups and checklists
- **Graceful error handling** — malformed files show structured error messages with fix suggestions

## .ACE Format

The `.ace` format is Garmin's proprietary checklist format with this structure:

```
GARMIN CHECKLIST PN ...    (header, 5 lines)
<0Group Name               (group start)
(0Checklist Name           (checklist start)
r0Prompt Text~Response     (item: type + indent + prompt ~ response)
)                          (checklist end)
>                          (group end)
END
```

Item types: `r` (response), `c` (checkbox), `w` (warning), `a` (alert), `n` (note), `t` (title), `p` (plain text).

## Tech Stack

React 19 + TypeScript + Vite. No backend required — everything runs client-side.
