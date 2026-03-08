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
  coverTitle: 36,     // 18pt
  coverSubtitle: 24,  // 12pt
  coverDetail: 18,    // 9pt
  tocTitle: 28,       // 14pt
  tocEntry: 18,       // 9pt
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
 * - Cover page with file info
 * - Table of contents with page numbers
 * - Dot leaders between challenge and response for easy scanning
 * - Clear visual hierarchy: group → checklist → items
 * - Compact but readable on A5 paper (cockpit kneeboard)
 * - Page numbers and aircraft ID in footer
 * - Indent levels visualised via left margin
 * - Special styling for warnings, cautions, notes
 * - Checklists kept together (not split across pages)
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

  const emptyFooter = new Footer({ children: [new Paragraph("")] });

  // ── Cover page section ──────────────────────────────────────
  const coverSection = buildCoverSection(file, emptyFooter);

  // ── TOC section ─────────────────────────────────────────────
  const tocSection = buildTocSection(file, pageFooter);

  // ── Content sections (one per group) ────────────────────────
  const contentSections = file.groups.map((group, gi) => {
    const children: Paragraph[] = [];

    // Page break before all groups except the first
    if (gi > 0) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }

    // ── Group heading ─────────────────────────────────────────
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
      // keepNext + keepLines prevents splitting checklist header from its items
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
          keepNext: true,
          keepLines: true,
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

      // Items — all marked keepNext except the last one
      const items = cl.items;
      for (let i = 0; i < items.length; i++) {
        const isLast = i === items.length - 1;
        children.push(buildItemParagraph(items[i], !isLast));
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

  const doc = new Document({
    sections: [coverSection, tocSection, ...contentSections],
  });
  return await Packer.toBlob(doc);
}

// ── Cover page ──────────────────────────────────────────────────

function buildCoverSection(file: AceFile, footer: Footer) {
  const children: Paragraph[] = [];

  // Vertical spacing at top
  for (let i = 0; i < 6; i++) {
    children.push(new Paragraph({ spacing: { after: 200 }, children: [] }));
  }

  // Title
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: "AIRCRAFT CHECKLISTS",
          bold: true,
          size: FONT_SIZE.coverTitle,
          font: FONT,
        }),
      ],
    }),
  );

  // Separator line
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 100, after: 100 },
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 2, color: "999999" },
      },
      children: [],
    }),
  );

  // Make & model
  if (file.header.makeAndModel) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 100 },
        children: [
          new TextRun({
            text: file.header.makeAndModel,
            bold: true,
            size: FONT_SIZE.coverSubtitle,
            font: FONT,
          }),
        ],
      }),
    );
  }

  // Aircraft info (registration)
  if (file.header.aircraftInfo) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 200 },
        children: [
          new TextRun({
            text: file.header.aircraftInfo,
            size: FONT_SIZE.coverSubtitle,
            font: FONT,
            color: "444444",
          }),
        ],
      }),
    );
  }

  // Spacer
  children.push(new Paragraph({ spacing: { after: 400 }, children: [] }));

  // Groups summary
  const groupNames = file.groups.map((g) => g.name).join("  ·  ");
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 100 },
      children: [
        new TextRun({
          text: groupNames,
          size: FONT_SIZE.coverDetail,
          font: FONT,
          color: "666666",
        }),
      ],
    }),
  );

  // Checklist count
  const totalChecklists = file.groups.reduce((sum, g) => sum + g.checklists.length, 0);
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 100 },
      children: [
        new TextRun({
          text: `${totalChecklists} checklists · ${file.groups.length} groups`,
          size: FONT_SIZE.coverDetail,
          font: FONT,
          color: "888888",
        }),
      ],
    }),
  );

  // Bottom info
  for (let i = 0; i < 6; i++) {
    children.push(new Paragraph({ spacing: { after: 200 }, children: [] }));
  }

  if (file.header.manufacturerId) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({
            text: file.header.manufacturerId,
            size: FONT_SIZE.coverDetail,
            font: FONT,
            color: "888888",
          }),
        ],
      }),
    );
  }

  if (file.header.copyright) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({
            text: file.header.copyright,
            size: FONT_SIZE.coverDetail,
            font: FONT,
            color: "888888",
          }),
        ],
      }),
    );
  }

  return {
    properties: {
      page: {
        size: { width: PAGE.width, height: PAGE.height },
        margin: PAGE.margin,
        pageNumbers: { start: 0 },
      },
    },
    headers: { default: new Header({ children: [] }) },
    footers: { default: footer },
    children,
  };
}

