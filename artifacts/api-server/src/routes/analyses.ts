import { Router, type IRouter, type Request, type Response } from "express";
import { and, desc, eq } from "drizzle-orm";
import {
  GenerateAnalysisBody,
  ListAnalysesQueryParams,
  GetAnalysisParams,
  DeleteAnalysisParams,
  GetLatestAnalysisQueryParams,
} from "@workspace/api-zod";
import {
  db,
  analysesTable,
  profilesTable,
  biomarkerReadingsTable,
  vitalReadingsTable,
  medicationsTable,
  clinicalNotesTable,
  medicalFilesTable,
  type Analysis,
} from "@workspace/db";
import { anthropic } from "@workspace/integrations-anthropic-ai";
import { findCatalogEntry, classifyZone } from "../lib/biomarkerCatalog";
import {
  computeBiologicalAge,
  computeLifestyleScore,
  computeRecoveryStatus,
  computeStrokeRisk,
  computeVo2Target,
} from "../lib/risk";

const router: IRouter = Router();

function serialize(a: Analysis) {
  return { ...a, createdAt: a.createdAt.toISOString() };
}

const MODEL = "claude-sonnet-4-6";

const DOSSIER_SYSTEM = `You are a senior preventive-medicine and longevity specialist co-writing a top-tier Clinical Longevity Dossier for a patient who will share it with their primary care doctor. Your tone is calm, evidence-based, never alarmist. You always cite sources inline using parenthetical short references (e.g. "(ACC/AHA 2024)", "(Levine PhenoAge, Aging 2018)"). Use strict Markdown. Use H1 for the document title and H2 for section headers. The dossier MUST include ALL of these sections, in this order:
1. Title and Patient Snapshot (include blood pressure if available, plus a one-line lifestyle posture summary)
2. Headline Findings (3-5 bullets — at least one MUST address lifestyle if a Lifestyle Score is present)
3. Biomarker Review (group by category — lipids, glycemic, inflammation, hepatic, renal, thyroid, hematology, metabolic). For each marker present, give the value, the zone, the target, the rationale, and the action.
4. Vitals & Blood Pressure (current SBP/DBP, classification per ACC/AHA 2017, modifiable contributors, and any concerning trend)
5. Stroke Risk (10-year and 20-year, drivers, modifiable impact — explicitly call out lifestyle drivers when present, brain MRI / cognition strategy if appropriate)
6. Biological Age (PhenoAge value vs chronological, what drives the delta, how lifestyle shifts could bend the curve)
7. Lifestyle Audit (use the lifestyleScore: overall score, per-domain breakdown for movement, sleep, alcohol, smoking, stress, diet; cite the highest-leverage levers)
8. VO2 Max Strategy (current, age-band percentile, 1y target, 5y target, weekly Zone-2 minutes, weekly VO2 interval minutes)
9. Body Composition and Resistance Training
10. RHR, HRV, and Sleep Recovery Strategy (incorporate sleep hours and sleep score; rule out OSA if relevant)
11. Brain MRI and Cognition Strategy (when to consider MRI/MRA, baseline neurocognitive testing, hearing protection, sleep apnea screening)
12. Medication Review (current meds, drug-drug or drug-supplement concerns)
13. Supplement Review (current supplements, evidence grade for each)
14. Recommended Blood Test Panel and Cadence (next 6 months and next 12 months)
15. Concrete 90-Day Action Plan (numbered, specific, and humane — include lifestyle changes alongside clinical actions)
16. References (compact, alphabetical, real)
End the dossier with a clinical decision-support disclaimer: "This dossier is for educational purposes and clinical decision support only. It does not constitute medical advice and is not a substitute for evaluation by a licensed clinician. Discuss all findings with your doctor before acting on them."`;

const DOCTOR_SUMMARY_SYSTEM = `You are writing a one-page A4 doctor-facing summary that a primary care doctor will read in under 60 seconds. Use STRICT Markdown. Output MUST fit on a single A4 page when rendered. Be terse. Use these sections in order:
- # Patient Summary (one line: name, age, sex, date)
- ## Vitals (compact list including BP, RHR, HRV, sleep hours, weight, BMI if available)
- ## Lifestyle Snapshot (one compact line: lifestyle score, top 1-2 modifiable domains, alcohol, exercise, sleep, smoking)
- ## Biomarker Zones (compact table: marker, value+unit, zone, target)
- ## Active Triggers (bullet list of any RED/AMBER markers with the recommended action — keep brief)
- ## Top Concerns (max 3 bullets)
- ## Current Medications and Supplements (compact list)
- ## Risk Snapshot (Biological age delta, 10-year stroke risk, recovery status, lifestyle grade)
- ## Doctor's Recommended Actions (max 5 bullets, concrete and short — include 1-2 lifestyle actions)
End with the disclaimer: "For educational/clinical decision support only. Discuss before acting."`;

router.get("/analyses", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = ListAnalysesQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid query" });
    return;
  }
  const where = parsed.data.kind
    ? and(
        eq(analysesTable.userId, req.user.id),
        eq(analysesTable.kind, parsed.data.kind),
      )
    : eq(analysesTable.userId, req.user.id);
  const items = await db
    .select()
    .from(analysesTable)
    .where(where)
    .orderBy(desc(analysesTable.createdAt));
  res.json(items.map(serialize));
});

