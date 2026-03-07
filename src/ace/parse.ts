import { decodeCp1252, encodeCp1252 } from "./cp1252";
import type {
  AceFile,
  AceGroup,
  AceHeader,
  AceItem,
  AceItemType,
  AceChecklist,
  AceParseError,
  AceParseResult,
} from "./types";

const CRLF = "\r\n";

const VALID_ITEM_TYPES = new Set<string>(["r", "c", "w", "a", "n", "t", "p"]);

/** Generate a short unique ID (ephemeral, never serialized to .ace). */
export function uid(): string {
  return crypto.randomUUID();
}

function toIndent(ch: string): number {
  const n = Number(ch);
  if (!Number.isFinite(n) || n < 0 || n > 9) return 0;
  return n;
}

function parseHeader(lines: string[]): AceHeader {
  if (lines.length < 5) {
    throw new Error("Invalid ACE header: expected 5 lines");
  }
  return {
    titleLine: lines[0],
    makeAndModel: lines[1],
    aircraftInfo: lines[2],
    manufacturerId: lines[3],
    copyright: lines[4],
  };
}

function parseItem(line: string): AceItem {
  if (line.length < 2) throw new Error(`Invalid item line: '${line}'`);

  const typeChar = line[0];
  let type: AceItemType;
  let indent = 0;
  let centered = false;
  let rest = line.slice(1);

  if (typeChar === "p" && rest[0] && /[cC]/.test(rest[0])) {
    type = "p";
    centered = true;
    rest = rest.slice(1); // consume the 'C' flag
    // Parse indent digit if present after the C flag
    if (rest[0] && /[0-9]/.test(rest[0])) {
      indent = toIndent(rest[0]);
      rest = rest.slice(1);
    }
  } else {
    type = typeChar as AceItemType;
    indent = toIndent(rest[0] ?? "0");
    rest = rest.slice(1);
  }

  const tildeIdx = rest.indexOf("~");
  let prompt = rest;
  let response: string | undefined;
  if (tildeIdx >= 0) {
    prompt = rest.slice(0, tildeIdx);
    response = rest.slice(tildeIdx + 1);
  }

  return { id: uid(), type, indent, centered, prompt, response };
}

/** Original parser — throws on malformed input. Use parseAceBytesResult for structured errors. */
export function parseAceBytes(bytes: Uint8Array): AceFile {
  const result = parseAceBytesResult(bytes);
  if (!result.file) {
    const first = result.errors[0];
    const msg = first ? `${first.message} (${first.code})` : "Unknown parse error";
    throw new Error(msg);
  }
  if (result.errors.length > 0) {
    const first = result.errors[0];
    throw new Error(`${first.message} (${first.code})`);
  }
  return result.file;
}