// ── Table of Contents ────────────────────────────────────────────

function buildTocSection(file: AceFile, footer: Footer) {
  const children: Paragraph[] = [];

  // TOC Title
  children.push(
    new Paragraph({
      spacing: { after: convertMillimetersToTwip(4) },
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 4, color: "000000" },
      },
      children: [
        new TextRun({
          text: "TABLE OF CONTENTS",
          bold: true,
          size: FONT_SIZE.tocTitle,
          font: FONT,
        }),
      ],
    }),
  );

  // Build TOC entries — group names and their checklists
  for (const group of file.groups) {
    // Group entry (bold)
    children.push(
      new Paragraph({
        spacing: {
          before: convertMillimetersToTwip(2),
          after: convertMillimetersToTwip(1),
        },
        children: [
          new TextRun({
            text: group.name.toUpperCase(),
            bold: true,
            size: FONT_SIZE.tocEntry,
            font: FONT,
          }),
        ],
      }),
    );

    // Checklist entries (indented, with dot leaders)
    for (const cl of group.checklists) {
      children.push(
        new Paragraph({
          spacing: { before: 20, after: 20 },
          indent: { left: convertMillimetersToTwip(6) },
          tabStops: [
            {
              type: TabStopType.RIGHT,
              position: CONTENT_WIDTH_TWIP - convertMillimetersToTwip(6),
              leader: LeaderType.DOT,
            },
          ],
          children: [
            new TextRun({
              text: cl.name,
              size: FONT_SIZE.tocEntry,
              font: FONT,
            }),
            // Tab to right-aligned stop (page numbers filled in by Word)
            new TextRun({
              children: [new Tab()],
              size: FONT_SIZE.tocEntry,
              font: FONT,
            }),
          ],
        }),
      );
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
    footers: { default: footer },
    children,
  };
}

// ── Item rendering ──────────────────────────────────────────────

function buildItemParagraph(item: AceItem, keepNext: boolean): Paragraph {
  const indent = item.indent * INDENT_STEP;

  switch (item.type) {
    case "w":
      return buildBannerItem(item, "WARNING: ", indent, keepNext);
    case "a":
      return buildBannerItem(item, "CAUTION: ", indent, keepNext);
    case "n":
      return buildNoteItem(item, indent, keepNext);
    case "t":
      return buildTitleItem(item, indent, keepNext);
    case "p":
      return buildPlainItem(item, indent, keepNext);
    case "r":
    case "c":
    default:
      return buildChallengeResponseItem(item, indent, keepNext);
  }
}

/**
 * Challenge / Response item with dot leaders:
 *   Parking Brake ................. SET
 */
function buildChallengeResponseItem(item: AceItem, indent: number, keepNext: boolean): Paragraph {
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
      keepNext,
      keepLines: true,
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
    keepNext,
    keepLines: true,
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
function buildBannerItem(item: AceItem, prefix: string, indent: number, keepNext: boolean): Paragraph {
  return new Paragraph({
    spacing: { before: 40, after: 40 },
    indent: { left: indent },
    keepNext,
    keepLines: true,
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
function buildNoteItem(item: AceItem, indent: number, keepNext: boolean): Paragraph {
  return new Paragraph({
    spacing: { before: 20, after: 20 },
    indent: { left: indent },
    keepNext,
    keepLines: true,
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
function buildTitleItem(item: AceItem, indent: number, keepNext: boolean): Paragraph {
  return new Paragraph({
    spacing: { before: 60, after: 20 },
    indent: { left: indent },
    keepNext,
    keepLines: true,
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
function buildPlainItem(item: AceItem, indent: number, keepNext: boolean): Paragraph {
  return new Paragraph({
    spacing: { before: 20, after: 20 },
    alignment: item.centered ? AlignmentType.CENTER : AlignmentType.LEFT,
    indent: item.centered ? undefined : { left: indent },
    keepNext,
    keepLines: true,
    children: [
      new TextRun({
        text: item.prompt,
        size: FONT_SIZE.item,
        font: FONT,
      }),
    ],
  });
}
