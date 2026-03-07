import { describe, it, expect } from "vitest";
import { validateAce } from "./validate";
import { DEFAULT_CONSTRAINTS } from "./types";
import type { AceFile } from "./types";
import { uid } from "./parse";

/** Helper: create a minimal valid AceFile */
function makeFile(overrides: Partial<AceFile> = {}): AceFile {
  return {
    prefixBytes: new Uint8Array(0),
    suffixBytes: new Uint8Array(0),
    header: {
      titleLine: "GARMIN CHECKLIST PN 000-00000-00 V01.00",
      makeAndModel: "Test",
      aircraftInfo: "",
      manufacturerId: "Garmin",
      copyright: "",
    },
    groups: [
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
              { id: uid(), type: "r", indent: 0, prompt: "Test Item", response: "OK" },
            ],
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe("validateAce", () => {
  it("should return no issues for a valid file", () => {
    const file = makeFile();
    const issues = validateAce(file);
    expect(issues).toHaveLength(0);
  });

  it("should error on too-long header line", () => {
    const file = makeFile();
    file.header.titleLine = "X".repeat(49);
    const issues = validateAce(file);
    expect(issues.some((i) => i.code === "TOO_LONG" && i.path === "header.titleLine")).toBe(true);
  });

  it("should error on too-long group name", () => {
    const file = makeFile();
    file.groups[0].name = "X".repeat(33);
    const issues = validateAce(file);
    expect(issues.some((i) => i.code === "TOO_LONG" && i.path === "groups[0].name")).toBe(true);
  });

  it("should error on too-long checklist name", () => {
    const file = makeFile();
    file.groups[0].checklists[0].name = "X".repeat(33);
    const issues = validateAce(file);
    expect(issues.some((i) => i.code === "TOO_LONG" && i.path === "groups[0].checklists[0].name")).toBe(true);
  });

  it("should error on too-long prompt", () => {
    const file = makeFile();
    file.groups[0].checklists[0].items[0].prompt = "X".repeat(49);
    const issues = validateAce(file);
    expect(issues.some((i) => i.code === "TOO_LONG" && i.path.includes("prompt"))).toBe(true);
  });

  it("should error on too-long response", () => {
    const file = makeFile();
    file.groups[0].checklists[0].items[0].response = "X".repeat(25);
    const issues = validateAce(file);
    expect(issues.some((i) => i.code === "TOO_LONG" && i.path.includes("response"))).toBe(true);
  });

  it("should error on empty group name", () => {
    const file = makeFile();
    file.groups[0].name = "  ";
    const issues = validateAce(file);
    expect(issues.some((i) => i.code === "EMPTY_GROUP_NAME")).toBe(true);
  });

  it("should error on empty checklist name", () => {
    const file = makeFile();
    file.groups[0].checklists[0].name = "";
    const issues = validateAce(file);
    expect(issues.some((i) => i.code === "EMPTY_CHECKLIST_NAME")).toBe(true);
  });

  it("should warn on empty prompt", () => {
    const file = makeFile();
    file.groups[0].checklists[0].items[0].prompt = "  ";
    const issues = validateAce(file);
    expect(issues.some((i) => i.code === "EMPTY_PROMPT" && i.level === "warn")).toBe(true);
  });

  it("should warn on duplicate group names", () => {
    const file = makeFile();
    file.groups.push({
      id: uid(),
      indent: 0,
      name: "Normal",
      checklists: [],
    });
    const issues = validateAce(file);
    expect(issues.some((i) => i.code === "DUPLICATE_GROUP_NAME")).toBe(true);
  });

  it("should warn on duplicate checklist names (case insensitive)", () => {
    const file = makeFile();
    file.groups[0].checklists.push({
      id: uid(),
      indent: 0,
      name: "before start",
      items: [],
    });
    const issues = validateAce(file);
    expect(issues.some((i) => i.code === "DUPLICATE_CHECKLIST_NAME")).toBe(true);
  });

  it("should detect disallowed characters", () => {
    const file = makeFile();
    file.groups[0].checklists[0].items[0].prompt = "Test \u2603 item"; // snowman
    const issues = validateAce(file);
    const charIssue = issues.find((i) => i.code === "DISALLOWED_CHARS");
    expect(charIssue).toBeDefined();
    // Verify the bad character extraction works correctly
    expect(charIssue!.message).toContain("disallowed characters");
  });

  it("should allow valid Latin-1 characters", () => {
    const file = makeFile();
    file.groups[0].checklists[0].items[0].prompt = "Über café résumé";
    const issues = validateAce(file);
    expect(issues.some((i) => i.code === "DISALLOWED_CHARS")).toBe(false);
  });
});

describe("structural validation", () => {
  it("should warn on too many groups", () => {
    const file = makeFile();
    for (let i = 0; i < 21; i++) {
      file.groups.push({ id: uid(), indent: 0, name: `Group ${i}`, checklists: [] });
    }
    const issues = validateAce(file);
    expect(issues.some((i) => i.code === "TOO_MANY_GROUPS")).toBe(true);
  });

  it("should warn on too many checklists per group", () => {
    const file = makeFile();
    for (let i = 0; i < 31; i++) {
      file.groups[0].checklists.push({ id: uid(), indent: 0, name: `CL ${i}`, items: [] });
    }
    const issues = validateAce(file);
    expect(issues.some((i) => i.code === "TOO_MANY_CHECKLISTS")).toBe(true);
  });

  it("should warn on too many items per checklist", () => {
    const file = makeFile();
    for (let i = 0; i < 101; i++) {
      file.groups[0].checklists[0].items.push({
        id: uid(),
        type: "r",
        indent: 0,
        prompt: `Item ${i}`,
        response: "OK",
      });
    }
    const issues = validateAce(file);
    expect(issues.some((i) => i.code === "TOO_MANY_ITEMS")).toBe(true);
  });

  it("should not warn when within limits", () => {
    const file = makeFile();
    const issues = validateAce(file);
    expect(issues.some((i) => i.code === "TOO_MANY_GROUPS")).toBe(false);
    expect(issues.some((i) => i.code === "TOO_MANY_CHECKLISTS")).toBe(false);
    expect(issues.some((i) => i.code === "TOO_MANY_ITEMS")).toBe(false);
  });
});

describe("custom constraints", () => {
  it("should use custom max lengths", () => {
    const file = makeFile();
    file.groups[0].checklists[0].items[0].prompt = "Short";
    const issues = validateAce(file, {
      ...DEFAULT_CONSTRAINTS,
      maxPromptChars: 3, // Very short limit
    });
    expect(issues.some((i) => i.code === "TOO_LONG" && i.path.includes("prompt"))).toBe(true);
  });
});
