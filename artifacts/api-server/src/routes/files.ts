import { Router, type IRouter, type Request, type Response } from "express";
import { and, desc, eq } from "drizzle-orm";
import { RegisterFileBody, DeleteFileParams } from "@workspace/api-zod";
import {
  db,
  medicalFilesTable,
  biomarkerReadingsTable,
  medicationsTable,
  type MedicalFile,
} from "@workspace/db";
import { extractFromFile } from "../lib/aiExtraction";
import { findCatalogEntry } from "../lib/biomarkerCatalog";
import { logger } from "../lib/logger";

const router: IRouter = Router();

function serialize(f: MedicalFile) {
  return { ...f, createdAt: f.createdAt.toISOString() };
}

router.get("/files", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const items = await db
    .select()
    .from(medicalFilesTable)
    .where(eq(medicalFilesTable.userId, req.user.id))
    .orderBy(desc(medicalFilesTable.createdAt));
  res.json(items.map(serialize));
});

router.post("/files", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = RegisterFileBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid file metadata" });
    return;
  }
  const data = parsed.data;
  const userId = req.user.id;
  const [row] = await db
    .insert(medicalFilesTable)
    .values({
      userId,
      name: data.name,
      contentType: data.contentType,
      objectPath: data.objectPath,
      kind: data.kind,
      sizeBytes: data.sizeBytes ?? null,
      status: "PROCESSING",
    })
    .returning();

  // Fire-and-forget AI extraction.
  (async () => {
    try {
      const extracted = await extractFromFile(row.objectPath, row.kind);
      await db
        .update(medicalFilesTable)
        .set({
          status: "COMPLETE",
          extractedSummary: extracted.summary,
          extractedJson: extracted.rawJson,
        })
        .where(eq(medicalFilesTable.id, row.id));

      // Persist extracted biomarkers
      for (const b of extracted.biomarkers) {
        if (!findCatalogEntry(b.code)) continue;
        try {
          await db.insert(biomarkerReadingsTable).values({
            userId,
            code: b.code,
            value: b.value,
            unit: b.unit,
            measuredAt: new Date(b.measuredAt),
            sourceFileId: row.id,
            notes: b.notes ?? null,
          });
        } catch (err) {
          logger.warn({ err, biomarker: b }, "Failed to persist extracted biomarker");
        }
      }
      // Persist extracted medications
      for (const m of extracted.medications) {
        try {
          await db.insert(medicationsTable).values({
            userId,
            name: m.name,
            kind: m.kind,
            dose: m.dose ?? null,
            frequency: m.frequency ?? null,
            notes: m.notes ?? null,
            sourceFileId: row.id,
          });
        } catch (err) {
          logger.warn({ err, medication: m }, "Failed to persist extracted medication");
        }
      }
    } catch (err) {
      logger.error({ err, fileId: row.id }, "AI extraction failed");
      await db
        .update(medicalFilesTable)
        .set({
          status: "FAILED",
          errorMessage:
            err instanceof Error ? err.message : "Extraction failed",
        })
        .where(eq(medicalFilesTable.id, row.id));
    }
  })();

  res.status(201).json(serialize(row));
});

router.delete("/files/:id", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = DeleteFileParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const result = await db
    .delete(medicalFilesTable)
    .where(
      and(
        eq(medicalFilesTable.id, parsed.data.id),
        eq(medicalFilesTable.userId, req.user.id),
      ),
    )
    .returning({ id: medicalFilesTable.id });
  if (result.length === 0) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.status(204).end();
});

export default router;
