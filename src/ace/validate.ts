import { DEFAULT_CONSTRAINTS } from "./types";
import type { AceConstraints, AceFile, AceValidationIssue } from "./types";

export function validateAce(
  file: AceFile,
  constraints: AceConstraints = DEFAULT_CONSTRAINTS,
): AceValidationIssue[] {
  const issues: AceValidationIssue[] = [];

  const checkLen = (s: string, max: number, path: string) => {
    if (s.length > max) {
      issues.push({
        level: "error",
        path,
        message: `Too long (${s.length}/${max} chars)`,
        code: "TOO_LONG",
        suggestions: [`Shorten to ${max} characters or fewer`, `Current length: ${s.length}`],
      });
    }
    if (!constraints.allowCharsRegex.test(s)) {
      const bad = s.replace(constraints.allowCharsRegex, "").slice(0, 5);
      issues.push({
        level: "error",
        path,
        message: `Contains disallowed characters: ${JSON.stringify(bad)}`,
        code: "DISALLOWED_CHARS",
        suggestions: [
          "Only ASCII printable characters and common Latin-1 accented characters are allowed",
          `Remove or replace: ${JSON.stringify(bad)}`,
        ],
      });
    }
  };

  checkLen(file.header.titleLine, constraints.maxHeaderLineChars, "header.titleLine");
  checkLen(file.header.makeAndModel, constraints.maxHeaderLineChars, "header.makeAndModel");
  checkLen(file.header.aircraftInfo, constraints.maxHeaderLineChars, "header.aircraftInfo");
  checkLen(file.header.manufacturerId, constraints.maxHeaderLineChars, "header.manufacturerId");
  checkLen(file.header.copyright, constraints.maxHeaderLineChars, "header.copyright");

  const groupNames = new Set<string>();
  file.groups.forEach((g, gi) => {
    if (!g.name.trim()) {
      issues.push({
        level: "error",
        path: `groups[${gi}].name`,
        message: "Group name is empty",
        code: "EMPTY_GROUP_NAME",
        suggestions: ["Enter a descriptive name for this group (e.g. 'Normal Procedures', 'Emergency')"],
      });
    }
    if (groupNames.has(g.name.toLowerCase())) {
      issues.push({
        level: "warn",
        path: `groups[${gi}].name`,
        message: `Duplicate group name: '${g.name}'`,
        code: "DUPLICATE_GROUP_NAME",
        suggestions: ["Rename one of the groups to avoid confusion"],
      });
    }
    groupNames.add(g.name.toLowerCase());

    checkLen(g.name, constraints.maxGroupNameChars, `groups[${gi}].name`);

    const clNames = new Set<string>();
    g.checklists.forEach((cl, ci) => {
      if (!cl.name.trim()) {
        issues.push({
          level: "error",
          path: `groups[${gi}].checklists[${ci}].name`,
          message: "Checklist name is empty",
          code: "EMPTY_CHECKLIST_NAME",
          suggestions: ["Enter a name for this checklist (e.g. 'Before Takeoff', 'Landing')"],
        });
      }
      if (clNames.has(cl.name.toLowerCase())) {
        issues.push({
          level: "warn",
          path: `groups[${gi}].checklists[${ci}].name`,
          message: `Duplicate checklist name: '${cl.name}'`,
          code: "DUPLICATE_CHECKLIST_NAME",
          suggestions: ["Rename one of the checklists to avoid confusion on the avionics display"],
        });
      }
      clNames.add(cl.name.toLowerCase());

      checkLen(cl.name, constraints.maxChecklistNameChars, `groups[${gi}].checklists[${ci}].name`);

      cl.items.forEach((it, ii) => {
        const itemPath = `groups[${gi}].checklists[${ci}].items[${ii}]`;
        if (!it.prompt.trim()) {
          issues.push({
            level: "warn",
            path: `${itemPath}.prompt`,
            message: "Item prompt is empty",
            code: "EMPTY_PROMPT",
            suggestions: ["Enter the challenge/action text for this item"],
          });
        }
        checkLen(it.prompt, constraints.maxPromptChars, `${itemPath}.prompt`);
        if (it.response) checkLen(it.response, constraints.maxResponseChars, `${itemPath}.response`);
      });
    });
  });

  return issues;
}
