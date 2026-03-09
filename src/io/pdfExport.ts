import { jsPDF } from "jspdf";
import type { AceFile, AceItem, AceChecklist } from "../ace/types";

// ── Layout constants (A5 portrait, mm) ──────────────────────────
const PG_W = 148;
const PG_H = 210;
const M_LEFT = 10;
const M_RIGHT = 10;
const M_TOP = 12;
const M_BOTTOM = 12;
const CONTENT_W = PG_W - M_LEFT - M_RIGHT; // 128mm

const INDENT_STEP = 4; // mm per indent level

const FONT_SIZE = {
  coverTitle: 18,
  coverSubtitle: 12,
  coverDetail: 9,
  tocTitle: 14,
  tocEntry: 9,
  groupHeading: 12,
  checklistName: 10,
  item: 8.5,
  footer: 7,
};

const LINE_HEIGHT = 1.3; // multiplier
const DOT_CHAR = ".";

// ── Public API ──────────────────────────────────────────────────

export async function exportPdf(file: AceFile): Promise<Blob> {
  const doc = new jsPDF({ unit: "mm", format: [PG_W, PG_H] });
  doc.setFont("helvetica");

  const aircraftLabel = [file.header.makeAndModel, file.header.aircraftInfo]
    .filter(Boolean)
    .join(" — ");

  // We need two passes:
  // 1. Render content to figure out page numbers for TOC
  // 2. Re-render with correct TOC page numbers
  // We use a simpler approach: render cover, placeholder TOC, content,
  // then go back and fill in TOC page numbers.

  // ── Pass 1: Render everything, collect TOC data ───────────
  const tocEntries: TocEntry[] = [];

  // Cover page
  renderCoverPage(doc, file);

  // TOC page — we'll come back to fill page numbers
  doc.addPage([PG_W, PG_H]);
  const tocPageNum = doc.getNumberOfPages();

  // Content pages
  doc.addPage([PG_W, PG_H]);
  let y = M_TOP;

  for (let gi = 0; gi < file.groups.length; gi++) {
    const group = file.groups[gi];

    // Page break before each group (except first)
    if (gi > 0) {
      doc.addPage([PG_W, PG_H]);
      y = M_TOP;
    }

    // Group heading
    y = renderGroupHeading(doc, group.name, y);

    // Track TOC entry for group
    tocEntries.push({
      text: group.name.toUpperCase(),
      page: doc.getNumberOfPages(),
      isGroup: true,
    });

    // Checklists
    for (const cl of group.checklists) {
      // Estimate checklist height to decide if we need a page break
      const clHeight = estimateChecklistHeight(doc, cl);
      const spaceLeft = PG_H - M_BOTTOM - y;

      if (clHeight > spaceLeft && y > M_TOP + 20) {
        // Checklist doesn't fit — move to next page
        doc.addPage([PG_W, PG_H]);
        y = M_TOP;
      }

      // Track TOC entry
      tocEntries.push({
        text: cl.name,
        page: doc.getNumberOfPages(),
        isGroup: false,
      });

      // Checklist heading
      y = renderChecklistHeading(doc, cl.name, y);

      // Items
      for (const item of cl.items) {
        // Check if we need a new page for this item
        const itemH = estimateItemHeight(doc, item);
        if (y + itemH > PG_H - M_BOTTOM) {
          doc.addPage([PG_W, PG_H]);
          y = M_TOP;
        }
        y = renderItem(doc, item, y);
      }
    }
  }

  // Add footers to all content pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 2; p <= totalPages; p++) {
    doc.setPage(p);
    renderFooter(doc, aircraftLabel, p, totalPages);
  }

  // ── Pass 2: Fill in TOC ───────────────────────────────────
  doc.setPage(tocPageNum);
  renderTocPage(doc, tocEntries);

  return doc.output("blob");
}

// ── Types ───────────────────────────────────────────────────────

type TocEntry = {
  text: string;
  page: number;
  isGroup: boolean;
};

// ── Cover page ──────────────────────────────────────────────────

