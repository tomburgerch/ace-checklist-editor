import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  AlignmentType,
  BorderStyle,
  PageBreak,
  convertMillimetersToTwip,
  Tab,
  TabStopType,
  LeaderType,
  Header,
  Footer,
  PageNumber,
  ShadingType,
} from "docx";
import type { AceFile, AceItem } from "../ace/types";

// ── Layout constants ────────────────────────────────────────────
const PAGE = {
  // A5 portrait
  width: convertMillimetersToTwip(148),
  height: convertMillimetersToTwip(210),
  margin: {
    top: convertMillimetersToTwip(12),
    bottom: convertMillimetersToTwip(12),
    left: convertMillimetersToTwip(10),
    right: convertMillimetersToTwip(10),
  },
};

// Content width in twips: 148 - 10 - 10 = 128mm
const CONTENT_WIDTH_TWIP = convertMillimetersToTwip(128);
// Indent step per indent level (approx 4mm)
const INDENT_STEP = convertMillimetersToTwip(4);

const FONT = "Arial Narrow";
const FONT_SIZE = {
  groupHeading: 24,   // 12pt (half-points)
  checklistName: 20,  // 10pt
  item: 17,           // 8.5pt — compact but readable on A5
  footer: 14,         // 7pt
};

// ── Public API ──────────────────────────────────────────────────

/**
 * Export an AceFile to a DOCX formatted as a compact A5 booklet.
 *
 * Design goals:
 * - Dot leaders between challenge and response for easy scanning
 * - Clear visual hierarchy: group → checklist → items
 * - Compact but readable on A5 paper (cockpit kneeboard)
 * - Page numbers and aircraft ID in footer
 * - Indent levels visualised via left margin
 * - Special styling for warnings, cautions, notes
 * - No tables — uses tab stops for prompt/response alignment
 */
export async function exportDocx(file: AceFile): Promise<Blob> {
  const aircraftLabel = [file.header.makeAndModel, file.header.aircraftInfo]
    .filter(Boolean)
    .join(" — ");

  // Build a shared footer
  const pageFooter = new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 0 },
        border: {
          top: { style: BorderStyle.SINGLE, size: 1, color: "999999" },
        },
        children: [
          new TextRun({
            text: aircraftLabel ? `${aircraftLabel}  ·  ` : "",
            size: FONT_SIZE.footer,
            font: FONT,
            color: "666666",
          }),
          new TextRun({
            children: [PageNumber.CURRENT],
            size: FONT_SIZE.footer,
            font: FONT,
            color: "666666",
          }),
        ],
      }),
    ],
  });

  const sections = file.groups.map((group, gi) => {
    const children: Paragraph[] = [];

    // ── Group heading ─────────────────────────────────────────
    if (gi > 0) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }

    children.push(
      new Paragraph({
        spacing: { after: convertMillimetersToTwip(2) },
        border: {
          bottom: { style: BorderStyle.SINGLE, size: 6, color: "000000" },
        },
        children: [
          new TextRun({
            text: group.name.toUpperCase(),
            bold: true,
            size: FONT_SIZE.groupHeading,
            font: FONT,
          }),
        ],
      }),
    );

    // ── Checklists ────────────────────────────────────────────
    for (const cl of group.checklists) {
      // Checklist name — bold, shaded background strip
      children.push(
        new Paragraph({
          spacing: {
            before: convertMillimetersToTwip(3),
            after: convertMillimetersToTwip(1),
          },
          shading: {
            type: ShadingType.CLEAR,
            color: "auto",
            fill: "E8E8E8",
          },
          children: [
            new TextRun({
              text: cl.name,
              bold: true,
              size: FONT_SIZE.checklistName,
              font: FONT,
            }),
          ],
        }),
      );

      // Items
      for (const item of cl.items) {
        children.push(buildItemParagraph(item));
      }
    }

    return {
      properties: {
        page: {
          size: { width: PAGE.width, height: PAGE.height },
          margin: PAGE.margin,
        },
      },
      headers: { default: new Header({ children: [] }) },
      footers: { default: pageFooter },
      children,
    };
  });

  const doc = new Document({ sections });
  return await Packer.toBlob(doc);
}

// ── Item rendering ──────────────────────────────────────────────

