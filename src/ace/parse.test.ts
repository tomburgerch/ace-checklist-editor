import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseAceBytes, parseAceBytesResult, encodeAceFile, renderItem, createBlankAceFile } from "./parse";
import { encodeCp1252 } from "./cp1252";
import type { AceItem } from "./types";

/** Helper: build a minimal valid ACE file as bytes */
function buildAce(body: string): Uint8Array {
  const content = [
    "GARMIN CHECKLIST PN 000-00000-00 V01.00",
    "Test Aircraft",
    "Info",
    "Garmin",
    "Copyright",
    body,
    "END",
  ].join("\r\n") + "\r\n";
  return encodeCp1252(content);
}

describe("parseAceBytes", () => {
  it("should parse a minimal valid ACE file", () => {
    const bytes = buildAce(
      "<0Normal\r\n(0Before Start\r\nr0Parking Brake~SET\r\n)\r\n>"
    );
    const file = parseAceBytes(bytes);
    expect(file.header.titleLine).toContain("GARMIN CHECKLIST");
    expect(file.groups).toHaveLength(1);
    expect(file.groups[0].name).toBe("Normal");
    expect(file.groups[0].checklists).toHaveLength(1);
    expect(file.groups[0].checklists[0].name).toBe("Before Start");
    expect(file.groups[0].checklists[0].items).toHaveLength(1);
    expect(file.groups[0].checklists[0].items[0].prompt).toBe("Parking Brake");
    expect(file.groups[0].checklists[0].items[0].response).toBe("SET");
    expect(file.groups[0].checklists[0].items[0].type).toBe("r");
  });

  it("should parse all item types", () => {
    const items = [
      "r0Response Item~DONE",
      "c0Checkbox Item~CHECK",
      "w0Warning text",
      "a0Alert text",
      "n0Note text",
      "t0Title Text",
      "p0Plain text",
    ].join("\r\n");
    const bytes = buildAce(`<0Test\r\n(0Checklist\r\n${items}\r\n)\r\n>`);
    const file = parseAceBytes(bytes);
    const parsed = file.groups[0].checklists[0].items;

    expect(parsed).toHaveLength(7);
    expect(parsed[0]).toMatchObject({ type: "r", prompt: "Response Item", response: "DONE" });
    expect(parsed[1]).toMatchObject({ type: "c", prompt: "Checkbox Item", response: "CHECK" });
    expect(parsed[2]).toMatchObject({ type: "w", prompt: "Warning text" });
    expect(parsed[3]).toMatchObject({ type: "a", prompt: "Alert text" });
    expect(parsed[4]).toMatchObject({ type: "n", prompt: "Note text" });
    expect(parsed[5]).toMatchObject({ type: "t", prompt: "Title Text" });
    expect(parsed[6]).toMatchObject({ type: "p", prompt: "Plain text" });
  });

  it("should parse centered plain text items", () => {
    const bytes = buildAce("<0G\r\n(0CL\r\npC0Centered Text\r\n)\r\n>");
    const file = parseAceBytes(bytes);
    const item = file.groups[0].checklists[0].items[0];
    expect(item.type).toBe("p");
    expect(item.centered).toBe(true);
    expect(item.indent).toBe(0);
    expect(item.prompt).toBe("Centered Text");
  });

  it("should parse centered items with indent digit", () => {
    const bytes = buildAce("<0G\r\n(0CL\r\npC3Indented Centered\r\n)\r\n>");
    const file = parseAceBytes(bytes);
    const item = file.groups[0].checklists[0].items[0];
    expect(item.type).toBe("p");
    expect(item.centered).toBe(true);
    expect(item.indent).toBe(3);
    expect(item.prompt).toBe("Indented Centered");
  });

  it("should handle indent levels 0-9", () => {
    const items = Array.from({ length: 10 }, (_, i) =>
      `r${i}Item ${i}~OK`
    ).join("\r\n");
    const bytes = buildAce(`<0G\r\n(0CL\r\n${items}\r\n)\r\n>`);
    const file = parseAceBytes(bytes);
    const parsed = file.groups[0].checklists[0].items;
    expect(parsed).toHaveLength(10);
    parsed.forEach((item, i) => {
      expect(item.indent).toBe(i);
    });
  });

  it("should parse multiple groups and checklists", () => {
    const body = [
      "<0Group A",
      "(0CL 1", "r0Item 1~OK", ")",
      "(0CL 2", "r0Item 2~OK", ")",
      ">",
      "<0Group B",
      "(0CL 3", "r0Item 3~OK", ")",
      ">",
    ].join("\r\n");
    const bytes = buildAce(body);
    const file = parseAceBytes(bytes);

    expect(file.groups).toHaveLength(2);
    expect(file.groups[0].name).toBe("Group A");
    expect(file.groups[0].checklists).toHaveLength(2);
    expect(file.groups[1].name).toBe("Group B");
    expect(file.groups[1].checklists).toHaveLength(1);
  });

  it("should parse items without responses", () => {
    const bytes = buildAce("<0G\r\n(0CL\r\nr0No response\r\n)\r\n>");
    const file = parseAceBytes(bytes);
    const item = file.groups[0].checklists[0].items[0];
    expect(item.prompt).toBe("No response");
    expect(item.response).toBeUndefined();
  });

  it("should parse items with empty responses", () => {
    const bytes = buildAce("<0G\r\n(0CL\r\nr0Prompt~\r\n)\r\n>");
    const file = parseAceBytes(bytes);
    const item = file.groups[0].checklists[0].items[0];
    expect(item.prompt).toBe("Prompt");
    expect(item.response).toBe("");
  });

  it("should assign unique IDs to all entities", () => {
    const bytes = buildAce("<0G\r\n(0CL\r\nr0Item~OK\r\n)\r\n>");
    const file = parseAceBytes(bytes);
    const ids = new Set([
      file.groups[0].id,
      file.groups[0].checklists[0].id,
      file.groups[0].checklists[0].items[0].id,
    ]);
    expect(ids.size).toBe(3); // all unique
  });
});