/** Structured parser — returns AceParseResult with errors, warnings, and suggestions. */
export function parseAceBytesResult(bytes: Uint8Array): AceParseResult {
  const errors: AceParseError[] = [];
  const warnings: AceParseError[] = [];

  const asStr = decodeCp1252(bytes);

  const endMarker = `${CRLF}END${CRLF}`;
  const endIdx = asStr.lastIndexOf(endMarker);
  if (endIdx < 0) {
    errors.push({
      code: "MISSING_END_MARKER",
      message: "File is missing the required END marker",
      suggestions: [
        "Ensure the file ends with a line containing only 'END' followed by a newline",
        "The file may be truncated or corrupted — try re-exporting from the avionics unit",
      ],
    });
    return { file: null, errors, warnings };
  }

  const suffixText = asStr.slice(endIdx + endMarker.length);
  const suffixBytes = encodeCp1252(suffixText);

  const prefixPlusBodyText = asStr.slice(0, endIdx + CRLF.length) + "END" + CRLF;

  const garminIdx = prefixPlusBodyText.indexOf("GARMIN CHECKLIST");
  if (garminIdx < 0) {
    errors.push({
      code: "MISSING_GARMIN_HEADER",
      message: "File is missing the GARMIN CHECKLIST header line",
      suggestions: [
        "The first content line must start with 'GARMIN CHECKLIST'",
        "This file may not be a valid Garmin ACE checklist — check the file format",
      ],
    });
    return { file: null, errors, warnings };
  }

  const prefixText = prefixPlusBodyText.slice(0, garminIdx);
  const bodyText = prefixPlusBodyText.slice(garminIdx);
  const prefixBytes = encodeCp1252(prefixText);

  const lines = bodyText.split(CRLF);
  if (lines[lines.length - 1] === "") lines.pop();
  const endLine = lines.pop();
  if (endLine !== "END") {
    errors.push({
      code: "MISSING_END_MARKER",
      message: "Expected END as last line but found: " + JSON.stringify(endLine),
      suggestions: ["Check for extra content after the END marker"],
    });
    return { file: null, errors, warnings };
  }

  if (lines.length < 5) {
    errors.push({
      code: "HEADER_TOO_SHORT",
      message: `Header requires 5 lines but only ${lines.length} found`,
      line: 1,
      suggestions: [
        "The ACE header must have 5 lines: title, make/model, aircraft info, manufacturer ID, copyright",
        "Add missing header lines before any group definitions",
      ],
    });
    return { file: null, errors, warnings };
  }

  const header = parseHeader(lines.splice(0, 5));
  const headerLineStart = garminIdx === 0 ? 1 : prefixText.split(CRLF).length;

  const groups: AceGroup[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const lineNum = headerLineStart + 5 + i;

    if (!line) {
      i += 1;
      continue;
    }

    if (line.startsWith("<")) {
      const indent = toIndent(line[1] ?? "0");
      const name = line.slice(2);
      const group: AceGroup = { id: uid(), indent, name, checklists: [] };
      i += 1;

      while (i < lines.length && !lines[i].startsWith(">")) {
        const l = lines[i];
        const innerLineNum = headerLineStart + 5 + i;

        if (l.startsWith("(")) {
          const clIndent = toIndent(l[1] ?? "0");
          const clName = l.slice(2);
          const checklist: AceChecklist = { id: uid(), indent: clIndent, name: clName, items: [] };
          i += 1;

          while (i < lines.length && !lines[i].startsWith(")")) {
            const itemLine = lines[i];
            const itemLineNum = headerLineStart + 5 + i;

            if (itemLine) {
              try {
                if (itemLine.length < 2) {
                  warnings.push({
                    code: "INVALID_ITEM_LINE",
                    message: `Item line too short: '${itemLine}'`,
                    line: itemLineNum,
                    context: itemLine,
                    suggestions: [
                      "Each item line must start with a type character (r/c/w/a/n/t/p) followed by an indent digit",
                      `Example: r0Engine Start~CHECK`,
                    ],
                  });
                } else if (!VALID_ITEM_TYPES.has(itemLine[0])) {
                  warnings.push({
                    code: "UNKNOWN_ITEM_TYPE",
                    message: `Unknown item type '${itemLine[0]}' on line ${itemLineNum}`,
                    line: itemLineNum,
                    context: itemLine,
                    suggestions: [
                      "Valid item types are: r (response), c (checkbox), w (warning), a (alert), n (note), t (title), p (plain text)",
                      `Did you mean '${closestType(itemLine[0])}'?`,
                    ],
                  });
                  checklist.items.push(parseItem(itemLine));
                } else {
                  checklist.items.push(parseItem(itemLine));
                }
              } catch {
                warnings.push({
                  code: "INVALID_ITEM_LINE",
                  message: `Could not parse item on line ${itemLineNum}: '${itemLine.slice(0, 60)}'`,
                  line: itemLineNum,
                  context: itemLine,
                  suggestions: [
                    "Format: <type><indent><prompt>~<response>",
                    "Example: r0Parking Brake~SET",
                  ],
                });
              }
            }
            i += 1;
          }

          if (i >= lines.length || !lines[i].startsWith(")")) {
            errors.push({
              code: "MISSING_CHECKLIST_CLOSE",
              message: `Checklist '${clName}' is never closed with ')'`,
              line: innerLineNum,
              context: `(${clIndent}${clName}`,
              suggestions: [
                "Add a line containing only ')' after the last item in this checklist",
                "Check if a ')' was accidentally deleted or if items were pasted without it",
              ],
            });
          }
          group.checklists.push(checklist);
        }
        i += 1;
      }

      if (i >= lines.length || !lines[i].startsWith(">")) {
        errors.push({
          code: "MISSING_GROUP_CLOSE",
          message: `Group '${name}' is never closed with '>'`,
          line: lineNum,
          context: `<${indent}${name}`,
          suggestions: [
            "Add a line containing only '>' after the last checklist in this group",
            "Check if a '>' was accidentally deleted",
          ],
        });
      }
      groups.push(group);
      i += 1;
      continue;
    }

    // Unknown line outside of group structure
    warnings.push({
      code: "INVALID_ITEM_LINE",
      message: `Unexpected line outside group structure on line ${lineNum}: '${line.slice(0, 60)}'`,
      line: lineNum,
      context: line,
      suggestions: [
        "Lines must be inside a group (< ... >) and checklist (( ... )) structure",
        "This line was skipped during parsing",
      ],
    });
    i += 1;
  }

  const file: AceFile = { prefixBytes, suffixBytes, header, groups };
  return { file, errors, warnings };
}

