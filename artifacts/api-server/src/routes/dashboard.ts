import { Router, type IRouter, type Request, type Response } from "express";
import { desc, eq } from "drizzle-orm";
import {
  db,
  profilesTable,
  biomarkerReadingsTable,
  vitalReadingsTable,
  medicalFilesTable,
  medicationsTable,
  clinicalNotesTable,
} from "@workspace/db";
import { findCatalogEntry, classifyZone } from "../lib/biomarkerCatalog";
import {
  computeBiologicalAge,
  computeLifestyleScore,
  computeRecoveryStatus,
  computeStrokeRisk,
} from "../lib/risk";

const router: IRouter = Router();

router.get("/dashboard/summary", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const userId = req.user.id;

  const [profile] = await db
    .select()
    .from(profilesTable)
    .where(eq(profilesTable.userId, userId))
    .limit(1);

  const [biomarkers, vitals, files, meds, notes] = await Promise.all([
    db
      .select()
      .from(biomarkerReadingsTable)
      .where(eq(biomarkerReadingsTable.userId, userId))
      .orderBy(desc(biomarkerReadingsTable.measuredAt)),
    db
      .select()
      .from(vitalReadingsTable)
      .where(eq(vitalReadingsTable.userId, userId)),
    db.select().from(medicalFilesTable).where(eq(medicalFilesTable.userId, userId)),
    db
      .select()
      .from(medicationsTable)
      .where(eq(medicationsTable.userId, userId)),
    db
      .select()
      .from(clinicalNotesTable)
      .where(eq(clinicalNotesTable.userId, userId)),
  ]);

  // Latest per biomarker
  const seen = new Set<string>();
  let green = 0;
  let amber = 0;
  let red = 0;
  const concerns: string[] = [];
  const wins: string[] = [];
  for (const r of biomarkers) {
    if (seen.has(r.code)) continue;
    seen.add(r.code);
    const entry = findCatalogEntry(r.code);
    if (!entry) continue;
    const cls = classifyZone(entry, r.value);
    if (cls.zone === "GREEN") {
      green += 1;
      wins.push(`${entry.label} ${r.value} ${entry.unit} — in target`);
    } else if (cls.zone === "AMBER") {
      amber += 1;
      concerns.push(`${entry.label} ${r.value} ${entry.unit} — borderline`);
    } else {
      red += 1;
      concerns.push(`${entry.label} ${r.value} ${entry.unit} — out of range`);
    }
  }

  const recovery = computeRecoveryStatus(vitals);
  const bioAge = computeBiologicalAge({
    profile: profile ?? null,
    biomarkers,
    vitals,
  });
  const stroke = computeStrokeRisk({
    profile: profile ?? null,
    biomarkers,
    vitals,
  });
  const lifestyle = computeLifestyleScore({
    profile: profile ?? null,
    biomarkers,
    vitals,
  });

  const supplementsCount = meds.filter((m) => m.kind === "SUPPLEMENT").length;
  const medsCount = meds.filter((m) => m.kind === "MEDICATION").length;

  let headline = "Welcome to your longevity command center.";
  if (red > 0) {
    headline = `${red} biomarker${red > 1 ? "s are" : " is"} out of range — focus here first.`;
  } else if (amber > 0) {
    headline = `${green} on target, ${amber} borderline. Keep climbing.`;
  } else if (green > 0) {
    headline = `${green} biomarkers in range. Outstanding work — protect the streak.`;
  }

  res.json({
    counts: {
      biomarkers: seen.size,
      files: files.length,
      medications: medsCount,
      supplements: supplementsCount,
      notes: notes.length,
      green,
      amber,
      red,
    },
    headline,
    topConcerns: concerns.slice(0, 5),
    topWins: wins.slice(0, 5),
    recoveryStatus: recovery.status,
    biologicalAgeDelta: bioAge.delta,
    tenYearStrokeRiskPct: stroke.tenYearPct,
    lifestyleScore: lifestyle.score,
    lifestyleGrade: lifestyle.grade,
    generatedAt: new Date().toISOString(),
  });
});

export default router;
