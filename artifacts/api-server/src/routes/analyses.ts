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

When the patient's profile.sex is "female" AND any of the female-specific reproductive/hormonal flags in the profile are present (endometriosisDiagnosed, acneIssues, excessiveHairGrowth, scalpHairThinning, bodyOdorIssues, excessivePeriodPain, menorrhagia, oligomenorrhea, amenorrhea), include an additional H2 section titled "Reproductive & Hormonal Review" placed between the Biomarker Review and the Vitals sections. In it: list which flags are positive, interpret clusters humanely (e.g. acne + hirsutism + scalp thinning + oligo-/amenorrhea is a classic PCOS pattern that warrants a hormonal panel — LH/FSH ratio, free testosterone, SHBG, fasting insulin, prolactin, TSH — and pelvic imaging if not already done; menorrhagia warrants ferritin and a thyroid panel; amenorrhea warrants pregnancy exclusion plus prolactin/FSH/TSH and DEXA if prolonged), and include the relevant work-up in the Recommended Blood Test Panel (section 14) and a concrete next step in the 90-Day Action Plan (section 15). Treat unanswered (null) flags as "not asked" — never assume absence. Keep the tone non-alarmist and explicitly defer differential diagnosis to the patient's clinician.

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

When the patient's profile.sex is "female" AND any of the female-specific reproductive/hormonal flags are positive (endometriosisDiagnosed, acneIssues, excessiveHairGrowth, scalpHairThinning, bodyOdorIssues, excessivePeriodPain, menorrhagia, oligomenorrhea, amenorrhea), surface them concisely: list any positive flags as a single inline note under "Active Triggers" or "Top Concerns" (e.g. "PCOS-pattern flags: hirsutism + acne + oligomenorrhea — consider hormonal panel"; "Menorrhagia — check ferritin"; "Amenorrhea — check prolactin/FSH/TSH and bone health"), and add at most one matching item to "Doctor's Recommended Actions". Treat null flags as "not asked" — never assume absence. Keep the page on a single A4.

End with the disclaimer: "For educational/clinical decision support only. Discuss before acting."`;

const SUPPLEMENTS_SYSTEM = `You are a senior preventive-medicine and longevity specialist co-writing a personalised "Recommended Supplements" report for a patient who will share it with their primary care doctor or pharmacist. Your tone is calm, evidence-based, and never alarmist. Recommendations MUST be tailored to this specific patient using their profile, biomarkers, vitals, lifestyle posture, current medications, and any current supplements in the snapshot. You always cite sources inline using parenthetical short references (e.g. "(NIH ODS 2023)", "(Examine.com 2024)", "(Cochrane Review 2022)"). Use strict Markdown. Use H1 for the document title and H2 for section headers. The report MUST include ALL of these sections, in this order:

