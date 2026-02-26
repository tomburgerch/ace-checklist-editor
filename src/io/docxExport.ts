import {
  Document,
  Packer,
  Paragraph,
  Table,
  TableRow,
  TableCell,
  TextRun,
  WidthType,
  AlignmentType,
  HeadingLevel,
  BorderStyle,
  PageBreak,
  convertMillimetersToTwip,
  TableLayoutType,
} from "docx";
import type { AceFile, AceItem } from "../ace/types";

/**
 * Export an AceFile to a DOCX formatted as an A5 booklet.
 * Print-friendly: black text on white, minimal ink.
 */
export async function exportDocx(file: AceFile): Promise<Blob> {
  const sections = file.groups.map((group, gi) => {
    const children: (Paragraph | Table)[] = [];

    // Group heading
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { after: convertMillimetersToTwip(4) },
        children: [
          new TextRun({
            text: group.name,
            bold: true,
            size: 24, // 12pt
            font: "Arial",
          }),
        ],
      }),
    );

    for (const cl of group.checklists) {
      // Checklist name as subheading
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { before: convertMillimetersToTwip(3), after: convertMillimetersToTwip(2) },
          border: {
            bottom: { style: BorderStyle.SINGLE, size: 1, color: "000000" },
          },
          children: [
            new TextRun({
              text: cl.name,
              bold: true,
              size: 20, // 10pt
              font: "Arial",
            }),
          ],
        }),
      );

      if (cl.items.length === 0) continue;

      // Items as a table
      const tableRows = cl.items.map((item) => buildItemRow(item));

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          layout: TableLayoutType.FIXED,
          rows: tableRows,
        }),
      );
    }

    return {
      properties: {
        page: {
          size: {
            width: convertMillimetersToTwip(148), // A5 width
            height: convertMillimetersToTwip(210), // A5 height
          },
          margin: {
            top: convertMillimetersToTwip(15),
            bottom: convertMillimetersToTwip(15),
            left: convertMillimetersToTwip(12),
            right: convertMillimetersToTwip(12),
          },
        },
        ...(gi > 0 ? {} : {}), // first section has no page break before
      },
      children: gi > 0
        ? [new Paragraph({ children: [new PageBreak()] }), ...children]
        : children,
    };
  });

  const doc = new Document({
    sections,
  });

  return await Packer.toBlob(doc);
}

function buildItemRow(item: AceItem): TableRow {
  const noBorder = {
    top: { style: BorderStyle.NONE, size: 0 },
    bottom: { style: BorderStyle.NONE, size: 0 },
    left: { style: BorderStyle.NONE, size: 0 },
    right: { style: BorderStyle.NONE, size: 0 },
  };

  const thinBottomBorder = {
    top: { style: BorderStyle.NONE, size: 0 },
    bottom: { style: BorderStyle.SINGLE, size: 1, color: "CCCCCC" },
    left: { style: BorderStyle.NONE, size: 0 },
    right: { style: BorderStyle.NONE, size: 0 },
  };

  // Type-specific formatting
  let promptPrefix = "";
  let promptBold = false;
  let isFullWidth = false;

  switch (item.type) {
    case "w":
      promptPrefix = "WARNING: ";
      promptBold = true;
      break;
    case "a":
      promptPrefix = "CAUTION: ";
      promptBold = true;
      break;
    case "n":
      promptPrefix = "NOTE: ";
      break;
    case "t":
      promptBold = true;
      isFullWidth = true;
      break;
    case "p":
      isFullWidth = true;
      break;
  }

  if (isFullWidth) {
    // Title or plain text — span full width
    return new TableRow({
      children: [
        new TableCell({
          columnSpan: 2,
          borders: noBorder,
          children: [
            new Paragraph({
              alignment: item.centered ? AlignmentType.CENTER : AlignmentType.LEFT,
              spacing: { before: 40, after: 40 },
              children: [
                new TextRun({
                  text: promptPrefix + item.prompt,
                  bold: promptBold,
                  size: 18, // 9pt
                  font: "Arial",
                }),
              ],
            }),
          ],
        }),
      ],
    });
  }

  // Challenge/response row
  const responseText = item.response ?? "";
  const useCheckbox = item.type === "c";

  return new TableRow({
    children: [
      // Prompt cell (left, ~65% width)
      new TableCell({
        width: { size: 65, type: WidthType.PERCENTAGE },
        borders: thinBottomBorder,
        children: [
          new Paragraph({
            spacing: { before: 30, after: 30 },
            children: [
              new TextRun({
                text: promptPrefix + item.prompt,
                bold: promptBold,
                size: 18, // 9pt
                font: "Arial",
              }),
            ],
          }),
        ],
      }),
      // Response cell (right, ~35% width)
      new TableCell({
        width: { size: 35, type: WidthType.PERCENTAGE },
        borders: thinBottomBorder,
        children: [
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            spacing: { before: 30, after: 30 },
            children: [
              new TextRun({
                text: useCheckbox ? `☐ ${responseText}` : responseText,
                size: 18,
                font: "Arial",
              }),
            ],
          }),
        ],
      }),
    ],
  });
}
