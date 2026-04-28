import { Router, type IRouter, type Request, type Response } from "express";
import { and, desc, eq } from "drizzle-orm";
import {
  CreateBiomarkerReadingBody,
  ListBiomarkerReadingsQueryParams,
  DeleteBiomarkerReadingParams,
} from "@workspace/api-zod";
import {
  db,
  biomarkerReadingsTable,
  type BiomarkerReading,
} from "@workspace/db";
import {
  BIOMARKER_CATALOG,
  classifyZone,
  findCatalogEntry,
} from "../lib/biomarkerCatalog";

const router: IRouter = Router();

function serialize(r: BiomarkerReading) {
  return {
    ...r,
    measuredAt: r.measuredAt.toISOString(),
    createdAt: r.createdAt.toISOString(),
  };
}

router.get("/biomarkers/catalog", (_req, res) => {
  res.json(BIOMARKER_CATALOG);
});

router.get("/biomarkers/readings", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = ListBiomarkerReadingsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid query" });
    return;
  }
  const where = parsed.data.code
    ? and(
        eq(biomarkerReadingsTable.userId, req.user.id),
        eq(biomarkerReadingsTable.code, parsed.data.code),
      )
    : eq(biomarkerReadingsTable.userId, req.user.id);
  const items = await db
    .select()
    .from(biomarkerReadingsTable)
    .where(where)
    .orderBy(desc(biomarkerReadingsTable.measuredAt));
  res.json(items.map(serialize));
});

router.post("/biomarkers/readings", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = CreateBiomarkerReadingBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid reading" });
    return;
  }
  const data = parsed.data;
  const [row] = await db
    .insert(biomarkerReadingsTable)
    .values({
      userId: req.user.id,
      code: data.code,
      value: data.value,
      unit: data.unit,
      measuredAt: new Date(data.measuredAt),
      sourceFileId: data.sourceFileId ?? null,
      notes: data.notes ?? null,
    })
    .returning();
  res.status(201).json(serialize(row));
});

router.delete(
  "/biomarkers/readings/:id",
  async (req: Request, res: Response) => {
    if (!req.isAuthenticated()) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const parsed = DeleteBiomarkerReadingParams.safeParse(req.params);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    const result = await db
      .delete(biomarkerReadingsTable)
      .where(
        and(
          eq(biomarkerReadingsTable.id, parsed.data.id),
          eq(biomarkerReadingsTable.userId, req.user.id),
        ),
      )
      .returning({ id: biomarkerReadingsTable.id });
    if (result.length === 0) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.status(204).end();
  },
);

router.get("/biomarkers/latest", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const all = await db
    .select()
    .from(biomarkerReadingsTable)
    .where(eq(biomarkerReadingsTable.userId, req.user.id))
    .orderBy(desc(biomarkerReadingsTable.measuredAt));

  const grouped = new Map<string, BiomarkerReading[]>();
  for (const r of all) {
    const arr = grouped.get(r.code) ?? [];
    arr.push(r);
    grouped.set(r.code, arr);
  }

  const out = [];
  for (const [code, readings] of grouped) {
    const entry = findCatalogEntry(code);
    if (!entry) continue;
    const latest = readings[0];
    const prior = readings[1] ?? null;
    const cls = classifyZone(entry, latest.value);
    const deltaPct = prior
      ? Math.round(((latest.value - prior.value) / Math.max(Math.abs(prior.value), 1e-6)) * 1000) / 10
      : null;
    out.push({
      code: entry.code,
      label: entry.label,
      unit: entry.unit,
      category: entry.category,
      value: latest.value,
      measuredAt: latest.measuredAt.toISOString(),
      zone: cls.zone,
      greenMin: cls.greenMin,
      greenMax: cls.greenMax,
      amberMin: cls.amberMin,
      amberMax: cls.amberMax,
      priorValue: prior?.value ?? null,
      priorMeasuredAt: prior?.measuredAt.toISOString() ?? null,
      deltaPct,
    });
  }
  res.json(out);
});

router.get("/biomarkers/triggers", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const all = await db
    .select()
    .from(biomarkerReadingsTable)
    .where(eq(biomarkerReadingsTable.userId, req.user.id))
    .orderBy(desc(biomarkerReadingsTable.measuredAt));

  const seen = new Set<string>();
  const triggers = [];
  for (const r of all) {
    if (seen.has(r.code)) continue;
    seen.add(r.code);
    const entry = findCatalogEntry(r.code);
    if (!entry) continue;
    const cls = classifyZone(entry, r.value);
    if (cls.zone === "GREEN") continue;
    triggers.push({
      code: entry.code,
      label: entry.label,
      zone: cls.zone,
      value: r.value,
      unit: r.unit,
      message: entry.triggerRule,
      severity: cls.zone === "RED" ? "urgent" : "warn",
    });
  }
  res.json(triggers);
});

export default router;