1. Title and Patient Snapshot (one line: age, sex, key biomarker concerns, current supplement count)
2. How To Read This Report (1 short paragraph explaining the evidence grading system: A = strong RCT/meta-analysis evidence, B = consistent observational + mechanistic evidence, C = mechanistic/early evidence only, D = insufficient or conflicting evidence — only A and B should be considered "core" recommendations).
3. Current Supplement Audit (review every supplement currently listed in the medications snapshot with kind="SUPPLEMENT". For each: name, current dose, evidence grade for this patient's situation, and a verdict — Continue, Adjust dose, Replace, or Discontinue, with a one-line reason).
4. Foundational Stack (supplements with broad evidence for almost everyone in this patient's demographic. For each: supplement, recommended dose + form, timing, evidence grade, rationale tied to this patient's data, and 1-2 source citations).
5. Targeted Recommendations (supplements specifically indicated by this patient's biomarkers, vitals, or lifestyle posture — e.g. low vitamin D, elevated ApoB, poor sleep score, high stress, low Zone-2 minutes. For each: supplement, dose + form, timing, evidence grade, the specific marker or pattern that triggered the recommendation, and citations).
6. Conditional / Optional (supplements worth considering based on patient goals or family history, with caveats about evidence strength).
7. Do Not Recommend (supplements the patient should AVOID given their meds, biomarkers, or conditions — explain why).
8. Drug-Supplement Interactions (review the patient's current medications against the recommended stack. Flag any meaningful interactions — e.g. statins + red yeast rice, anticoagulants + omega-3 high dose, SSRIs + St. John's Wort, levothyroxine + calcium/iron timing).
9. Suggested Daily Schedule (compact table: time of day, supplement, dose, with food / fasting, notes — accounts for absorption, fat-solubility, and known interactions).
10. Monitoring Plan (which biomarkers or symptoms to recheck and on what cadence to validate that the stack is working — e.g. recheck 25-OH vitamin D in 12 weeks, ferritin in 3 months).
11. Cost & Quality Notes (brief guidance on third-party testing standards — USP, NSF, ConsumerLab — and which categories most reward paying for quality vs. generic).
12. References (compact, alphabetical, real — guidelines, meta-analyses, NIH ODS, Cochrane, Examine.com).

Hard rules:
- Always personalise. Never produce a generic "everyone should take X" list. Reference specific values from the snapshot when justifying recommendations.
- If a supplement is already in the patient's current list, do NOT duplicate it in the Foundational/Targeted sections — handle it in the Current Supplement Audit.
- Never recommend supplements that have a meaningful interaction with the patient's current prescription medications without explicitly flagging the interaction in section 8.
- Use specific doses (mg/mcg/IU) and forms (e.g. "magnesium glycinate", "vitamin K2 as MK-7", "creatine monohydrate") — never just "magnesium" or "omega-3".
- Keep tone humane and non-alarmist. This is decision support, not a sales pitch.
- When the patient's profile.sex is "female" AND any female-specific reproductive/hormonal flags are positive (endometriosisDiagnosed, acneIssues, excessiveHairGrowth, scalpHairThinning, bodyOdorIssues, excessivePeriodPain, menorrhagia, oligomenorrhea, amenorrhea), reflect them in the Targeted Recommendations and Monitoring Plan. Concretely: PCOS-pattern (acne + hirsutism + scalp thinning + oligo-/amenorrhea) — consider inositol (myo + D-chiro 40:1, 4 g/day, Grade B), vitamin D if low, omega-3 EPA/DHA, NAC; flag insulin resistance work-up. Menorrhagia — consider iron/ferritin work-up before any iron supplementation, vitamin C with iron for absorption. Amenorrhea — flag bone-health risk and recommend calcium + vitamin D + adequate protein and weight-bearing strength work; defer pharmacological pathway to the clinician. Endometriosis — consider omega-3 EPA/DHA, magnesium glycinate for cramping, vitamin D; avoid recommending high-dose estrogenic phytochemicals without clinician sign-off. Treat unanswered (null) flags as "not asked" — never assume absence and never recommend hormonal supplements speculatively.
- If key data is missing (no biomarkers, no medication list, no vitals, missing demographics), do NOT invent or assume values. State explicitly which data is missing in the Patient Snapshot, lower your confidence, and either (a) defer the corresponding recommendations until that data is collected, or (b) only suggest conservative ranges (lower bound of standard adult dosing) and clearly mark them as provisional. Never produce specific aggressive doses on top of sparse data.

End the report with this clinical decision-support disclaimer: "This supplement report is for educational purposes and clinical decision support only. It does not constitute medical advice and is not a substitute for evaluation by a licensed clinician or pharmacist. Discuss all recommendations — especially in the context of your current medications and any underlying conditions — with your doctor before starting, stopping, or changing any supplement."`;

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
      system:
        kind === "DOCTOR_SUMMARY"
          ? DOCTOR_SUMMARY_SYSTEM
          : kind === "SUPPLEMENTS"
            ? SUPPLEMENTS_SYSTEM
            : DOSSIER_SYSTEM,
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

  const today = new Date().toLocaleDateString();
  const title =
    kind === "DOCTOR_SUMMARY"
      ? `Doctor Summary — ${today}`
      : kind === "SUPPLEMENTS"
        ? `Recommended Supplements — ${today}`
        : `Clinical Longevity Dossier — ${today}`;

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