router.get("/analyses/latest", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = GetLatestAnalysisQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid query" });
    return;
  }
  const [item] = await db
    .select()
    .from(analysesTable)
    .where(
      and(
        eq(analysesTable.userId, req.user.id),
        eq(analysesTable.kind, parsed.data.kind),
      ),
    )
    .orderBy(desc(analysesTable.createdAt))
    .limit(1);
  res.json(item ? serialize(item) : null);
});

router.get("/analyses/:id", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = GetAnalysisParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const [item] = await db
    .select()
    .from(analysesTable)
    .where(
      and(
        eq(analysesTable.id, parsed.data.id),
        eq(analysesTable.userId, req.user.id),
      ),
    )
    .limit(1);
  if (!item) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json(serialize(item));
});

router.delete("/analyses/:id", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = DeleteAnalysisParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const result = await db
    .delete(analysesTable)
    .where(
      and(
        eq(analysesTable.id, parsed.data.id),
        eq(analysesTable.userId, req.user.id),
      ),
    )
    .returning({ id: analysesTable.id });
  if (result.length === 0) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.status(204).end();
});

router.post("/analyses", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = GenerateAnalysisBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request" });
    return;
  }
  const userId = req.user.id;
  const kind = parsed.data.kind;
  const focus = parsed.data.focus;

  // Build snapshot
  const [profile] = await db
    .select()
    .from(profilesTable)
    .where(eq(profilesTable.userId, userId))
    .limit(1);
  const [biomarkers, vitals, meds, notes, files] = await Promise.all([
    db
      .select()
      .from(biomarkerReadingsTable)
      .where(eq(biomarkerReadingsTable.userId, userId))
      .orderBy(desc(biomarkerReadingsTable.measuredAt)),
    db
      .select()
      .from(vitalReadingsTable)
      .where(eq(vitalReadingsTable.userId, userId)),
    db
      .select()
      .from(medicationsTable)
      .where(eq(medicationsTable.userId, userId)),
    db
      .select()
      .from(clinicalNotesTable)
      .where(eq(clinicalNotesTable.userId, userId)),
    db
      .select()
      .from(medicalFilesTable)
      .where(eq(medicalFilesTable.userId, userId)),
  ]);

  const seen = new Set<string>();
  const latest: {
    code: string;
    label: string;
    value: number;
    unit: string;
    measuredAt: string;
    zone: string;
  }[] = [];
  for (const r of biomarkers) {
    if (seen.has(r.code)) continue;
    seen.add(r.code);
    const entry = findCatalogEntry(r.code);
    if (!entry) continue;
    const cls = classifyZone(entry, r.value);
    latest.push({
      code: r.code,
      label: entry.label,
      value: r.value,
      unit: r.unit,
      measuredAt: r.measuredAt.toISOString(),
      zone: cls.zone,
    });
  }

  const inputs = { profile: profile ?? null, biomarkers, vitals };
  const recovery = computeRecoveryStatus(vitals);
  const bioAge = computeBiologicalAge(inputs);
  const stroke = computeStrokeRisk(inputs);
  const vo2 = computeVo2Target(inputs);
  const lifestyleScore = computeLifestyleScore(inputs);

  const snapshot = {
    profile: profile ?? null,
    latestBiomarkers: latest,
    vitals: vitals.map((v) => ({
      kind: v.kind,
      value: v.value,
      unit: v.unit,
      measuredAt: v.measuredAt.toISOString(),
    })),
    medications: meds.map((m) => ({
      name: m.name,
      kind: m.kind,
      dose: m.dose,
      frequency: m.frequency,
    })),
    notes: notes.map((n) => ({ body: n.body, tag: n.tag, author: n.author })),
    files: files.map((f) => ({
      name: f.name,
      kind: f.kind,
      summary: f.extractedSummary,
    })),
    bioAge,
    stroke,
    recovery,
    vo2,
    lifestyleScore,
    generatedAt: new Date().toISOString(),
  };

  const userPrompt = `Patient longevity snapshot (JSON):\n\n\`\`\`json\n${JSON.stringify(
    snapshot,
    null,
    2,
  )}\n\`\`\`\n\n${focus ? `Special focus from the patient: ${focus}\n\n` : ""}Generate the document now.`;

  let markdown = "";
  try {
    const message = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 8192,
      system: kind === "DOCTOR_SUMMARY" ? DOCTOR_SUMMARY_SYSTEM : DOSSIER_SYSTEM,
      messages: [{ role: "user", content: userPrompt }],
    });
    const block = message.content.find((b: { type: string }) => b.type === "text");
    if (block && block.type === "text") {
      markdown = block.text;
    }
  } catch (err) {
    req.log.error({ err }, "Analysis generation failed");
    res.status(502).json({ error: "AI generation failed" });
    return;
  }

  if (!markdown) {
    res.status(502).json({ error: "AI generation returned empty content" });
    return;
  }

  const title =
    kind === "DOCTOR_SUMMARY"
      ? `Doctor Summary — ${new Date().toLocaleDateString()}`
      : `Clinical Longevity Dossier — ${new Date().toLocaleDateString()}`;

  const [row] = await db
    .insert(analysesTable)
    .values({
      userId,
      kind,
      title,
      markdown,
      modelUsed: MODEL,
      snapshotJson: JSON.stringify(snapshot),
    })
    .returning();
  res.status(201).json(serialize(row));
});

export default router;
