import type { AceFile } from "./types";

/**
 * Convert a JSONPath-style validation path into a human-readable location.
 * Example: "groups[0].checklists[1].items[3].prompt"
 *       -> "Normal > Engine Start > item 4 (Parking Brake) > prompt"
 */
export function humanizePath(path: string, file: AceFile): string {
  const parts: string[] = [];

  const groupMatch = path.match(/^groups\[(\d+)]/);
  if (!groupMatch) {
    // Header paths
    if (path.startsWith("header.")) {
      const field = path.replace("header.", "");
      const labels: Record<string, string> = {
        titleLine: "Title Line",
        makeAndModel: "Make & Model",
        aircraftInfo: "Aircraft Info",
        manufacturerId: "Manufacturer",
        copyright: "Copyright",
      };
      return `Header > ${labels[field] ?? field}`;
    }
    return path;
  }

  const gi = parseInt(groupMatch[1]);
  const group = file.groups[gi];
  if (!group) return path;
  parts.push(group.name || `Group ${gi + 1}`);

  const clMatch = path.match(/checklists\[(\d+)]/);
  if (!clMatch) {
    if (path.endsWith(".name")) parts.push("name");
    return parts.join(" > ");
  }

  const ci = parseInt(clMatch[1]);
  const cl = group.checklists[ci];
  if (!cl) return parts.join(" > ");
  parts.push(cl.name || `Checklist ${ci + 1}`);

  const itemMatch = path.match(/items\[(\d+)]/);
  if (!itemMatch) {
    if (path.endsWith(".name")) parts.push("name");
    return parts.join(" > ");
  }

  const ii = parseInt(itemMatch[1]);
  const item = cl.items[ii];
  if (!item) return parts.join(" > ");

  const promptSnippet = item.prompt.slice(0, 20) || "(empty)";
  parts.push(`item ${ii + 1} (${promptSnippet})`);

  const fieldMatch = path.match(/items\[\d+]\.(\w+)$/);
  if (fieldMatch) {
    parts.push(fieldMatch[1]);
  }

  return parts.join(" > ");
}

/**
 * Extract selection info from a validation path so we can navigate to it.
 * Returns the group index, checklist index, and optionally item index.
 */
export function pathToIndices(
  path: string,
): { groupIdx: number; checklistIdx?: number; itemIdx?: number; field?: string } | null {
  const groupMatch = path.match(/^groups\[(\d+)]/);
  if (!groupMatch) return null;

  const result: { groupIdx: number; checklistIdx?: number; itemIdx?: number; field?: string } = {
    groupIdx: parseInt(groupMatch[1]),
  };

  const clMatch = path.match(/checklists\[(\d+)]/);
  if (clMatch) result.checklistIdx = parseInt(clMatch[1]);

  const itemMatch = path.match(/items\[(\d+)]/);
  if (itemMatch) result.itemIdx = parseInt(itemMatch[1]);

  const fieldMatch = path.match(/\.(\w+)$/);
  if (fieldMatch && fieldMatch[1] !== "name") result.field = fieldMatch[1];

  return result;
}
