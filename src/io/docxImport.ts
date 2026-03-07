import mammoth from "mammoth";
import { uid } from "../ace/parse";
import type { AceFile, AceChecklist, AceItem, AceItemType } from "../ace/types";

/** Detect ACE item type from prompt text based on common prefixes. */
function detectItemType(prompt: string): { type: AceItemType; cleanPrompt: string } {
  const upper = prompt.toUpperCase();
  if (upper.startsWith("WARNING:")) {
    return { type: "w", cleanPrompt: prompt.slice(8).trim() };
  }
  if (upper.startsWith("CAUTION:")) {
    return { type: "a", cleanPrompt: prompt.slice(8).trim() };
  }
  if (upper.startsWith("NOTE:")) {
    return { type: "n", cleanPrompt: prompt.slice(5).trim() };
  }
  return { type: "r", cleanPrompt: prompt };
}

/**
 * Import a .docx file and convert it to an AceFile.
 *
 * Strategy (based on the ZU-PBW sample):
 * - Each <table> becomes a checklist
 * - First row (single merged cell) = checklist name
 * - Data rows: 2-col → [prompt, response], 3-col → [mnemonic, prompt, response]
 * - Empty prompt+response rows are skipped
 * - Auto-detects WARNING:/CAUTION:/NOTE: prefixes and maps to correct item types
 * - All checklists are placed in a single "Imported" group
 */
export async function importDocx(arrayBuffer: ArrayBuffer): Promise<AceFile> {
  const result = await mammoth.convertToHtml({ arrayBuffer });
  const html = result.value;

  // Parse HTML into DOM
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");

  const tables = doc.querySelectorAll("table");
  const checklists: AceChecklist[] = [];

  tables.forEach((table) => {
    const rows = table.querySelectorAll("tr");
    if (rows.length === 0) return;

    // First row is usually the title (single merged cell)
    const firstRowCells = rows[0].querySelectorAll("td, th");
    let checklistName = "Unnamed Checklist";
    let dataStartIdx = 0;

    if (firstRowCells.length === 1) {
      // Single cell = title row
      checklistName = (firstRowCells[0].textContent ?? "").trim();
      dataStartIdx = 1;
    } else if (firstRowCells.length >= 2) {
      // No dedicated title row; use all rows as data
      // Try to infer a title from the table context
      const prevSibling = table.previousElementSibling;
      if (prevSibling && ["H1", "H2", "H3", "H4", "P"].includes(prevSibling.tagName)) {
        checklistName = (prevSibling.textContent ?? "").trim();
      }
      dataStartIdx = 0;
    }

    const items: AceItem[] = [];

    for (let i = dataStartIdx; i < rows.length; i++) {
      const cells = rows[i].querySelectorAll("td, th");
      let prompt = "";
      let response = "";

      if (cells.length === 2) {
        // [prompt, response]
        prompt = (cells[0].textContent ?? "").trim();
        response = (cells[1].textContent ?? "").trim();
      } else if (cells.length >= 3) {
        // [mnemonic, prompt, response] — skip mnemonic column
        prompt = (cells[1].textContent ?? "").trim();
        response = (cells[2].textContent ?? "").trim();
      } else if (cells.length === 1) {
        // Single cell — could be a section header or note
        const text = (cells[0].textContent ?? "").trim();
        if (text) {
          const { type, cleanPrompt } = detectItemType(text);
          items.push({
            id: uid(),
            type: type === "r" ? "t" : type,
            indent: 0,
            prompt: cleanPrompt.slice(0, 48),
          });
        }
        continue;
      }

      // Skip empty rows
      if (!prompt && !response) continue;

      // Auto-detect item type from prompt prefix
      const { type, cleanPrompt } = detectItemType(prompt);
      const hasResponse = type === "r" || type === "c";

      // Truncate to ACE limits
      items.push({
        id: uid(),
        type,
        indent: 0,
        prompt: cleanPrompt.slice(0, 48),
        ...(hasResponse ? { response: response.slice(0, 24) } : {}),
      });
    }

    if (items.length > 0 || checklistName) {
      checklists.push({
        id: uid(),
        indent: 0,
        name: checklistName.slice(0, 32),
        items,
      });
    }
  });

  // If no tables found, try to parse from headings and paragraphs
  if (checklists.length === 0) {
    const fallbackChecklist: AceChecklist = {
      id: uid(),
      indent: 0,
      name: "Imported Checklist",
      items: [],
    };

    doc.body.querySelectorAll("p, li").forEach((el) => {
      const text = (el.textContent ?? "").trim();
      if (text) {
        const { type, cleanPrompt } = detectItemType(text);
        fallbackChecklist.items.push({
          id: uid(),
          type,
          indent: 0,
          prompt: cleanPrompt.slice(0, 48),
          ...(type === "r" ? { response: "" } : {}),
        });
      }
    });

    if (fallbackChecklist.items.length > 0) {
      checklists.push(fallbackChecklist);
    }
  }

  return {
    prefixBytes: new Uint8Array(0),
    suffixBytes: new Uint8Array(0),
    header: {
      titleLine: "GARMIN CHECKLIST PN 000-00000-00 V01.00",
      makeAndModel: "Imported from DOCX",
      aircraftInfo: "",
      manufacturerId: "",
      copyright: "",
    },
    groups: [
      {
        id: uid(),
        indent: 0,
        name: "Imported",
        checklists,
      },
    ],
  };
}
