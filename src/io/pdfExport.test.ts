import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseAceBytes } from "../ace/parse";
import { exportPdf } from "./pdfExport";
import type { AceFile, AceItem } from "../ace/types";
import { uid } from "../ace/parse";

const SAMPLE_PATH = resolve(__dirname, "../../samples/2026.02.22 SLNG4TSi CHK ZUWBG.ace");

function makeAceFile(groups: AceFile["groups"]): AceFile {
  return {
    prefixBytes: new Uint8Array(0),
    suffixBytes: new Uint8Array(0),
    header: {
      titleLine: "GARMIN CHECKLIST PN 000-00000-00 V01.00",
      makeAndModel: "Test Aircraft",
      aircraftInfo: "ZU-TEST",
      manufacturerId: "Test Mfg",
      copyright: "",
    },
    groups,
  };
}

function makeItem(overrides: Partial<AceItem> & Pick<AceItem, "type" | "prompt">): AceItem {
  return { id: uid(), indent: 0, ...overrides };
}

describe("exportPdf", () => {
  it("should produce a valid PDF blob from sample file", async () => {
    const bytes = new Uint8Array(readFileSync(SAMPLE_PATH));
    const aceFile = parseAceBytes(bytes);
    const blob = await exportPdf(aceFile);

    expect(blob).toBeInstanceOf(Blob);
    expect(blob.size).toBeGreaterThan(0);
    expect(blob.type).toBe("application/pdf");
  });

  it("should produce a PDF with multiple pages for sample file", async () => {
    const bytes = new Uint8Array(readFileSync(SAMPLE_PATH));
    const aceFile = parseAceBytes(bytes);
    const blob = await exportPdf(aceFile);

    // Read the raw PDF and check for page count
    const text = await blob.text();
    // PDF files contain /Type /Page for each page
    const pageMatches = text.match(/\/Type\s*\/Page[^s]/g);
    expect(pageMatches).not.toBeNull();
    expect(pageMatches!.length).toBeGreaterThan(2); // cover + TOC + at least one content page
  });

  it("should handle a minimal file with one group and one checklist", async () => {
    const file = makeAceFile([
      {
        id: uid(),
        indent: 0,
        name: "Normal",
        checklists: [
          {
            id: uid(),
            indent: 0,
            name: "Before Start",
            items: [
              makeItem({ type: "r", prompt: "Battery", response: "ON" }),
            ],
          },
        ],
      },
    ]);

    const blob = await exportPdf(file);
    expect(blob.size).toBeGreaterThan(0);
  });

  it("should handle all item types without errors", async () => {
    const file = makeAceFile([
      {
        id: uid(),
        indent: 0,
        name: "All Types",
        checklists: [
          {
            id: uid(),
            indent: 0,
            name: "Mixed",
            items: [
              makeItem({ type: "t", prompt: "Section Title" }),
              makeItem({ type: "r", prompt: "Standard", response: "CHECK" }),
              makeItem({ type: "c", prompt: "Checkbox", response: "DONE" }),
              makeItem({ type: "w", prompt: "Warning text" }),
              makeItem({ type: "a", prompt: "Alert text" }),
              makeItem({ type: "n", prompt: "Note text" }),
              makeItem({ type: "p", prompt: "Plain text" }),
              makeItem({ type: "p", prompt: "Centered", centered: true }),
            ],
          },
        ],
      },
    ]);

    const blob = await exportPdf(file);
    expect(blob.size).toBeGreaterThan(0);
  });

  it("should handle empty checklists", async () => {
    const file = makeAceFile([
      {
        id: uid(),
        indent: 0,
        name: "Empty",
        checklists: [
          { id: uid(), indent: 0, name: "No Items", items: [] },
        ],
      },
    ]);

    const blob = await exportPdf(file);
    expect(blob.size).toBeGreaterThan(0);
  });

  it("should handle indented items", async () => {
    const file = makeAceFile([
      {
        id: uid(),
        indent: 0,
        name: "Group",
        checklists: [
          {
            id: uid(),
            indent: 0,
            name: "CL",
            items: [
              makeItem({ type: "r", prompt: "Level 0", response: "OK", indent: 0 }),
              makeItem({ type: "r", prompt: "Level 1", response: "OK", indent: 1 }),
              makeItem({ type: "r", prompt: "Level 2", response: "OK", indent: 2 }),
            ],
          },
        ],
      },
    ]);

    const blob = await exportPdf(file);
    expect(blob.size).toBeGreaterThan(0);
  });

  it("should handle multiple groups", async () => {
    const file = makeAceFile([
      {
        id: uid(),
        indent: 0,
        name: "Normal Procedures",
        checklists: [
          {
            id: uid(),
            indent: 0,
            name: "Before Start",
            items: [makeItem({ type: "r", prompt: "Battery", response: "ON" })],
          },
        ],
      },
      {
        id: uid(),
        indent: 0,
        name: "Emergency Procedures",
        checklists: [
          {
            id: uid(),
            indent: 0,
            name: "Engine Failure",
            items: [makeItem({ type: "r", prompt: "Airspeed", response: "BEST GLIDE" })],
          },
        ],
      },
    ]);

    const blob = await exportPdf(file);
    expect(blob.size).toBeGreaterThan(0);
  });
});
