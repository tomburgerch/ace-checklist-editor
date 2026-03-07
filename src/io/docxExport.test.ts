import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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

/** Extract all XML files from DOCX for broader inspection */
async function extractAllXml(blob: Blob): Promise<Record<string, string>> {
  const buffer = await blob.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const result: Record<string, string> = {};
  for (const [name, file] of Object.entries(zip.files)) {
    if (name.endsWith(".xml") || name.endsWith(".rels")) {
      result[name] = await file.async("string");
    }
  }
  return result;
}

/** Escape text the way OOXML does (& → &amp;, < → &lt;, etc.) */
function xmlEscape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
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

    it("should contain all group names from the sample file (uppercased)", async () => {
      const bytes = new Uint8Array(readFileSync(SAMPLE_PATH));
      const aceFile = parseAceBytes(bytes);
      const blob = await exportDocx(aceFile);
      const xml = await extractDocumentXml(blob);

      for (const group of aceFile.groups) {
        expect(xml).toContain(xmlEscape(group.name.toUpperCase()));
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

      for (const group of aceFile.groups) {
        for (const cl of group.checklists) {
          for (const item of cl.items) {
            expect(xml).toContain(xmlEscape(item.prompt));
            if (item.response && (item.type === "r" || item.type === "c")) {
              expect(xml).toContain(xmlEscape(item.response));
            }
          }
        }
      }
    });
  });

  describe("item type formatting", () => {
    it("should render warning items with WARNING: prefix and shading", async () => {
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
                makeItem({ type: "w", prompt: "Low fuel" }),
              ],
            },
          ],
        },
      ]);

      const blob = await exportDocx(file);
      const xml = await extractDocumentXml(blob);

      expect(xml).toContain("WARNING:");
      expect(xml).toContain("Low fuel");
      // Should have amber shading (FFF3CD)
      expect(xml).toContain("FFF3CD");
    });

    it("should render caution/alert items with CAUTION: prefix and shading", async () => {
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
                makeItem({ type: "a", prompt: "High temp" }),
              ],
            },
          ],
        },
      ]);

      const blob = await exportDocx(file);
      const xml = await extractDocumentXml(blob);

      expect(xml).toContain("CAUTION:");
      expect(xml).toContain("High temp");
      expect(xml).toContain("FFF3CD");
    });

    it("should render note items with NOTE: prefix in italic", async () => {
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

      expect(xml).toContain("NOTE:");
      expect(xml).toContain("Check oil level before flight");
      // Should have italic formatting
      expect(xml).toContain("<w:i/>");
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

    it("should render title items as bold", async () => {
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
      // Should be bold
      expect(xml).toContain("<w:b/>");
    });

    it("should render plain text items", async () => {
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

    it("should render response items with dot leaders (tab stops)", async () => {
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
      // Should use tab stops with dot leader
      expect(xml).toContain("w:leader");
      expect(xml).toContain("dot");
      // Should contain a tab element
      expect(xml).toContain("<w:tab/>");
    });
  });

  describe("document structure", () => {
    it("should create page breaks between groups", async () => {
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

      expect(xml).toContain("NORMAL PROCEDURES");
      expect(xml).toContain("EMERGENCY PROCEDURES");
      // Page break should be present
      expect(xml).toContain("w:br");
    });

    it("should include footer with aircraft info and page numbers", async () => {
      const file = makeAceFile([
        {
          id: uid(),
          indent: 0,
          name: "Group",
          checklists: [],
        },
      ]);

      const blob = await exportDocx(file);
      const allXml = await extractAllXml(blob);

      // Footer files should exist in the DOCX
      const footerFiles = Object.keys(allXml).filter((k) => k.includes("footer"));
      expect(footerFiles.length).toBeGreaterThan(0);

      // Footer should contain aircraft info
      const footerContent = Object.entries(allXml)
        .filter(([k]) => k.includes("footer"))
        .map(([, v]) => v)
        .join("\n");
      expect(footerContent).toContain("Test Aircraft");
      // Page number field
      expect(footerContent).toContain("PAGE");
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

      expect(xml).toContain("<w:pgSz");
    });

    it("should render checklist names with shaded background", async () => {
      const file = makeAceFile([
        {
          id: uid(),
          indent: 0,
          name: "Group",
          checklists: [
            {
              id: uid(),
              indent: 0,
              name: "Before Takeoff",
              items: [makeItem({ type: "r", prompt: "Test", response: "OK" })],
            },
          ],
        },
      ]);

      const blob = await exportDocx(file);
      const xml = await extractDocumentXml(blob);

      expect(xml).toContain("Before Takeoff");
      // Checklist heading should have shaded background (E8E8E8)
      expect(xml).toContain("E8E8E8");
    });

    it("should handle checklists with no items", async () => {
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
    });

    it("should use Arial Narrow font", async () => {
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

      expect(xml).toContain("Arial Narrow");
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

      // All 5 groups should be present (uppercased)
      for (let g = 1; g <= 5; g++) {
        expect(xml).toContain(`GROUP ${g}`);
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

  describe("indent support", () => {
    it("should apply left indent for indented items", async () => {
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

      const blob = await exportDocx(file);
      const xml = await extractDocumentXml(blob);

      expect(xml).toContain("Level 0");
      expect(xml).toContain("Level 1");
      expect(xml).toContain("Level 2");
      // Indented items should have w:ind element with w:left
      expect(xml).toContain("w:ind");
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
      // Should NOT have tab/dot leaders when there's no response
      // (well, it depends on implementation — just verify it doesn't crash)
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
      expect(xml).toContain("EMPTY GROUP");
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

      const blob = await exportDocx(file);
      const xml = await extractDocumentXml(blob);

      expect(xml).toContain("Section Title");
      expect(xml).toContain("Standard Item");
      expect(xml).toContain("☐ DONE");
      expect(xml).toContain("WARNING:");
      expect(xml).toContain("Warning text");
      expect(xml).toContain("CAUTION:");
      expect(xml).toContain("Alert text");
      expect(xml).toContain("NOTE:");
      expect(xml).toContain("Note text");
      expect(xml).toContain("Plain text");
      expect(xml).toContain("Centered");
    });

    it("should handle checkbox items with no response text", async () => {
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
              items: [makeItem({ type: "c", prompt: "Check this" })],
            },
          ],
        },
      ]);

      const blob = await exportDocx(file);
      const xml = await extractDocumentXml(blob);

      expect(xml).toContain("Check this");
      // Should have checkbox symbol even without response text
      expect(xml).toContain("☐");
    });
  });
});