function renderCoverPage(doc: jsPDF, file: AceFile) {
  let y = 60;

  // Title
  doc.setFontSize(FONT_SIZE.coverTitle);
  doc.setFont("helvetica", "bold");
  doc.text("AIRCRAFT CHECKLISTS", PG_W / 2, y, { align: "center" });
  y += 8;

  // Separator line
  doc.setDrawColor(153);
  doc.setLineWidth(0.3);
  doc.line(M_LEFT + 20, y, PG_W - M_RIGHT - 20, y);
  y += 10;

  // Make & model
  if (file.header.makeAndModel) {
    doc.setFontSize(FONT_SIZE.coverSubtitle);
    doc.setFont("helvetica", "bold");
    doc.text(file.header.makeAndModel, PG_W / 2, y, { align: "center" });
    y += 7;
  }

  // Aircraft info
  if (file.header.aircraftInfo) {
    doc.setFontSize(FONT_SIZE.coverSubtitle);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(68);
    doc.text(file.header.aircraftInfo, PG_W / 2, y, { align: "center" });
    doc.setTextColor(0);
    y += 14;
  }

  // Groups summary
  const groupNames = file.groups.map((g) => g.name).join("  ·  ");
  doc.setFontSize(FONT_SIZE.coverDetail);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(102);
  doc.text(groupNames, PG_W / 2, y, { align: "center", maxWidth: CONTENT_W - 10 });
  y += 6;

  // Checklist count
  const totalChecklists = file.groups.reduce((sum, g) => sum + g.checklists.length, 0);
  doc.setTextColor(136);
  doc.text(`${totalChecklists} checklists · ${file.groups.length} groups`, PG_W / 2, y, {
    align: "center",
  });

  // Disclaimer
  y += 14;
  doc.setFontSize(7.5);
  doc.setFont("helvetica", "italic");
  doc.setTextColor(153);
  doc.text(
    "For reference only. Always verify against the official Pilot\u2019s Operating Handbook.",
    PG_W / 2,
    y,
    { align: "center", maxWidth: CONTENT_W - 20 },
  );
  doc.setFont("helvetica", "normal");

  // Bottom info
  y = PG_H - M_BOTTOM - 10;
  doc.setFontSize(FONT_SIZE.coverDetail);
  doc.setTextColor(136);
  if (file.header.manufacturerId) {
    doc.text(file.header.manufacturerId, PG_W / 2, y, { align: "center" });
    y += 4;
  }
  if (file.header.copyright) {
    doc.text(file.header.copyright, PG_W / 2, y, { align: "center" });
  }
  doc.setTextColor(0);
}

// ── TOC page ────────────────────────────────────────────────────

function renderTocPage(doc: jsPDF, entries: TocEntry[]) {
  let y = M_TOP;

  // Title
  doc.setFontSize(FONT_SIZE.tocTitle);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(0);
  doc.text("TABLE OF CONTENTS", M_LEFT, y);
  y += 2;

  // Underline
  doc.setDrawColor(0);
  doc.setLineWidth(0.5);
  doc.line(M_LEFT, y, M_LEFT + CONTENT_W, y);
  y += 5;

  doc.setFontSize(FONT_SIZE.tocEntry);

  for (const entry of entries) {
    if (y > PG_H - M_BOTTOM - 5) break; // safety

    if (entry.isGroup) {
      y += 2;
      doc.setFont("helvetica", "bold");
      doc.text(entry.text, M_LEFT, y);
      y += FONT_SIZE.tocEntry * LINE_HEIGHT * 0.352778 + 1;
    } else {
      doc.setFont("helvetica", "normal");
      const textX = M_LEFT + 6;
      const pageStr = String(entry.page);

      // Entry text
      doc.text(entry.text, textX, y);

      // Page number (right-aligned)
      doc.text(pageStr, M_LEFT + CONTENT_W, y, { align: "right" });

      // Dot leaders between text and page number
      const textWidth = doc.getTextWidth(entry.text);
      const pageWidth = doc.getTextWidth(pageStr);
      const dotsStart = textX + textWidth + 1;
      const dotsEnd = M_LEFT + CONTENT_W - pageWidth - 1;
      if (dotsEnd > dotsStart + 2) {
        doc.setTextColor(153);
        const dotWidth = doc.getTextWidth(DOT_CHAR + " ");
        let dx = dotsStart;
        let dots = "";
        while (dx + dotWidth < dotsEnd) {
          dots += ". ";
          dx += dotWidth;
        }
        doc.text(dots, dotsStart, y);
        doc.setTextColor(0);
      }

      y += FONT_SIZE.tocEntry * LINE_HEIGHT * 0.352778 + 0.5;
    }
  }
}

