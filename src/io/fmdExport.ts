import type { AceFile, AceGroup, AceChecklist, AceItem } from "../ace/types";

// ── ForeFlight .fmd export ──────────────────────────────────────
//
// The .fmd format is AES-128-CBC encrypted JSON.
// Binary layout: [16-byte IV][encrypted JSON payload]
//
// Reverse-engineered from the EFIS Editor project (Apache-2.0):
// https://github.com/rdamazio/efis-editor

const CIPHER_KEY_STR = "81e06e41a93f3848"; // 16-byte hardcoded key

function objectId(): string {
  return crypto.randomUUID().replaceAll("-", "");
}

// ── Item mapping ────────────────────────────────────────────────

type FmdCheckItem = {
  objectId: string;
  title: string;
  detail?: string;
  note?: string;
};

type FmdCommentItem = {
  objectId: string;
  type: "comment";
  title?: string;
  detail?: string;
};

type FmdItem = FmdCheckItem | FmdCommentItem;

function mapItem(item: AceItem): FmdItem {
  switch (item.type) {
    case "r":
    case "c": {
      // Challenge/response → check item
      const result: FmdCheckItem = {
        objectId: objectId(),
        title: item.prompt,
      };
      if (item.response) {
        result.detail = item.response.toUpperCase();
      }
      return result;
    }
    case "w":
      return {
        objectId: objectId(),
        type: "comment" as const,
        detail: `WARNING: ${item.prompt}`,
      };
    case "a":
      return {
        objectId: objectId(),
        type: "comment" as const,
        detail: `CAUTION: ${item.prompt}`,
      };
    case "n":
      return {
        objectId: objectId(),
        type: "comment" as const,
        detail: `NOTE: ${item.prompt}`,
      };
    case "t":
      return {
        objectId: objectId(),
        type: "comment" as const,
        title: item.prompt,
      };
    case "p":
    default:
      return {
        objectId: objectId(),
        type: "comment" as const,
        detail: item.prompt,
      };
  }
}

function mapChecklist(cl: AceChecklist) {
  return {
    objectId: objectId(),
    title: cl.name,
    items: cl.items.map(mapItem),
  };
}

function mapGroupToSubgroup(group: AceGroup) {
  return {
    objectId: objectId(),
    title: group.name,
    items: group.checklists.map(mapChecklist),
  };
}

/**
 * Detect which ForeFlight group type an ACE group should map to,
 * based on the group name.
 */
function detectGroupType(name: string): "normal" | "abnormal" | "emergency" {
  const lower = name.toLowerCase();
  if (lower.includes("emergency") || lower.includes("emerg")) return "emergency";
  if (lower.includes("abnormal")) return "abnormal";
  return "normal";
}

// ── Encryption ──────────────────────────────────────────────────

async function encryptJson(json: string): Promise<Blob> {
  const keyBytes = new TextEncoder().encode(CIPHER_KEY_STR);
  const iv = crypto.getRandomValues(new Uint8Array(16));

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "AES-CBC" },
    false,
    ["encrypt"],
  );

  const jsonBytes = new TextEncoder().encode(json);
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-CBC", iv },
    cryptoKey,
    jsonBytes,
  );

  return new Blob([iv, encrypted], { type: "application/octet-stream" });
}

// ── Public API ──────────────────────────────────────────────────

export async function exportFmd(file: AceFile): Promise<Blob> {
  // Distribute ACE groups into ForeFlight's 3 required group buckets
  const normalSubgroups: ReturnType<typeof mapGroupToSubgroup>[] = [];
  const abnormalSubgroups: ReturnType<typeof mapGroupToSubgroup>[] = [];
  const emergencySubgroups: ReturnType<typeof mapGroupToSubgroup>[] = [];

  for (const group of file.groups) {
    const subgroup = mapGroupToSubgroup(group);
    const type = detectGroupType(group.name);
    if (type === "emergency") emergencySubgroups.push(subgroup);
    else if (type === "abnormal") abnormalSubgroups.push(subgroup);
    else normalSubgroups.push(subgroup);
  }

  const container = {
    type: "checklist",
    payload: {
      objectId: objectId(),
      schemaVersion: "1.0",
      metadata: {
        name: file.header.makeAndModel || "Checklist",
        detail: file.header.aircraftInfo || "",
        tailNumber: "",
      },
      groups: [
        {
          objectId: objectId(),
          groupType: "normal",
          items: normalSubgroups,
        },
        {
          objectId: objectId(),
          groupType: "abnormal",
          items: abnormalSubgroups,
        },
        {
          objectId: objectId(),
          groupType: "emergency",
          items: emergencySubgroups,
        },
      ],
    },
  };

  const json = JSON.stringify(container, null, 2);
  return encryptJson(json);
}
