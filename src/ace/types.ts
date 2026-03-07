export type AceIndent = number; // 0-9

export type AceHeader = {
  titleLine: string; // usually "GARMIN CHECKLIST PN ..."
  makeAndModel: string;
  aircraftInfo: string;
  manufacturerId: string;
  copyright: string;
};

export type AceItemType =
  | "r" // challenge/response (shows prompt + response)
  | "c" // checkbox (checked)
  | "w" // warning
  | "a" // caution/alert
  | "n" // note
  | "t" // title/subtitle
  | "p"; // plain text (with optional centered flag)

export type AceItem = {
  id: string; // ephemeral, assigned at parse time, never serialized to .ace
  type: AceItemType;
  indent: AceIndent;
  centered?: boolean; // for pC
  prompt: string;
  response?: string; // for r/c? (in samples: c0...~ONb)
  // rawTail keeps any trailing control chars Garmin may embed (rare). We preserve if present.
  rawTail?: string;
};

export type AceChecklist = {
  id: string; // ephemeral, assigned at parse time, never serialized to .ace
  indent: AceIndent;
  name: string;
  items: AceItem[];
};

export type AceGroup = {
  id: string; // ephemeral, assigned at parse time, never serialized to .ace
  indent: AceIndent;
  name: string;
  checklists: AceChecklist[];
};

export type AceFile = {
  prefixBytes: Uint8Array;
  suffixBytes: Uint8Array;
  header: AceHeader;
  groups: AceGroup[];
};

export type AceValidationIssue = {
  level: "error" | "warn";
  path: string;
  message: string;
  code?: AceErrorCode;
  suggestions?: string[];
};

export type AceErrorCode =
  | "MISSING_END_MARKER"
  | "MISSING_GARMIN_HEADER"
  | "HEADER_TOO_SHORT"
  | "MISSING_GROUP_CLOSE"
  | "MISSING_CHECKLIST_CLOSE"
  | "INVALID_ITEM_LINE"
  | "UNKNOWN_ITEM_TYPE"
  | "TOO_LONG"
  | "DISALLOWED_CHARS"
  | "EMPTY_GROUP_NAME"
  | "EMPTY_CHECKLIST_NAME"
  | "EMPTY_PROMPT"
  | "DUPLICATE_GROUP_NAME"
  | "DUPLICATE_CHECKLIST_NAME"
  | "TOO_MANY_GROUPS"
  | "TOO_MANY_CHECKLISTS"
  | "TOO_MANY_ITEMS";

export type AceParseError = {
  code: AceErrorCode;
  message: string;
  line?: number;
  column?: number;
  context?: string;
  suggestions: string[];
};

export type AceParseResult = {
  file: AceFile | null;
  errors: AceParseError[];
  warnings: AceParseError[];
};

export type AceConstraints = {
  // Conservative defaults; we can calibrate once we verify target avionics.
  maxHeaderLineChars: number;
  maxGroupNameChars: number;
  maxChecklistNameChars: number;
  maxPromptChars: number;
  maxResponseChars: number;
  maxGroups: number;
  maxChecklistsPerGroup: number;
  maxItemsPerChecklist: number;
  allowCharsRegex: RegExp; // post-CP1252 decoding validation
};

export const DEFAULT_CONSTRAINTS: AceConstraints = {
  maxHeaderLineChars: 48,
  maxGroupNameChars: 32,
  maxChecklistNameChars: 32,
  maxPromptChars: 48,
  maxResponseChars: 24,
  maxGroups: 20,
  maxChecklistsPerGroup: 30,
  maxItemsPerChecklist: 100,
  // printable ASCII + common punctuation; real limit is CP1252. This regex is just UI validation.
  allowCharsRegex: /^[\t\r\n\x20-\x7E\u00A0-\u00FF]*$/,
};