describe("parseAceBytesResult — error handling", () => {
  it("should error on missing END marker", () => {
    const content = "GARMIN CHECKLIST PN\r\nMake\r\nInfo\r\nMfg\r\nCopy\r\n<0G\r\n>\r\n";
    const result = parseAceBytesResult(encodeCp1252(content));
    expect(result.file).toBeNull();
    expect(result.errors[0].code).toBe("MISSING_END_MARKER");
  });

  it("should error on missing GARMIN CHECKLIST header", () => {
    const content = "SOME OTHER HEADER\r\nMake\r\nInfo\r\nMfg\r\nCopy\r\nEND\r\n";
    const result = parseAceBytesResult(encodeCp1252(content));
    expect(result.file).toBeNull();
    expect(result.errors[0].code).toBe("MISSING_GARMIN_HEADER");
  });

  it("should error on header too short", () => {
    const content = "GARMIN CHECKLIST PN\r\nMake\r\nEND\r\n";
    const result = parseAceBytesResult(encodeCp1252(content));
    expect(result.file).toBeNull();
    expect(result.errors[0].code).toBe("HEADER_TOO_SHORT");
  });

  it("should warn on unknown item type but still parse", () => {
    const bytes = buildAce("<0G\r\n(0CL\r\nz0Unknown~VAL\r\n)\r\n>");
    const result = parseAceBytesResult(bytes);
    expect(result.file).not.toBeNull();
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].code).toBe("UNKNOWN_ITEM_TYPE");
    // Item should still be parsed
    expect(result.file!.groups[0].checklists[0].items).toHaveLength(1);
  });

  it("should warn on short item lines", () => {
    const bytes = buildAce("<0G\r\n(0CL\r\nx\r\n)\r\n>");
    const result = parseAceBytesResult(bytes);
    expect(result.warnings.some((w) => w.code === "INVALID_ITEM_LINE")).toBe(true);
  });

  it("should handle empty checklists", () => {
    const bytes = buildAce("<0G\r\n(0Empty CL\r\n)\r\n>");
    const file = parseAceBytes(bytes);
    expect(file.groups[0].checklists[0].items).toHaveLength(0);
  });
});

