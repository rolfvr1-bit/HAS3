import { Router, type IRouter, type Request, type Response } from "express";
import { and, desc, eq } from "drizzle-orm";
import { CreateMedicationBody, DeleteMedicationParams } from "@workspace/api-zod";
import { db, medicationsTable, type Medication } from "@workspace/db";

const router: IRouter = Router();

function serialize(m: Medication) {
  return { ...m, createdAt: m.createdAt.toISOString() };
}

router.get("/medications", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const items = await db
    .select()
    .from(medicationsTable)
    .where(eq(medicationsTable.userId, req.user.id))
    .orderBy(desc(medicationsTable.createdAt));
  res.json(items.map(serialize));
});

router.post("/medications", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = CreateMedicationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid medication" });
    return;
  }
  const data = parsed.data;
  const [row] = await db
    .insert(medicationsTable)
    .values({
      userId: req.user.id,
      name: data.name,
      kind: data.kind,
      dose: data.dose ?? null,
      frequency: data.frequency ?? null,
      notes: data.notes ?? null,
      sourceFileId: data.sourceFileId ?? null,
    })
    .returning();
  res.status(201).json(serialize(row));
});

router.delete("/medications/:id", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = DeleteMedicationParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const result = await db
    .delete(medicationsTable)
    .where(
      and(
        eq(medicationsTable.id, parsed.data.id),
        eq(medicationsTable.userId, req.user.id),
      ),
    )
    .returning({ id: medicationsTable.id });
  if (result.length === 0) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.status(204).end();
});

export default router;
