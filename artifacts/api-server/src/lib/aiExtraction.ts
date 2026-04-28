import { anthropic } from "@workspace/integrations-anthropic-ai";
import { ObjectStorageService } from "./objectStorage";
import { BIOMARKER_CATALOG } from "./biomarkerCatalog";

const objectStorage = new ObjectStorageService();

const BIOMARKER_CODE_LIST = BIOMARKER_CATALOG.map(
  (e) => `${e.code} (${e.label}, ${e.unit})`,
).join(", ");

interface ExtractedSupplement {
  name: string;
  kind: "MEDICATION" | "SUPPLEMENT";
  dose?: string | null;
  frequency?: string | null;
  notes?: string | null;
}

interface ExtractedBiomarker {
  code: string;
  value: number;
  unit: string;
  measuredAt: string;
  notes?: string | null;
}

export interface ExtractionResult {
  summary: string;
  biomarkers: ExtractedBiomarker[];
  medications: ExtractedSupplement[];
  rawJson: string;
}

async function downloadObjectAsBase64(
  objectPath: string,
): Promise<{ base64: string; contentType: string }> {
  const file = await objectStorage.getObjectEntityFile(objectPath);
  const [contents] = await file.download();
  const [metadata] = await file.getMetadata();
  return {
    base64: contents.toString("base64"),
    contentType: (metadata.contentType as string) || "application/octet-stream",
  };
}

function tryParseJson(text: string): unknown | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : text;
  try {
    return JSON.parse(candidate);
  } catch {
    return null;
  }
}

const SYSTEM_PROMPT = `You are a careful clinical assistant that extracts structured longevity-relevant data from medical files.
You always respond with a single JSON object, no prose, no commentary.
Schema:
{
  "summary": string (3-6 sentence plain-English summary suitable for a doctor),
  "biomarkers": [{"code": string, "value": number, "unit": string, "measuredAt": ISO8601 string, "notes": string|null}],
  "medications": [{"name": string, "kind": "MEDICATION"|"SUPPLEMENT", "dose": string|null, "frequency": string|null, "notes": string|null}]
}
Rules:
- Only emit biomarker codes from this exact list: ${BIOMARKER_CODE_LIST}.
- Convert all biomarker units to the canonical units in the list.
- For supplement labels, set kind to "SUPPLEMENT". For prescription medications, set kind to "MEDICATION".
- If a date is missing, use today's date in ISO format.
- Omit unknown fields with null. Never invent values you cannot read.`;

export async function extractFromFile(
  objectPath: string,
  kind: string,
): Promise<ExtractionResult> {
  const { base64, contentType } = await downloadObjectAsBase64(objectPath);

  const userText =
    kind === "SUPPLEMENT_LABEL"
      ? "Extract the supplement(s) from this label image. Use kind=SUPPLEMENT."
      : kind === "BLOOD_TEST"
        ? "Extract every biomarker value present in this blood-test report. Match each to the allowed code list. Convert units."
        : kind === "SCAN"
          ? "Summarize this medical scan or report and extract any biomarker values or medications mentioned."
          : "Inspect this document and auto-detect what it is. If it appears to be a blood test or lab report, extract every biomarker value from it (matched to the allowed code list, units converted). If it appears to be a supplement bottle, supplement label, or medication packaging, extract every product on it (set kind to SUPPLEMENT for nutraceuticals/vitamins/minerals/herbs, or MEDICATION for prescription drugs). If it is a clinical letter, scan, or mixed report, do BOTH: extract any biomarkers AND any medications/supplements you see. Always populate the summary field with what kind of document this is and what you extracted.";

  const isImage = contentType.startsWith("image/");
  const isPdf = contentType === "application/pdf";

  const sourceBlock: Record<string, unknown> = isImage
    ? {
        type: "image",
        source: { type: "base64", media_type: contentType, data: base64 },
      }
    : isPdf
      ? {
          type: "document",
          source: { type: "base64", media_type: "application/pdf", data: base64 },
        }
      : {
          type: "text",
          text: `(Unsupported binary content type ${contentType}. Try to extract from filename or skip.)`,
        };

  const message = await anthropic.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 8192,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: [
          sourceBlock as never,
          { type: "text", text: userText },
        ],
      },
    ],
  });

  const textBlock = message.content.find((b: { type: string }) => b.type === "text");
  const text = textBlock && textBlock.type === "text" ? textBlock.text : "";
  const parsed = tryParseJson(text);

  const result: ExtractionResult = {
    summary: "",
    biomarkers: [],
    medications: [],
    rawJson: text,
  };
  if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.summary === "string") result.summary = obj.summary;
    if (Array.isArray(obj.biomarkers)) {
      for (const b of obj.biomarkers) {
        if (
          b &&
          typeof b === "object" &&
          typeof (b as Record<string, unknown>).code === "string" &&
          typeof (b as Record<string, unknown>).value === "number" &&
          typeof (b as Record<string, unknown>).unit === "string" &&
          typeof (b as Record<string, unknown>).measuredAt === "string"
        ) {
          const bo = b as Record<string, unknown>;
          result.biomarkers.push({
            code: bo.code as string,
            value: bo.value as number,
            unit: bo.unit as string,
            measuredAt: bo.measuredAt as string,
            notes: (bo.notes as string | null) ?? null,
          });
        }
      }
    }
    if (Array.isArray(obj.medications)) {
      for (const m of obj.medications) {
        if (
          m &&
          typeof m === "object" &&
          typeof (m as Record<string, unknown>).name === "string"
        ) {
          const mo = m as Record<string, unknown>;
          const kindVal = mo.kind === "MEDICATION" ? "MEDICATION" : "SUPPLEMENT";
          result.medications.push({
            name: mo.name as string,
            kind: kindVal,
            dose: (mo.dose as string | null) ?? null,
            frequency: (mo.frequency as string | null) ?? null,
            notes: (mo.notes as string | null) ?? null,
          });
        }
      }
    }
  }
  if (!result.summary) {
    result.summary = "Extraction completed but no structured summary was returned.";
  }
  return result;
}