// ── Group heading ───────────────────────────────────────────────

function renderGroupHeading(doc: jsPDF, name: string, y: number): number {
  doc.setFontSize(FONT_SIZE.groupHeading);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(0);
  doc.text(name.toUpperCase(), M_LEFT, y);

  const lineY = y + 1.5;
  doc.setDrawColor(0);
  doc.setLineWidth(0.6);
  doc.line(M_LEFT, lineY, M_LEFT + CONTENT_W, lineY);

  return lineY + 3;
}

// ── Checklist heading ───────────────────────────────────────────

function renderChecklistHeading(doc: jsPDF, name: string, y: number): number {
  y += 3;

  // Gray background strip
  const textH = FONT_SIZE.checklistName * 0.352778;
  const padV = 1.5;
  const h = textH + padV * 2;
  doc.setFillColor(232, 232, 232);
  doc.rect(M_LEFT, y - textH - padV, CONTENT_W, h, "F");

  doc.setFontSize(FONT_SIZE.checklistName);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(0);
  doc.text(name, M_LEFT + 1, y);

  return y + padV + 3;
}

// ── Item rendering ──────────────────────────────────────────────

function renderItem(doc: jsPDF, item: AceItem, y: number): number {
  const indent = item.indent * INDENT_STEP;
  const x = M_LEFT + indent;

  switch (item.type) {
    case "w":
      return renderBannerItem(doc, item, "WARNING: ", x, y);
    case "a":
      return renderBannerItem(doc, item, "CAUTION: ", x, y);
    case "n":
      return renderNoteItem(doc, item, x, y);
    case "t":
      return renderTitleItem(doc, item, x, y);
    case "p":
      return renderPlainItem(doc, item, x, y, indent);
    case "r":
    case "c":
    default:
      return renderChallengeResponseItem(doc, item, x, y, indent);
  }
}

function renderChallengeResponseItem(
  doc: jsPDF,
  item: AceItem,
  x: number,
  y: number,
  _indent: number,
): number {
  const responseText = item.response ?? "";
  const useCheckbox = item.type === "c";
  const displayResponse = useCheckbox && responseText
    ? `\u2610 ${responseText}`
    : useCheckbox
      ? "\u2610"
      : responseText;

  doc.setFontSize(FONT_SIZE.item);
  doc.setTextColor(0);

  if (displayResponse) {
    // Prompt on left
    doc.setFont("helvetica", "normal");
    doc.text(item.prompt, x, y);

    // Response on right (bold)
    doc.setFont("helvetica", "bold");
    const responseWidth = doc.getTextWidth(displayResponse);
    const rightEdge = M_LEFT + CONTENT_W;
    doc.text(displayResponse, rightEdge, y, { align: "right" });

    // Dot leaders
    doc.setFont("helvetica", "normal");
    const promptWidth = doc.getTextWidth(item.prompt);
    const dotsStart = x + promptWidth + 1;
    const dotsEnd = rightEdge - responseWidth - 1;
    if (dotsEnd > dotsStart + 2) {
      doc.setTextColor(153);
      const dotSpaceW = doc.getTextWidth(". ");
      let dots = "";
      let dx = dotsStart;
      while (dx + dotSpaceW < dotsEnd) {
        dots += ". ";
        dx += dotSpaceW;
      }
      if (dots) doc.text(dots, dotsStart, y);
      doc.setTextColor(0);
    }
  } else {
    doc.setFont("helvetica", "normal");
    doc.text(item.prompt, x, y);
  }

  return y + FONT_SIZE.item * LINE_HEIGHT * 0.352778 + 0.3;
}

