import { Router, type IRouter, type Request, type Response } from "express";
import { eq } from "drizzle-orm";
import {
  db,
  profilesTable,
  biomarkerReadingsTable,
  vitalReadingsTable,
} from "@workspace/db";
import {
  computeBiologicalAge,
  computeLifestyleScore,
  computeStrokeRisk,
  computeVo2Target,
} from "../lib/risk";

const router: IRouter = Router();

async function loadInputs(userId: string) {
  const [profile] = await db
    .select()
    .from(profilesTable)
    .where(eq(profilesTable.userId, userId))
    .limit(1);
  const biomarkers = await db
    .select()
    .from(biomarkerReadingsTable)
    .where(eq(biomarkerReadingsTable.userId, userId));
  const vitals = await db
    .select()
    .from(vitalReadingsTable)
    .where(eq(vitalReadingsTable.userId, userId));
  return { profile: profile ?? null, biomarkers, vitals };
}

router.get("/risk/stroke", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const inputs = await loadInputs(req.user.id);
  res.json(computeStrokeRisk(inputs));
});

router.get("/risk/biological-age", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const inputs = await loadInputs(req.user.id);
  res.json(computeBiologicalAge(inputs));
});

router.get("/risk/vo2-target", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const inputs = await loadInputs(req.user.id);
  res.json(computeVo2Target(inputs));
});

router.get("/risk/lifestyle", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const inputs = await loadInputs(req.user.id);
  res.json(computeLifestyleScore(inputs));
});

export default router;
