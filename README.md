# Aviation Checklist Editor (ACE)

A browser-based editor for aircraft checklist files. Create, edit, validate, and export checklists for **Garmin** (G3X, G5, GI 275, etc.), **ForeFlight**, **Dynon SkyView**, and more — all from a single tool.

Installable as a PWA for offline use in the cockpit.

## Quick Start

```bash
npm install
npm run dev
```

Opens at `http://localhost:5173`.

## Production Build

```bash
npm run build
npm run preview
```

## Features

### File Management

- **Load .ace files** with full binary compatibility (CP1252 encoding, prefix/suffix byte preservation)
- **Create from templates** — start from 5 built-in Sling aircraft POH checklists (Sling 4 TSi, Sling LSA, Sling 2, Sling 4, Sling 4 HW) or a blank checklist
- **Auto-save to localStorage** — your work persists across browser sessions with a visible Saved/Unsaved indicator
- **Filename editing** — set the export filename directly in the toolbar

### Editing

- **Full checklist structure editing** — groups, checklists, and items with all ACE item types:
  - `R` (challenge/response), `C` (checkbox), `W` (warning), `A` (caution), `N` (note), `T` (title), `P` (plain text)
- **Drag-and-drop reordering** within checklists
- **Duplicate** groups and checklists
- **Undo / redo** with full history (Ctrl+Z / Ctrl+Shift+Z)
- **Character count indicators** — live counters on prompt (48 char limit) and response (24 char limit) fields, with yellow warnings at 80% and red when over the limit
- **Inline validation** — fields with errors highlighted in red, warnings in orange
- **Click-to-navigate** — click a validation issue to jump to the offending field
- **Graceful error handling** — malformed files show structured error messages with fix suggestions

### Export Formats

All exports available from a single **Export** dropdown:

| Format | Extension | Target |
|--------|-----------|--------|
| Garmin ACE | `.ace` | G3X, G5, GI 275, GTN, GNX, and other Garmin avionics |
| ForeFlight | `.fmd` | ForeFlight EFB app (iPad/iPhone) |
| Dynon SkyView | `.txt` | Dynon SkyView HDX, SkyView Classic |
| Markdown | `.md` | Documentation, version control, sharing |
| PDF | `.pdf` | Print-ready A5 booklet with cover page, table of contents, and page numbers |
| Word | `.docx` | Editable A5 booklet with dot leaders and keep-together formatting |

### UI & Accessibility

- **Light / Dark / System theme** with smooth transitions
- **Keyboard shortcuts** — Ctrl+S (export .ace), Ctrl+Z/Y (undo/redo), Ctrl+/ (shortcuts help)
- **Keyboard shortcuts help overlay** — press `?` button or Ctrl+/ to view all shortcuts
- **PWA support** — installable on desktop and mobile, works offline with precached templates and fonts

## Aircraft Templates

The editor ships with 5 Sling Aircraft POH checklists ready to use:

| Template | Checklists | Items |
|----------|------------|-------|
| Sling 4 TSi (POH) | 50 | 468 |
| Sling LSA (POH) | 51 | 450 |
| Sling 2 (POH) | 43 | 344 |
| Sling 4 (POH) | 44 | 380 |
| Sling 4 HW (POH) | 50 | 468 |

## .ACE Format Reference

The `.ace` format is Garmin's checklist format used across their avionics line:

```
GARMIN CHECKLIST PN ...    (header, 5 lines)
<0Group Name               (group start)
(0Checklist Name           (checklist start)
r0Prompt Text~Response     (item: type + indent + prompt ~ response)
)                          (checklist end)
>                          (group end)
END
```

**Item types:** `r` (response), `c` (checkbox), `w` (warning), `a` (alert/caution), `n` (note), `t` (title), `p` (plain text)

**Constraints:** Group names max 32 chars, checklist names max 32 chars, prompts max 48 chars, responses max 24 chars. Text encoded as CP1252 with CRLF line endings.

## Tech Stack

React 19 + TypeScript 5.9 + Vite 7. No backend required — everything runs client-side.

Key libraries: jsPDF (PDF export), docx (DOCX export), @dnd-kit (drag-and-drop), mammoth (DOCX import), vite-plugin-pwa (service worker + manifest).

## License

MIT