function renderBannerItem(
  doc: jsPDF,
  item: AceItem,
  prefix: string,
  x: number,
  y: number,
): number {
  doc.setFontSize(FONT_SIZE.item);
  const lineH = FONT_SIZE.item * LINE_HEIGHT * 0.352778;
  const text = prefix + item.prompt;

  // Amber background — with padding so it doesn't overlap adjacent elements
  const padV = 1;
  const textW = Math.min(doc.getTextWidth(text) + 3, CONTENT_W);
  doc.setFillColor(255, 243, 205);
  doc.rect(x, y - lineH - padV + 0.5, textW, lineH + padV * 2 + 0.5, "F");

  doc.setFont("helvetica", "bold");
  doc.setTextColor(0);
  doc.text(text, x + 1, y);

  return y + lineH + padV + 1.5;
}

function renderNoteItem(doc: jsPDF, item: AceItem, x: number, y: number): number {
  doc.setFontSize(FONT_SIZE.item);
  doc.setTextColor(85);

  doc.setFont("helvetica", "bolditalic");
  const prefixW = doc.getTextWidth("NOTE: ");
  doc.text("NOTE: ", x, y);

  doc.setFont("helvetica", "italic");
  doc.text(item.prompt, x + prefixW, y);

  doc.setTextColor(0);
  return y + FONT_SIZE.item * LINE_HEIGHT * 0.352778 + 0.3;
}

function renderTitleItem(doc: jsPDF, item: AceItem, x: number, y: number): number {
  y += 1;
  doc.setFontSize(FONT_SIZE.checklistName);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(0);
  doc.text(item.prompt, x, y);
  return y + FONT_SIZE.checklistName * LINE_HEIGHT * 0.352778 + 0.5;
}

function renderPlainItem(
  doc: jsPDF,
  item: AceItem,
  x: number,
  y: number,
  _indent: number,
): number {
  doc.setFontSize(FONT_SIZE.item);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(0);

  if (item.centered) {
    doc.text(item.prompt, PG_W / 2, y, { align: "center" });
  } else {
    doc.text(item.prompt, x, y);
  }

  return y + FONT_SIZE.item * LINE_HEIGHT * 0.352778 + 0.3;
}

// ── Height estimation (for keep-together logic) ─────────────────

function estimateItemHeight(_doc: jsPDF, item: AceItem): number {
  const baseH = FONT_SIZE.item * LINE_HEIGHT * 0.352778 + 0.3;
  if (item.type === "w" || item.type === "a") return baseH + 1.5;
  if (item.type === "t") return FONT_SIZE.checklistName * LINE_HEIGHT * 0.352778 + 1.5;
  return baseH;
}

function estimateChecklistHeight(doc: jsPDF, cl: AceChecklist): number {
  // Heading height
  let h = FONT_SIZE.checklistName * 0.352778 + 5;
  // Items
  for (const item of cl.items) {
    h += estimateItemHeight(doc, item);
  }
  return h;
}

// ── Footer ──────────────────────────────────────────────────────

function renderFooter(doc: jsPDF, aircraftLabel: string, page: number, _total: number) {
  const y = PG_H - M_BOTTOM + 4;

  // Separator line
  doc.setDrawColor(153);
  doc.setLineWidth(0.15);
  doc.line(M_LEFT, y - 2, M_LEFT + CONTENT_W, y - 2);

  doc.setFontSize(FONT_SIZE.footer);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(102);

  // Left: aircraft label + page number
  const footerText = aircraftLabel ? `${aircraftLabel}  ·  ${page}` : String(page);
  doc.text(footerText, M_LEFT, y);

  // Right: generation credit
  doc.text("ACE Editor", M_LEFT + CONTENT_W, y, { align: "right" });

  doc.setTextColor(0);
}
