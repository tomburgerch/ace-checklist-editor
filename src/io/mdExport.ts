import type { AceFile, AceItem } from "../ace/types";

// ── Markdown checklist export ───────────────────────────────────

function formatItem(item: AceItem): string {
  switch (item.type) {
    case "r":
      // Challenge/response: "- **Prompt** — RESPONSE"
      return item.response
        ? `- **${item.prompt}** — ${item.response}`
        : `- ${item.prompt}`;
    case "c":
      // Checkbox: "- [ ] Prompt — RESPONSE"
      return item.response
        ? `- [ ] ${item.prompt} — ${item.response}`
        : `- [ ] ${item.prompt}`;
    case "w":
      return `> ⚠️ **WARNING:** ${item.prompt}`;
    case "a":
      return `> ⚡ **CAUTION:** ${item.prompt}`;
    case "n":
      return `> 📝 **NOTE:** ${item.prompt}`;
    case "t":
      return `#### ${item.prompt}`;
    case "p":
    default:
      return item.prompt;
  }
}

export function exportMarkdown(file: AceFile): Blob {
  const lines: string[] = [];

  // Title block
  if (file.header.makeAndModel) {
    lines.push(`# ${file.header.makeAndModel}`);
  } else {
    lines.push("# Aircraft Checklists");
  }

  if (file.header.aircraftInfo) {
    lines.push("");
    lines.push(`*${file.header.aircraftInfo}*`);
  }

  lines.push("");

  // Groups and checklists
  for (const group of file.groups) {
    lines.push(`## ${group.name}`);
    lines.push("");

    for (const cl of group.checklists) {
      lines.push(`### ${cl.name}`);
      lines.push("");

      for (const item of cl.items) {
        lines.push(formatItem(item));
      }

      lines.push("");
    }
  }

  // Footer
  if (file.header.copyright) {
    lines.push("---");
    lines.push("");
    lines.push(`*${file.header.copyright}*`);
    lines.push("");
  }

  const md = lines.join("\n");
  return new Blob([md], { type: "text/markdown;charset=utf-8" });
}
