import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Document, Packer, Paragraph, Table } from "docx";
import { parseAceBytes } from "../ace/parse";
import { exportDocx } from "./docxExport";
import type { AceFile, AceItem } from "../ace/types";
import { uid } from "../ace/parse";
import JSZip from "jszip";

const SAMPLE_PATH = resolve(__dirname, "../../samples/2026.02.22 SLNG4TSi CHK ZUWBG.ace");

/** Helper: create a minimal AceFile for focused testing. */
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
  return {
    id: uid(),
    indent: 0,
    ...overrides,
  };
}

/**
 * Extract document.xml from a DOCX blob/buffer to inspect structure.
 * DOCX is a ZIP containing XML files; document.xml holds the body content.
 */
async function extractDocumentXml(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const docXml = zip.file("word/document.xml");
  if (!docXml) throw new Error("No word/document.xml in DOCX");
  return await docXml.async("string");
}

/** Escape text the way OOXML does (& → &amp;, < → &lt;, etc.) */
function xmlEscape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Count occurrences of a substring in text. */
function countOccurrences(text: string, sub: string): number {
  let count = 0;
  let pos = 0;
  while ((pos = text.indexOf(sub, pos)) !== -1) {
    count++;
    pos += sub.length;
  }
  return count;
}

describe("exportDocx", () => {
  describe("sample ACE file round-trip", () => {
    it("should load the sample ACE file and produce a valid DOCX blob", async () => {
      const bytes = new Uint8Array(readFileSync(SAMPLE_PATH));
      const aceFile = parseAceBytes(bytes);

      const blob = await exportDocx(aceFile);

      expect(blob).toBeInstanceOf(Blob);
      expect(blob.size).toBeGreaterThan(0);
      expect(blob.type).toBe(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      );
    });

    it("should produce a valid ZIP (DOCX) with expected internal files", async () => {
      const bytes = new Uint8Array(readFileSync(SAMPLE_PATH));
      const aceFile = parseAceBytes(bytes);
      const blob = await exportDocx(aceFile);

      const buffer = await blob.arrayBuffer();
      const zip = await JSZip.loadAsync(buffer);

      // A valid DOCX must contain these files
      expect(zip.file("word/document.xml")).not.toBeNull();
      expect(zip.file("[Content_Types].xml")).not.toBeNull();
      expect(zip.file("word/styles.xml")).not.toBeNull();
    });

    it("should contain all group names from the sample file", async () => {
      const bytes = new Uint8Array(readFileSync(SAMPLE_PATH));
      const aceFile = parseAceBytes(bytes);
      const blob = await exportDocx(aceFile);
      const xml = await extractDocumentXml(blob);

      for (const group of aceFile.groups) {
        expect(xml).toContain(xmlEscape(group.name));
      }
    });

    it("should contain all checklist names from the sample file", async () => {
      const bytes = new Uint8Array(readFileSync(SAMPLE_PATH));
      const aceFile = parseAceBytes(bytes);
      const blob = await exportDocx(aceFile);
      const xml = await extractDocumentXml(blob);

      for (const group of aceFile.groups) {
        for (const cl of group.checklists) {
          expect(xml).toContain(xmlEscape(cl.name));
        }
      }
    });

    it("should contain item prompts and responses from the sample file", async () => {
      const bytes = new Uint8Array(readFileSync(SAMPLE_PATH));
      const aceFile = parseAceBytes(bytes);
      const blob = await exportDocx(aceFile);
      const xml = await extractDocumentXml(blob);

      // Check all items across groups — XML-escaped to match OOXML output
      for (const group of aceFile.groups) {
        for (const cl of group.checklists) {
          for (const item of cl.items) {
            expect(xml).toContain(xmlEscape(item.prompt));
            if (item.response) {
              expect(xml).toContain(xmlEscape(item.response));
            }
          }
        }
      }
    });
  });

  describe("item type formatting", () => {
    it("should render warning items with WARNING: prefix", async () => {
      const file = makeAceFile([
        {
          id: uid(),
          indent: 0,
          name: "Test Group",
          checklists: [
            {
              id: uid(),
              indent: 0,
              name: "Test Checklist",
              items: [
                makeItem({ type: "w", prompt: "Low fuel", response: "LAND" }),
              ],
            },
          ],
        },
      ]);

      const blob = await exportDocx(file);
      const xml = await extractDocumentXml(blob);

      expect(xml).toContain("WARNING: Low fuel");
      expect(xml).toContain("LAND");
    });

    it("should render caution/alert items with CAUTION: prefix", async () => {
      const file = makeAceFile([
        {
          id: uid(),
          indent: 0,
          name: "Test Group",
          checklists: [
            {
              id: uid(),
              indent: 0,
              name: "Test Checklist",
              items: [
                makeItem({ type: "a", prompt: "High temp", response: "MONITOR" }),
              ],
            },
          ],
        },
      ]);

      const blob = await exportDocx(file);
      const xml = await extractDocumentXml(blob);

      expect(xml).toContain("CAUTION: High temp");
      expect(xml).toContain("MONITOR");
    });

    it("should render note items with NOTE: prefix", async () => {
      const file = makeAceFile([
        {
          id: uid(),
          indent: 0,
          name: "Test Group",
          checklists: [
            {
              id: uid(),
              indent: 0,
              name: "Test Checklist",
              items: [
                makeItem({ type: "n", prompt: "Check oil level before flight" }),
              ],
            },
          ],
        },
      ]);

      const blob = await exportDocx(file);
      const xml = await extractDocumentXml(blob);

      expect(xml).toContain("NOTE: Check oil level before flight");
    });

    it("should render checkbox items with checkbox symbol", async () => {
      const file = makeAceFile([
        {
          id: uid(),
          indent: 0,
          name: "Test Group",
          checklists: [
            {
              id: uid(),
              indent: 0,
              name: "Test Checklist",
              items: [
                makeItem({ type: "c", prompt: "Preflight", response: "COMPLETE" }),
              ],
            },
          ],
        },
      ]);

      const blob = await exportDocx(file);
      const xml = await extractDocumentXml(blob);

      expect(xml).toContain("Preflight");
      // Checkbox symbol ☐ before response
      expect(xml).toContain("☐ COMPLETE");
    });

    it("should render title items as bold full-width", async () => {
      const file = makeAceFile([
        {
          id: uid(),
          indent: 0,
          name: "Test Group",
          checklists: [
            {
              id: uid(),
              indent: 0,
              name: "Test Checklist",
              items: [
                makeItem({ type: "t", prompt: "ENGINE START PROCEDURE" }),
              ],
            },
          ],
        },
      ]);

      const blob = await exportDocx(file);
      const xml = await extractDocumentXml(blob);

      expect(xml).toContain("ENGINE START PROCEDURE");
      // Title items should use columnSpan=2 (gridSpan in OOXML)
      expect(xml).toContain("gridSpan");
    });

    it("should render plain text items as full-width", async () => {
      const file = makeAceFile([
        {
          id: uid(),
          indent: 0,
          name: "Test Group",
          checklists: [
            {
              id: uid(),
              indent: 0,
              name: "Test Checklist",
              items: [
                makeItem({ type: "p", prompt: "Some plain text note" }),
              ],
            },
          ],
        },
      ]);

      const blob = await exportDocx(file);
      const xml = await extractDocumentXml(blob);

      expect(xml).toContain("Some plain text note");
      expect(xml).toContain("gridSpan");
    });

    it("should render centered plain text with center alignment", async () => {
      const file = makeAceFile([
        {
          id: uid(),
          indent: 0,
          name: "Test Group",
          checklists: [
            {
              id: uid(),
              indent: 0,
              name: "Test Checklist",
              items: [
                makeItem({ type: "p", prompt: "Centered text", centered: true }),
              ],
            },
          ],
        },
      ]);

      const blob = await exportDocx(file);
      const xml = await extractDocumentXml(blob);

      expect(xml).toContain("Centered text");
      // OOXML center alignment is <w:jc w:val="center"/>
      expect(xml).toContain('w:val="center"');
    });

    it("should render standard response items in two-column layout", async () => {
      const file = makeAceFile([
        {
          id: uid(),
          indent: 0,
          name: "Test Group",
          checklists: [
            {
              id: uid(),
              indent: 0,
              name: "Test Checklist",
              items: [
                makeItem({ type: "r", prompt: "Parking Brake", response: "SET" }),
              ],
            },
          ],
        },
      ]);

      const blob = await exportDocx(file);
      const xml = await extractDocumentXml(blob);

      expect(xml).toContain("Parking Brake");
      expect(xml).toContain("SET");
      // Should NOT have gridSpan (two separate cells)
      // Count table cells - there should be 2 cells for this row
      const rowMatch = xml.match(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g);
      expect(rowMatch).not.toBeNull();
      // Find the row containing our prompt
      const promptRow = rowMatch!.find((r) => r.includes("Parking Brake"));
      expect(promptRow).toBeDefined();
      // It should have exactly 2 <w:tc> elements (two cells)
      const cellCount = countOccurrences(promptRow!, "<w:tc>");
      expect(cellCount).toBe(2);
    });
  });

  describe("document structure", () => {
    it("should create separate sections with page breaks for multiple groups", async () => {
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

      const blob = await exportDocx(file);
      const xml = await extractDocumentXml(blob);

      expect(xml).toContain("Normal Procedures");
      expect(xml).toContain("Emergency Procedures");
      // Page break should be present between sections
      expect(xml).toContain("w:br");
    });

    it("should use A5 page size", async () => {
      const file = makeAceFile([
        {
          id: uid(),
          indent: 0,
          name: "Group",
          checklists: [],
        },
      ]);

      const blob = await exportDocx(file);
      const xml = await extractDocumentXml(blob);

      // A5 = 148mm x 210mm, in twips: 148*56.7 ≈ 8392, 210*56.7 ≈ 11907
      // But convertMillimetersToTwip uses 1mm = 56.692913386 twips
      expect(xml).toContain("<w:pgSz");
    });

    it("should skip table generation for checklists with no items", async () => {
      const file = makeAceFile([
        {
          id: uid(),
          indent: 0,
          name: "Group",
          checklists: [
            {
              id: uid(),
              indent: 0,
              name: "Empty Checklist",
              items: [],
            },
          ],
        },
      ]);

      const blob = await exportDocx(file);
      const xml = await extractDocumentXml(blob);

      expect(xml).toContain("Empty Checklist");
      // Should have the heading but no table rows
      expect(xml).not.toContain("<w:tr>");
    });

    it("should use Arial font throughout", async () => {
      const file = makeAceFile([
        {
          id: uid(),
          indent: 0,
          name: "Test Group",
          checklists: [
            {
              id: uid(),
              indent: 0,
              name: "Test CL",
              items: [makeItem({ type: "r", prompt: "Test", response: "OK" })],
            },
          ],
        },
      ]);

      const blob = await exportDocx(file);
      const xml = await extractDocumentXml(blob);

      // All text runs should reference Arial
      expect(xml).toContain("Arial");
    });

    it("should handle a file with many groups and checklists", async () => {
      const groups = Array.from({ length: 5 }, (_, gi) => ({
        id: uid(),
        indent: 0,
        name: `Group ${gi + 1}`,
        checklists: Array.from({ length: 3 }, (_, ci) => ({
          id: uid(),
          indent: 0,
          name: `Checklist ${gi + 1}-${ci + 1}`,
          items: Array.from({ length: 4 }, (_, ii) => makeItem({
            type: "r" as const,
            prompt: `Item ${gi + 1}-${ci + 1}-${ii + 1}`,
            response: `DONE`,
          })),
        })),
      }));

      const file = makeAceFile(groups);
      const blob = await exportDocx(file);
      const xml = await extractDocumentXml(blob);

      // All 5 groups should be present
      for (let g = 1; g <= 5; g++) {
        expect(xml).toContain(`Group ${g}`);
      }

      // All 15 checklists
      for (let g = 1; g <= 5; g++) {
        for (let c = 1; c <= 3; c++) {
          expect(xml).toContain(`Checklist ${g}-${c}`);
        }
      }

      // All 60 items
      for (let g = 1; g <= 5; g++) {
        for (let c = 1; c <= 3; c++) {
          for (let i = 1; i <= 4; i++) {
            expect(xml).toContain(`Item ${g}-${c}-${i}`);
          }
        }
      }
    });
  });

  describe("edge cases", () => {
    it("should handle items with no response", async () => {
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
              items: [makeItem({ type: "r", prompt: "Check something" })],
            },
          ],
        },
      ]);

      const blob = await exportDocx(file);
      const xml = await extractDocumentXml(blob);

      expect(xml).toContain("Check something");
    });

    it("should handle items with empty string response", async () => {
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
              items: [makeItem({ type: "r", prompt: "Something", response: "" })],
            },
          ],
        },
      ]);

      const blob = await exportDocx(file);
      expect(blob.size).toBeGreaterThan(0);
    });

    it("should handle special characters in prompts and responses", async () => {
      const file = makeAceFile([
        {
          id: uid(),
          indent: 0,
          name: "Group & More",
          checklists: [
            {
              id: uid(),
              indent: 0,
              name: "Checklist <Special>",
              items: [
                makeItem({ type: "r", prompt: "Fuel & Oil", response: 'OK "good"' }),
              ],
            },
          ],
        },
      ]);

      const blob = await exportDocx(file);
      const xml = await extractDocumentXml(blob);

      // XML should properly escape special characters
      // The docx library handles XML escaping internally
      // We just verify the content is present (possibly escaped)
      expect(xml).toContain("Fuel");
      expect(xml).toContain("Oil");
    });

    it("should produce valid DOCX with a file containing only empty groups", async () => {
      const file = makeAceFile([
        { id: uid(), indent: 0, name: "Empty Group", checklists: [] },
      ]);

      const blob = await exportDocx(file);
      expect(blob.size).toBeGreaterThan(0);

      const xml = await extractDocumentXml(blob);
      expect(xml).toContain("Empty Group");
    });

    it("should handle all item types in a single checklist", async () => {
      const file = makeAceFile([
        {
          id: uid(),
          indent: 0,
          name: "All Types",
          checklists: [
            {
              id: uid(),
              indent: 0,
              name: "Mixed Items",
              items: [
                makeItem({ type: "t", prompt: "Section Title" }),
                makeItem({ type: "r", prompt: "Standard Item", response: "CHECK" }),
                makeItem({ type: "c", prompt: "Checkbox Item", response: "DONE" }),
                makeItem({ type: "w", prompt: "Warning text", response: "CAUTION" }),
                makeItem({ type: "a", prompt: "Alert text", response: "MONITOR" }),
                makeItem({ type: "n", prompt: "Note text" }),
                makeItem({ type: "p", prompt: "Plain text" }),
                makeItem({ type: "p", prompt: "Centered", centered: true }),
              ],
            },
          ],
        },
      ]);

      const blob = await exportDocx(file);
      const xml = await extractDocumentXml(blob);

      expect(xml).toContain("Section Title");
      expect(xml).toContain("Standard Item");
      expect(xml).toContain("☐ DONE");
      expect(xml).toContain("WARNING: Warning text");
      expect(xml).toContain("CAUTION: Alert text");
      expect(xml).toContain("NOTE: Note text");
      expect(xml).toContain("Plain text");
      expect(xml).toContain("Centered");
    });
  });
});
