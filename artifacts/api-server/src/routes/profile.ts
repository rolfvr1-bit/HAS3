import { Router, type IRouter, type Request, type Response } from "express";
import { eq } from "drizzle-orm";
import { UpsertProfileBody } from "@workspace/api-zod";
import { db, profilesTable, type Profile } from "@workspace/db";

const router: IRouter = Router();

function serializeProfile(p: Profile) {
  return {
    ...p,
    dateOfBirth: p.dateOfBirth ?? null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

function emptyProfile(userId: string) {
  const now = new Date().toISOString();
  return {
    id: 0,
    userId,
    fullName: null,
    sex: null,
    dateOfBirth: null,
    ageYears: null,
    heightCm: null,
    weightKg: null,
    bodyFatPct: null,
    restingHeartRate: null,
    vo2Max: null,
    systolicBp: null,
    diastolicBp: null,
    smoker: null,
    diabetes: null,
    atrialFibrillation: null,
    priorStroke: null,
    cancerHistory: null,
    familyHistory: null,
    medicalHistory: null,
    allergies: null,
    notes: null,
    alcoholUnitsPerWeek: null,
    exerciseDaysPerWeek: null,
    cardioMinutesPerWeek: null,
    strengthSessionsPerWeek: null,
    stepsPerDay: null,
    sleepHoursPerNight: null,
    sleepScore: null,
    stressLevel: null,
    caffeineCupsPerDay: null,
    mindfulnessMinutesPerWeek: null,
    dietPattern: null,
    lifestyleNotes: null,
    endometriosisDiagnosed: null,
    acneIssues: null,
    excessiveHairGrowth: null,
    scalpHairThinning: null,
    bodyOdorIssues: null,
    excessivePeriodPain: null,
    menorrhagia: null,
    oligomenorrhea: null,
    amenorrhea: null,
    createdAt: now,
    updatedAt: now,
  };
}

router.get("/profile", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const [profile] = await db
    .select()
    .from(profilesTable)
    .where(eq(profilesTable.userId, req.user.id))
    .limit(1);
  if (!profile) {
    res.json(emptyProfile(req.user.id));
    return;
  }
  res.json(serializeProfile(profile));
});

router.put("/profile", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = UpsertProfileBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid profile" });
    return;
  }
  const data = parsed.data;
  const insertData = {
    userId: req.user.id,
    fullName: data.fullName ?? null,
    sex: data.sex ?? null,
    dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth).toISOString().slice(0, 10) : null,
    ageYears: data.ageYears ?? null,
    heightCm: data.heightCm ?? null,
    weightKg: data.weightKg ?? null,
    bodyFatPct: data.bodyFatPct ?? null,
    restingHeartRate: data.restingHeartRate ?? null,
    vo2Max: data.vo2Max ?? null,
    systolicBp: data.systolicBp ?? null,
    diastolicBp: data.diastolicBp ?? null,
    smoker: data.smoker ?? null,
    diabetes: data.diabetes ?? null,
    atrialFibrillation: data.atrialFibrillation ?? null,
    priorStroke: data.priorStroke ?? null,
    cancerHistory: data.cancerHistory ?? null,
    familyHistory: data.familyHistory ?? null,
    medicalHistory: data.medicalHistory ?? null,
    allergies: data.allergies ?? null,
    notes: data.notes ?? null,
    alcoholUnitsPerWeek: data.alcoholUnitsPerWeek ?? null,
    exerciseDaysPerWeek: data.exerciseDaysPerWeek ?? null,
    cardioMinutesPerWeek: data.cardioMinutesPerWeek ?? null,
    strengthSessionsPerWeek: data.strengthSessionsPerWeek ?? null,
    stepsPerDay: data.stepsPerDay ?? null,
    sleepHoursPerNight: data.sleepHoursPerNight ?? null,
    sleepScore: data.sleepScore ?? null,
    stressLevel: data.stressLevel ?? null,
    caffeineCupsPerDay: data.caffeineCupsPerDay ?? null,
    mindfulnessMinutesPerWeek: data.mindfulnessMinutesPerWeek ?? null,
    dietPattern: data.dietPattern ?? null,
    lifestyleNotes: data.lifestyleNotes ?? null,
    // Female-specific reproductive & hormonal flags. We persist these
    // regardless of sex so a sex change does not silently nuke prior
    // answers; the UI gates whether they're shown / collected.
    endometriosisDiagnosed: data.endometriosisDiagnosed ?? null,
    acneIssues: data.acneIssues ?? null,
    excessiveHairGrowth: data.excessiveHairGrowth ?? null,
    scalpHairThinning: data.scalpHairThinning ?? null,
    bodyOdorIssues: data.bodyOdorIssues ?? null,
    excessivePeriodPain: data.excessivePeriodPain ?? null,
    menorrhagia: data.menorrhagia ?? null,
    oligomenorrhea: data.oligomenorrhea ?? null,
    amenorrhea: data.amenorrhea ?? null,
  };
  const [profile] = await db
    .insert(profilesTable)
    .values(insertData)
    .onConflictDoUpdate({
      target: profilesTable.userId,
      set: { ...insertData, updatedAt: new Date() },
    })
    .returning();
  res.json(serializeProfile(profile));
});

export default router;