function closestType(ch: string): string {
  const lower = ch.toLowerCase();
  const types: Record<string, string> = { r: "r", c: "c", w: "w", a: "a", n: "n", t: "t", p: "p" };
  if (types[lower]) return lower;
  // Simple heuristic for common typos
  const map: Record<string, string> = { s: "c", d: "r", e: "r", f: "t", g: "t", b: "p", m: "n", o: "n" };
  return map[lower] ?? "p";
}

export function encodeAceFile(file: AceFile): Uint8Array {
  const outLines: string[] = [];
  outLines.push(file.header.titleLine);
  outLines.push(file.header.makeAndModel);
  outLines.push(file.header.aircraftInfo);
  outLines.push(file.header.manufacturerId);
  outLines.push(file.header.copyright);

  for (const g of file.groups) {
    outLines.push(`<${g.indent}${g.name}`);
    for (const cl of g.checklists) {
      outLines.push(`(${cl.indent}${cl.name}`);
      for (const it of cl.items) {
        outLines.push(renderItem(it));
      }
      outLines.push(")");
    }
    outLines.push(">");
  }
  outLines.push("END");

  const body = outLines.join(CRLF) + CRLF;
  const bodyBytes = encodeCp1252(body);

  const combined = new Uint8Array(file.prefixBytes.length + bodyBytes.length + file.suffixBytes.length);
  combined.set(file.prefixBytes, 0);
  combined.set(bodyBytes, file.prefixBytes.length);
  combined.set(file.suffixBytes, file.prefixBytes.length + bodyBytes.length);
  return combined;
}

export function renderItem(it: AceItem): string {
  if (it.type === "p" && it.centered) {
    return `pC${it.indent}${it.prompt}`;
  }
  const base = `${it.type}${it.indent}${it.prompt}`;
  if (it.response != null && it.response !== "") return `${base}~${it.response}`;
  return base;
}

// Re-export validateAce from its own module for backward compatibility
export { validateAce } from "./validate";

/** Create a blank ACE file with sensible defaults. */
export function createBlankAceFile(makeModel = "Aircraft Make/Model", info = ""): AceFile {
  return {
    prefixBytes: new Uint8Array(0),
    suffixBytes: new Uint8Array(0),
    header: {
      titleLine: "GARMIN CHECKLIST PN 000-00000-00 V01.00",
      makeAndModel: makeModel,
      aircraftInfo: info,
      manufacturerId: "Garmin",
      copyright: "",
    },
    groups: [
      {
        id: uid(),
        indent: 0,
        name: "Normal Procedures",
        checklists: [
          {
            id: uid(),
            indent: 0,
            name: "Before Start",
            items: [
              { id: uid(), type: "c", indent: 0, prompt: "Preflight Inspection", response: "COMPLETE" },
            ],
          },
        ],
      },
    ],
  };
}