function buildItemParagraph(item: AceItem): Paragraph {
  const indent = item.indent * INDENT_STEP;

  switch (item.type) {
    case "w":
      return buildBannerItem(item, "WARNING: ", indent);
    case "a":
      return buildBannerItem(item, "CAUTION: ", indent);
    case "n":
      return buildNoteItem(item, indent);
    case "t":
      return buildTitleItem(item, indent);
    case "p":
      return buildPlainItem(item, indent);
    case "r":
    case "c":
    default:
      return buildChallengeResponseItem(item, indent);
  }
}

/**
 * Challenge / Response item with dot leaders:
 *   Parking Brake ................. SET
 */
function buildChallengeResponseItem(item: AceItem, indent: number): Paragraph {
  const responseText = item.response ?? "";
  const useCheckbox = item.type === "c";
  const displayResponse = useCheckbox && responseText
    ? `\u2610 ${responseText}`   // ☐
    : useCheckbox
      ? "\u2610"
      : responseText;

  // If there's a response, use tab stop with dot leaders
  if (displayResponse) {
    return new Paragraph({
      spacing: { before: 20, after: 20 },
      indent: { left: indent },
      tabStops: [
        {
          type: TabStopType.RIGHT,
          position: CONTENT_WIDTH_TWIP - indent,
          leader: LeaderType.DOT,
        },
      ],
      children: [
        new TextRun({
          text: item.prompt,
          size: FONT_SIZE.item,
          font: FONT,
        }),
        new TextRun({
          children: [new Tab()],
          size: FONT_SIZE.item,
          font: FONT,
        }),
        new TextRun({
          text: displayResponse,
          bold: true,
          size: FONT_SIZE.item,
          font: FONT,
        }),
      ],
    });
  }

  // No response — just the prompt
  return new Paragraph({
    spacing: { before: 20, after: 20 },
    indent: { left: indent },
    children: [
      new TextRun({
        text: item.prompt,
        size: FONT_SIZE.item,
        font: FONT,
      }),
    ],
  });
}

/**
 * WARNING / CAUTION banner — bold with light shading, stands out.
 */
function buildBannerItem(item: AceItem, prefix: string, indent: number): Paragraph {
  return new Paragraph({
    spacing: { before: 40, after: 40 },
    indent: { left: indent },
    shading: {
      type: ShadingType.CLEAR,
      color: "auto",
      fill: "FFF3CD", // light amber
    },
    children: [
      new TextRun({
        text: prefix,
        bold: true,
        size: FONT_SIZE.item,
        font: FONT,
      }),
      new TextRun({
        text: item.prompt,
        bold: true,
        size: FONT_SIZE.item,
        font: FONT,
      }),
    ],
  });
}

/**
 * NOTE item — italic prefix, normal text.
 */
function buildNoteItem(item: AceItem, indent: number): Paragraph {
  return new Paragraph({
    spacing: { before: 20, after: 20 },
    indent: { left: indent },
    children: [
      new TextRun({
        text: "NOTE: ",
        italics: true,
        bold: true,
        size: FONT_SIZE.item,
        font: FONT,
        color: "555555",
      }),
      new TextRun({
        text: item.prompt,
        italics: true,
        size: FONT_SIZE.item,
        font: FONT,
        color: "555555",
      }),
    ],
  });
}

/**
 * Title item — bold, slightly larger, acts as sub-section header.
 */
function buildTitleItem(item: AceItem, indent: number): Paragraph {
  return new Paragraph({
    spacing: { before: 60, after: 20 },
    indent: { left: indent },
    children: [
      new TextRun({
        text: item.prompt,
        bold: true,
        size: FONT_SIZE.checklistName,
        font: FONT,
      }),
    ],
  });
}

/**
 * Plain text item — normal weight, optionally centered.
 */
function buildPlainItem(item: AceItem, indent: number): Paragraph {
  return new Paragraph({
    spacing: { before: 20, after: 20 },
    alignment: item.centered ? AlignmentType.CENTER : AlignmentType.LEFT,
    indent: item.centered ? undefined : { left: indent },
    children: [
      new TextRun({
        text: item.prompt,
        size: FONT_SIZE.item,
        font: FONT,
      }),
    ],
  });
}
