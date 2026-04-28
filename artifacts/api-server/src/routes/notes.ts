import { Router, type IRouter, type Request, type Response } from "express";
import { and, desc, eq } from "drizzle-orm";
import { CreateNoteBody, DeleteNoteParams } from "@workspace/api-zod";
import { db, clinicalNotesTable, type ClinicalNote } from "@workspace/db";

const router: IRouter = Router();

function serialize(n: ClinicalNote) {
  return { ...n, createdAt: n.createdAt.toISOString() };
}

router.get("/notes", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const items = await db
    .select()
    .from(clinicalNotesTable)
    .where(eq(clinicalNotesTable.userId, req.user.id))
    .orderBy(desc(clinicalNotesTable.createdAt));
  res.json(items.map(serialize));
});

router.post("/notes", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = CreateNoteBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid note" });
    return;
  }
  const data = parsed.data;
  const [row] = await db
    .insert(clinicalNotesTable)
    .values({
      userId: req.user.id,
      body: data.body,
      author: data.author ?? "patient",
      tag: data.tag ?? null,
    })
    .returning();
  res.status(201).json(serialize(row));
});

router.delete("/notes/:id", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = DeleteNoteParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const result = await db
    .delete(clinicalNotesTable)
    .where(
      and(
        eq(clinicalNotesTable.id, parsed.data.id),
        eq(clinicalNotesTable.userId, req.user.id),
      ),
    )
    .returning({ id: clinicalNotesTable.id });
  if (result.length === 0) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.status(204).end();
});

export default router;