describe("encodeAceFile — round-trip", () => {
  it("should round-trip a simple file", () => {
    const original = buildAce("<0Normal\r\n(0Before Start\r\nr0Parking Brake~SET\r\nc0Fuel~ON\r\n)\r\n>");
    const file = parseAceBytes(original);
    const encoded = encodeAceFile(file);
    const reparsed = parseAceBytes(encoded);

    expect(reparsed.header.titleLine).toBe(file.header.titleLine);
    expect(reparsed.groups).toHaveLength(file.groups.length);
    expect(reparsed.groups[0].name).toBe(file.groups[0].name);
    expect(reparsed.groups[0].checklists[0].items).toHaveLength(file.groups[0].checklists[0].items.length);
    reparsed.groups[0].checklists[0].items.forEach((item, i) => {
      const orig = file.groups[0].checklists[0].items[i];
      expect(item.type).toBe(orig.type);
      expect(item.prompt).toBe(orig.prompt);
      expect(item.response).toBe(orig.response);
      expect(item.indent).toBe(orig.indent);
    });
  });

  it("should round-trip centered items with indent", () => {
    const original = buildAce("<0G\r\n(0CL\r\npC3Centered Text\r\n)\r\n>");
    const file = parseAceBytes(original);
    const encoded = encodeAceFile(file);
    const reparsed = parseAceBytes(encoded);

    const item = reparsed.groups[0].checklists[0].items[0];
    expect(item.type).toBe("p");
    expect(item.centered).toBe(true);
    expect(item.indent).toBe(3);
    expect(item.prompt).toBe("Centered Text");
  });

  it("should round-trip the sample ACE file", () => {
    const samplePath = resolve(__dirname, "../../samples/2026.02.22 SLNG4TSi CHK ZUWBG.ace");
    const bytes = new Uint8Array(readFileSync(samplePath));
    const file = parseAceBytes(bytes);
    const encoded = encodeAceFile(file);
    const reparsed = parseAceBytes(encoded);

    // Compare structure
    expect(reparsed.groups.length).toBe(file.groups.length);
    for (let gi = 0; gi < file.groups.length; gi++) {
      expect(reparsed.groups[gi].name).toBe(file.groups[gi].name);
      expect(reparsed.groups[gi].checklists.length).toBe(file.groups[gi].checklists.length);
      for (let ci = 0; ci < file.groups[gi].checklists.length; ci++) {
        const origCl = file.groups[gi].checklists[ci];
        const repCl = reparsed.groups[gi].checklists[ci];
        expect(repCl.name).toBe(origCl.name);
        expect(repCl.items.length).toBe(origCl.items.length);
        for (let ii = 0; ii < origCl.items.length; ii++) {
          expect(repCl.items[ii].type).toBe(origCl.items[ii].type);
          expect(repCl.items[ii].prompt).toBe(origCl.items[ii].prompt);
          expect(repCl.items[ii].response).toBe(origCl.items[ii].response);
        }
      }
    }
  });
});

describe("renderItem", () => {
  it("should render response item with tilde", () => {
    const item: AceItem = { id: "x", type: "r", indent: 0, prompt: "Test", response: "OK" };
    expect(renderItem(item)).toBe("r0Test~OK");
  });

  it("should render item without response", () => {
    const item: AceItem = { id: "x", type: "w", indent: 2, prompt: "Warning" };
    expect(renderItem(item)).toBe("w2Warning");
  });

  it("should render centered plain text with indent", () => {
    const item: AceItem = { id: "x", type: "p", indent: 3, centered: true, prompt: "Center" };
    expect(renderItem(item)).toBe("pC3Center");
  });

  it("should render centered plain text with zero indent", () => {
    const item: AceItem = { id: "x", type: "p", indent: 0, centered: true, prompt: "Center" };
    expect(renderItem(item)).toBe("pC0Center");
  });

  it("should not include tilde for empty response", () => {
    const item: AceItem = { id: "x", type: "r", indent: 0, prompt: "Test", response: "" };
    expect(renderItem(item)).toBe("r0Test");
  });
});

describe("createBlankAceFile", () => {
  it("should create a valid file", () => {
    const file = createBlankAceFile();
    expect(file.header.titleLine).toContain("GARMIN CHECKLIST");
    expect(file.groups).toHaveLength(1);
    expect(file.groups[0].checklists).toHaveLength(1);
    expect(file.groups[0].checklists[0].items).toHaveLength(1);
  });

  it("should accept custom make/model", () => {
    const file = createBlankAceFile("Cessna 172", "N12345");
    expect(file.header.makeAndModel).toBe("Cessna 172");
    expect(file.header.aircraftInfo).toBe("N12345");
  });

  it("should round-trip without errors", () => {
    const file = createBlankAceFile();
    const bytes = encodeAceFile(file);
    const result = parseAceBytesResult(bytes);
    expect(result.errors).toHaveLength(0);
    expect(result.file).not.toBeNull();
  });
});
