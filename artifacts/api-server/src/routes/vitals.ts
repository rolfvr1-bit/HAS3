import { Router, type IRouter, type Request, type Response } from "express";
import { and, desc, eq } from "drizzle-orm";
import {
  CreateVitalBody,
  CreateBloodPressureBody,
  ListVitalsQueryParams,
  DeleteVitalParams,
} from "@workspace/api-zod";
import { db, vitalReadingsTable, type VitalReading } from "@workspace/db";
import { computeRecoveryStatus } from "../lib/risk";

const router: IRouter = Router();

function serialize(v: VitalReading) {
  return {
    ...v,
    measuredAt: v.measuredAt.toISOString(),
    createdAt: v.createdAt.toISOString(),
  };
}

router.get("/vitals", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = ListVitalsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid query" });
    return;
  }
  const where = parsed.data.kind
    ? and(
        eq(vitalReadingsTable.userId, req.user.id),
        eq(vitalReadingsTable.kind, parsed.data.kind),
      )
    : eq(vitalReadingsTable.userId, req.user.id);
  const items = await db
    .select()
    .from(vitalReadingsTable)
    .where(where)
    .orderBy(desc(vitalReadingsTable.measuredAt));
  res.json(items.map(serialize));
});

router.post("/vitals", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = CreateVitalBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid vital" });
    return;
  }
  const data = parsed.data;
  const [row] = await db
    .insert(vitalReadingsTable)
    .values({
      userId: req.user.id,
      kind: data.kind,
      value: data.value,
      unit: data.unit,
      measuredAt: new Date(data.measuredAt),
      notes: data.notes ?? null,
    })
    .returning();
  res.status(201).json(serialize(row));
});

router.post("/vitals/blood-pressure", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = CreateBloodPressureBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid blood pressure reading" });
    return;
  }
  const { systolic, diastolic, measuredAt, notes } = parsed.data;
  const userId = req.user.id;
  const at = new Date(measuredAt);

  const result = await db.transaction(async (tx) => {
    const [sys] = await tx
      .insert(vitalReadingsTable)
      .values({
        userId,
        kind: "BP_SYS",
        value: systolic,
        unit: "mmHg",
        measuredAt: at,
        notes: notes ?? null,
      })
      .returning();
    const [dia] = await tx
      .insert(vitalReadingsTable)
      .values({
        userId,
        kind: "BP_DIA",
        value: diastolic,
        unit: "mmHg",
        measuredAt: at,
        notes: notes ?? null,
      })
      .returning();
    return { systolic: sys, diastolic: dia };
  });

  res.status(201).json({
    systolic: serialize(result.systolic),
    diastolic: serialize(result.diastolic),
  });
});

router.delete("/vitals/:id", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = DeleteVitalParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const result = await db
    .delete(vitalReadingsTable)
    .where(
      and(
        eq(vitalReadingsTable.id, parsed.data.id),
        eq(vitalReadingsTable.userId, req.user.id),
      ),
    )
    .returning({ id: vitalReadingsTable.id });
  if (result.length === 0) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.status(204).end();
});

router.get("/vitals/recovery", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const items = await db
    .select()
    .from(vitalReadingsTable)
    .where(eq(vitalReadingsTable.userId, req.user.id));
  res.json(computeRecoveryStatus(items));
});

export default router;
