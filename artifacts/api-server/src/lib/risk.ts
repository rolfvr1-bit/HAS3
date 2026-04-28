import type { Profile, BiomarkerReading, VitalReading } from "@workspace/db";
import { findCatalogEntry, classifyZone } from "./biomarkerCatalog";

interface RiskInputs {
  profile: Profile | null;
  biomarkers: BiomarkerReading[];
  vitals: VitalReading[];
}

function latestByCode(readings: BiomarkerReading[], code: string) {
  const sorted = readings
    .filter((r) => r.code === code)
    .sort((a, b) => b.measuredAt.getTime() - a.measuredAt.getTime());
  return sorted[0] ?? null;
}

function latestVitalByKind(vitals: VitalReading[], kind: string) {
  const sorted = vitals
    .filter((v) => v.kind === kind)
    .sort((a, b) => b.measuredAt.getTime() - a.measuredAt.getTime());
  return sorted[0] ?? null;
}

export function computeBiologicalAge({ profile, biomarkers }: RiskInputs) {
  const chronologicalAge = profile?.ageYears ?? 0;

  // Levine PhenoAge implementation (Levine et al. Aging 2018).
  // Uses 9 biomarkers + chronological age.
  const lookups: Record<string, { value: number; conv: (v: number) => number }> = {
    ALBUMIN: { value: 4.5, conv: (v) => v * 10 }, // g/dL -> g/L
    CREATININE: { value: 0.9, conv: (v) => v * 88.42 }, // mg/dL -> umol/L
    FASTING_GLUCOSE: { value: 90, conv: (v) => v / 18 }, // mg/dL -> mmol/L
    HSCRP: { value: 0.8, conv: (v) => Math.log(Math.max(v / 10, 0.0001)) }, // mg/L -> ln(mg/dL)
    LYMPH_PCT: { value: 32, conv: (v) => v },
    MCV: { value: 90, conv: (v) => v },
    RDW: { value: 12.5, conv: (v) => v },
    ALK_PHOS: { value: 70, conv: (v) => v },
    WBC: { value: 5.5, conv: (v) => v },
  };

  const components: { label: string; value: string; weight: number }[] = [];
  for (const code of Object.keys(lookups)) {
    const reading = latestByCode(biomarkers, code);
    const entry = lookups[code];
    if (reading) {
      entry.value = reading.value;
    }
    components.push({
      label: code,
      value: reading
        ? `${reading.value} ${reading.unit}`
        : `assumed ${entry.value} (no reading)`,
      weight: 1,
    });
  }

  const albuminGl = lookups.ALBUMIN.conv(lookups.ALBUMIN.value);
  const creatUmol = lookups.CREATININE.conv(lookups.CREATININE.value);
  const glucMmol = lookups.FASTING_GLUCOSE.conv(lookups.FASTING_GLUCOSE.value);
  const lncrp = lookups.HSCRP.conv(lookups.HSCRP.value);
  const lymph = lookups.LYMPH_PCT.value;
  const mcv = lookups.MCV.value;
  const rdw = lookups.RDW.value;
  const alp = lookups.ALK_PHOS.value;
  const wbc = lookups.WBC.value;

  const xb =
    -19.907 -
    0.0336 * albuminGl +
    0.0095 * creatUmol +
    0.1953 * glucMmol +
    0.0954 * lncrp -
    0.0120 * lymph +
    0.0268 * mcv +
    0.3306 * rdw +
    0.00188 * alp +
    0.0554 * wbc +
    0.0804 * chronologicalAge;

  const mortScore = 1 - Math.exp(-Math.exp(xb) * (Math.exp(0.0076927 * 120) - 1) / 0.0076927);
  const safeMort = Math.min(Math.max(mortScore, 1e-6), 1 - 1e-6);
  const phenoAge = 141.50225 + Math.log(-0.00553 * Math.log(1 - safeMort)) / 0.09165;

  const biologicalAge = Math.round(phenoAge * 10) / 10;
  const delta = Math.round((biologicalAge - chronologicalAge) * 10) / 10;

  return {
    chronologicalAge,
    biologicalAge,
    delta,
    model: "Levine PhenoAge (Aging 2018)",
    components,
    notes:
      "PhenoAge estimates aging-related mortality risk. Missing biomarkers fall back to population-typical values.",
    generatedAt: new Date().toISOString(),
  };
}

function avgVitalLastNDays(vitals: VitalReading[], kind: string, days: number): number | null {
  const cutoff = Date.now() - days * 86400000;
  const items = vitals.filter((v) => v.kind === kind && v.measuredAt.getTime() >= cutoff);
  if (items.length === 0) return null;
  return items.reduce((s, v) => s + v.value, 0) / items.length;
}

export function computeStrokeRisk({ profile, biomarkers, vitals }: RiskInputs) {
  // Pooled-risk-style heuristic combining classical stroke risk factors with
  // lifestyle modifiers. Intentionally conservative and explainable; not a
  // regulated calculator.
  const age = profile?.ageYears ?? 0;
  const male = profile?.sex === "male";
  const smoker = !!profile?.smoker;
  const diabetes = !!profile?.diabetes;
  const afib = !!profile?.atrialFibrillation;
  const priorStroke = !!profile?.priorStroke;

  // Prefer the most recent BP_SYS / BP_DIA vital readings (last 60 days) over
  // the static profile value so the risk model tracks recent measurements.
  const sbpVital = avgVitalLastNDays(vitals, "BP_SYS", 60);
  const dbpVital = avgVitalLastNDays(vitals, "BP_DIA", 60);
  const sbp = sbpVital ?? profile?.systolicBp ?? 120;
  const dbp = dbpVital ?? profile?.diastolicBp ?? 80;

  const ldl = latestByCode(biomarkers, "LDL_C")?.value ?? 100;
  const lpa = latestByCode(biomarkers, "LP_A")?.value ?? 50;
  const hba1c = latestByCode(biomarkers, "HBA1C")?.value ?? 5.4;
  const hscrp = latestByCode(biomarkers, "HSCRP")?.value ?? 1;

  // Lifestyle inputs (with safe defaults if unset). Recent vital readings
  // override the steady-state profile baselines for sleep so daily logging
  // actually moves the model.
  const alcohol = profile?.alcoholUnitsPerWeek ?? null;
  const exerciseDays = profile?.exerciseDaysPerWeek ?? null;
  const cardioMin = profile?.cardioMinutesPerWeek ?? null;
  const sleepHours =
    avgVitalLastNDays(vitals, "SLEEP_HOURS", 14) ??
    profile?.sleepHoursPerNight ??
    null;
  const sleepScore =
    avgVitalLastNDays(vitals, "SLEEP_SCORE", 14) ??
    profile?.sleepScore ??
    null;
  const stress = profile?.stressLevel ?? null;

  // Base annualized hazard increases with age (rough fit to Framingham stroke model).
  const baseAnnual = Math.max(0.0005, 0.00007 * Math.pow(Math.max(age - 30, 0), 1.7));

  const drivers: { label: string; value: string; contributionPct: number }[] = [];
  let multiplier = 1;
  function addDriver(label: string, value: string, mult: number) {
    if (mult === 1) return;
    multiplier *= mult;
    drivers.push({ label, value, contributionPct: Math.round((mult - 1) * 100) });
  }

  addDriver("Age", `${age} years`, 1 + Math.max(age - 50, 0) * 0.015);
  addDriver("Sex", male ? "male" : "female", male ? 1.2 : 1.0);
  addDriver("Smoker", smoker ? "current" : "no", smoker ? 1.8 : 1.0);
  addDriver("Diabetes", diabetes ? "yes" : "no", diabetes ? 1.7 : 1.0);
  addDriver("Atrial fibrillation", afib ? "yes" : "no", afib ? 2.5 : 1.0);
  addDriver("Prior stroke", priorStroke ? "yes" : "no", priorStroke ? 3.0 : 1.0);
  addDriver(
    "Systolic BP",
    `${Math.round(sbp)} mmHg`,
    1 + Math.max(sbp - 120, 0) * 0.015,
  );
  addDriver(
    "Diastolic BP",
    `${Math.round(dbp)} mmHg`,
    1 + Math.max(dbp - 80, 0) * 0.01,
  );
  addDriver("LDL-C", `${ldl} mg/dL`, 1 + Math.max(ldl - 100, 0) * 0.005);
  addDriver("Lp(a)", `${lpa} nmol/L`, 1 + Math.max(lpa - 75, 0) * 0.003);
  addDriver("HbA1c", `${hba1c}%`, 1 + Math.max(hba1c - 5.4, 0) * 0.25);
  addDriver("hs-CRP", `${hscrp} mg/L`, 1 + Math.max(hscrp - 1, 0) * 0.08);

  // Lifestyle modifiers (Larsson 2016 alcohol+stroke; Cappuccio 2011 sleep+stroke;
  // Lear 2017 PURE physical activity; Steptoe 2012 stress+CVD).
  if (alcohol != null && alcohol > 7) {
    addDriver(
      "Alcohol",
      `${alcohol} std drinks/wk`,
      1 + Math.min(0.6, (alcohol - 7) * 0.015),
    );
  }
  if (sleepHours != null && (sleepHours < 6 || sleepHours > 9)) {
    const dist = sleepHours < 6 ? 6 - sleepHours : sleepHours - 9;
    addDriver(
      "Sleep duration",
      `${sleepHours} h/night`,
      1 + Math.min(0.4, dist * 0.12),
    );
  }
  if (sleepScore != null && sleepScore < 70) {
    addDriver(
      "Sleep quality",
      `score ${Math.round(sleepScore)}`,
      1 + Math.min(0.25, (70 - sleepScore) * 0.005),
    );
  }
  if (stress != null && stress >= 7) {
    addDriver("Chronic stress", `${stress}/10`, 1 + (stress - 6) * 0.05);
  }
  // Activity is protective: minutes of cardio per week reduce risk; exercise
  // days/week also count. Cap protective benefit at ~30%.
  if (cardioMin != null) {
    const protect = Math.min(0.3, Math.max(0, cardioMin - 75) / 600);
    if (protect > 0) {
      addDriver(
        "Aerobic activity",
        `${cardioMin} min/wk`,
        1 - protect,
      );
    }
  } else if (exerciseDays != null && exerciseDays >= 3) {
    addDriver(
      "Exercise days",
      `${exerciseDays}/wk`,
      1 - Math.min(0.15, (exerciseDays - 2) * 0.04),
    );
  }

  const annual = Math.min(baseAnnual * multiplier, 0.08);
  const tenYear = 1 - Math.pow(1 - annual, 10);
  const twentyYear = 1 - Math.pow(1 - annual, 20);

  const modifiableImpact: { label: string; action: string; deltaPct: number }[] = [];
  function modifiable(label: string, action: string, divisor: number) {
    if (divisor <= 1) return;
    const newAnnual = annual / divisor;
    const newTen = 1 - Math.pow(1 - newAnnual, 10);
    modifiableImpact.push({
      label,
      action,
      deltaPct: Math.round((tenYear - newTen) * 1000) / 10,
    });
  }
  if (sbp > 120) modifiable("Lower SBP to 120 mmHg", "Lifestyle and antihypertensives", 1 + (sbp - 120) * 0.015);
  if (dbp > 80) modifiable("Lower DBP to 80 mmHg", "Cardio fitness, sodium, weight, alcohol reduction", 1 + (dbp - 80) * 0.01);
  if (ldl > 70) modifiable("Lower LDL-C to 70 mg/dL", "Lipid-lowering therapy", 1 + (ldl - 100) * 0.005 + 0.1);
  if (smoker) modifiable("Smoking cessation", "Quit and remain abstinent", 1.8);
  if (hba1c > 5.7) modifiable("Lower HbA1c to <5.7%", "Diet, resistance training, GLP-1 if appropriate", 1 + (hba1c - 5.4) * 0.25);
  if (alcohol != null && alcohol > 7) modifiable("Reduce alcohol to <=7 drinks/wk", "Cut binge episodes; alcohol-free days", 1 + Math.min(0.6, (alcohol - 7) * 0.015));
  if (sleepHours != null && sleepHours < 7) modifiable("Reach 7-9 h sleep/night", "Sleep hygiene; rule out OSA if snoring", 1 + Math.min(0.4, (7 - sleepHours) * 0.12));
  if ((cardioMin ?? 0) < 150) modifiable("Reach 150 min/wk Zone-2", "Add 30 min easy cardio 5 days/wk", 1.18);

  return {
    tenYearPct: Math.round(tenYear * 1000) / 10,
    twentyYearPct: Math.round(twentyYear * 1000) / 10,
    model: "Multiplicative pooled stroke-risk heuristic with lifestyle modifiers (educational; not Framingham-certified)",
    drivers,
    modifiableImpact,
    notes:
      "Based on age, sex, systolic and diastolic BP, LDL-C, Lp(a), HbA1c, hs-CRP, smoking, diabetes, atrial fibrillation, prior stroke, plus lifestyle modifiers (alcohol, sleep duration and quality, aerobic activity, chronic stress). Conservative simplification of pooled cohort equations.",
    generatedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Lifestyle Score
// ---------------------------------------------------------------------------
// Aggregates the modifiable lifestyle inputs into a single 0-100 score with a
// per-domain breakdown. Each domain returns a 0-100 sub-score; the overall
// score is a weighted mean. Designed to be displayed alongside PhenoAge so the
// user gets a holistic view of wellness, not just blood-derived biology.

export interface LifestyleDomainScore {
  domain: string;
  score: number; // 0-100
  weight: number;
  value: string;
  message: string;
}

export function computeLifestyleScore({ profile, vitals }: RiskInputs) {
  const domains: LifestyleDomainScore[] = [];

  function clamp(v: number) { return Math.max(0, Math.min(100, v)); }

  // Activity (cardio min + strength sessions + steps)
  const cardio = profile?.cardioMinutesPerWeek ?? null;
  const strength = profile?.strengthSessionsPerWeek ?? null;
  const steps = profile?.stepsPerDay ?? null;
  if (cardio != null || strength != null || steps != null) {
    let s = 0; let parts = 0;
    if (cardio != null) { s += clamp((cardio / 150) * 80 + (cardio >= 150 ? 20 : 0)); parts++; }
    if (strength != null) { s += clamp((strength / 2) * 70 + (strength >= 2 ? 30 : 0)); parts++; }
    if (steps != null) { s += clamp((steps / 8000) * 80 + (steps >= 8000 ? 20 : 0)); parts++; }
    const score = Math.round(s / parts);
    domains.push({
      domain: "Movement",
      score,
      weight: 25,
      value: [
        cardio != null ? `${cardio} min cardio/wk` : null,
        strength != null ? `${strength} strength/wk` : null,
        steps != null ? `${Math.round(steps)} steps/day` : null,
      ].filter(Boolean).join(" · "),
      message: score >= 75 ? "Hitting evidence-based activity targets." : score >= 50 ? "Approaching targets; add 1-2 sessions or 30 min cardio." : "Activity is the highest-leverage longevity input. Aim for 150+ min cardio and 2 strength sessions weekly.",
    });
  }

  // Sleep — prefer recent vital readings so daily logging influences the score.
  const sleepHoursVital = avgVitalLastNDays(vitals, "SLEEP_HOURS", 14);
  const sleepScoreVital = avgVitalLastNDays(vitals, "SLEEP_SCORE", 14);
  const sleepHours = sleepHoursVital ?? profile?.sleepHoursPerNight ?? null;
  const sleepScore = sleepScoreVital ?? profile?.sleepScore ?? null;
  if (sleepHours != null || sleepScore != null) {
    let s = 0; let parts = 0;
    if (sleepHours != null) {
      const optimal = sleepHours >= 7 && sleepHours <= 9;
      const dist = sleepHours < 7 ? 7 - sleepHours : sleepHours > 9 ? sleepHours - 9 : 0;
      s += optimal ? 95 : clamp(95 - dist * 25);
      parts++;
    }
    if (sleepScore != null) { s += clamp(sleepScore); parts++; }
    const score = Math.round(s / parts);
    domains.push({
      domain: "Sleep",
      score,
      weight: 20,
      value: [
        sleepHours != null ? `${sleepHours} h/night` : null,
        sleepScore != null ? `score ${Math.round(sleepScore)}` : null,
      ].filter(Boolean).join(" · "),
      message: score >= 75 ? "Sleep is supporting recovery and cognition." : score >= 50 ? "Some sleep deficit. Protect a consistent 7-9 h window." : "Insufficient or poor-quality sleep is driving downstream risk; prioritize fixes before adding training load.",
    });
  }

  // Alcohol (lower is better; 0 = 100, 14+ = 0)
  const alcohol = profile?.alcoholUnitsPerWeek ?? null;
  if (alcohol != null) {
    const score = clamp(Math.round(100 - alcohol * 7));
    domains.push({
      domain: "Alcohol",
      score,
      weight: 15,
      value: `${alcohol} std drinks/wk`,
      message: alcohol === 0 ? "No alcohol intake reported — best evidence-based posture." : alcohol <= 4 ? "Low intake; stay below 7/wk and avoid binges." : alcohol <= 7 ? "Moderate intake; weekly cap is the key threshold." : "Above 7/wk increases stroke, AFib, and several cancer risks (Larsson 2016, Lancet 2018).",
    });
  }

  // Smoking
  if (profile?.smoker != null) {
    domains.push({
      domain: "Smoking",
      score: profile.smoker ? 0 : 100,
      weight: 15,
      value: profile.smoker ? "current/past smoker" : "non-smoker",
      message: profile.smoker ? "Cessation is the single highest-impact lifestyle intervention available." : "No tobacco exposure recorded — protective.",
    });
  }

  // Stress
  const stress = profile?.stressLevel ?? null;
  const mindfulness = profile?.mindfulnessMinutesPerWeek ?? null;
  if (stress != null || mindfulness != null) {
    let s = 0; let parts = 0;
    if (stress != null) { s += clamp(110 - stress * 10); parts++; }
    if (mindfulness != null) { s += clamp((mindfulness / 60) * 80 + (mindfulness >= 60 ? 20 : 0)); parts++; }
    const score = Math.round(s / parts);
    domains.push({
      domain: "Stress & recovery",
      score,
      weight: 10,
      value: [
        stress != null ? `stress ${stress}/10` : null,
        mindfulness != null ? `${mindfulness} min mindfulness/wk` : null,
      ].filter(Boolean).join(" · "),
      message: score >= 75 ? "Stress is well-managed." : score >= 50 ? "Add a daily 10-min decompression block." : "Chronic stress elevates BP, cortisol, and CV risk; consider a structured practice (CBT, breathwork, structured exercise).",
    });
  }

  // Diet pattern (qualitative weighting)
  const diet = profile?.dietPattern ?? null;
  if (diet) {
    const map: Record<string, number> = {
      mediterranean: 90,
      "low-carb": 75,
      vegetarian: 80,
      vegan: 80,
      omnivore: 65,
      other: 60,
    };
    const score = map[diet.toLowerCase()] ?? 60;
    domains.push({
      domain: "Diet pattern",
      score,
      weight: 15,
      value: diet,
      message: score >= 80 ? "Pattern aligns with high-evidence longevity diets (PREDIMED, EPIC)." : "Consider increasing whole-food, plant-forward intake and reducing ultra-processed foods.",
    });
  }

  if (domains.length === 0) {
    return {
      score: null,
      grade: null,
      domains: [],
      message: "Add lifestyle inputs (sleep, exercise, alcohol, diet, stress) on the Profile page to see your lifestyle score.",
      generatedAt: new Date().toISOString(),
    };
  }

  const totalWeight = domains.reduce((s, d) => s + d.weight, 0);
  const weighted = domains.reduce((s, d) => s + d.score * d.weight, 0);
  const score = Math.round(weighted / totalWeight);
  const grade = score >= 85 ? "Excellent" : score >= 70 ? "Strong" : score >= 55 ? "Moderate" : score >= 40 ? "At Risk" : "High Risk";

  return {
    score,
    grade,
    domains,
    message:
      score >= 70
        ? "Lifestyle inputs are working in your favor. Maintain consistency."
        : score >= 50
        ? "Several lifestyle levers have meaningful upside. Focus on the lowest-scoring domain first."
        : "Lifestyle is currently a major driver of your overall risk profile. The domain breakdown shows where to start.",
    notes: "Weighted composite of activity, sleep, alcohol, smoking, stress, and diet, scaled to evidence-based reference targets.",
    generatedAt: new Date().toISOString(),
  };
}

export function computeVo2Target({ profile, vitals }: RiskInputs) {
  const age = profile?.ageYears ?? 0;
  const male = profile?.sex === "male";
  const vo2Reading = latestVitalByKind(vitals, "VO2_MAX");
  const currentVo2 = vo2Reading?.value ?? profile?.vo2Max ?? null;

  const ageBand = age < 30 ? "20-29" : age < 40 ? "30-39" : age < 50 ? "40-49" : age < 60 ? "50-59" : age < 70 ? "60-69" : "70+";

  const eliteTargets: Record<string, [number, number]> = {
    "20-29": [55, 49],
    "30-39": [52, 45],
    "40-49": [49, 42],
    "50-59": [45, 38],
    "60-69": [42, 35],
    "70+": [38, 32],
  };
  const [maleTarget, femaleTarget] = eliteTargets[ageBand];
  const target5y = male ? maleTarget : femaleTarget;
  const target1y = currentVo2
    ? Math.max(currentVo2 + 2, currentVo2 * 1.05)
    : target5y * 0.85;

  const percentile = currentVo2
    ? Math.min(99, Math.round(((currentVo2 / target5y) ** 1.5) * 75))
    : null;

  return {
    currentVo2,
    ageBand,
    percentile,
    target1y: Math.round(target1y * 10) / 10,
    target5y: Math.round(target5y * 10) / 10,
    rationale:
      "Top-quintile VO2 max for age and sex confers ~5x lower all-cause mortality vs. low fitness (Mandsager et al., JAMA Network Open 2018). Targets reflect elite-for-age Cooper Institute norms.",
    weeklyZone2Minutes: 180,
    weeklyVo2IntervalMinutes: 30,
    generatedAt: new Date().toISOString(),
  };
}

export function computeRecoveryStatus(vitals: VitalReading[]) {
  function avgWindow(kind: string, days: number) {
    const cutoff = Date.now() - days * 86400000;
    const items = vitals.filter(
      (v) => v.kind === kind && v.measuredAt.getTime() >= cutoff,
    );
    if (items.length === 0) return null;
    return items.reduce((s, v) => s + v.value, 0) / items.length;
  }

  const rhr7d = avgWindow("RHR", 7);
  const rhr28d = avgWindow("RHR", 28);
  const hrv7d = avgWindow("HRV", 7);
  const hrv28d = avgWindow("HRV", 28);

  let score = 60;
  let status = "Unknown";
  let message = "Log RHR and HRV daily to see your recovery trend.";

  if (rhr7d != null && rhr28d != null) {
    const rhrDelta = rhr7d - rhr28d;
    score += Math.max(-25, Math.min(25, -rhrDelta * 4));
  }
  if (hrv7d != null && hrv28d != null) {
    const hrvDelta = hrv7d - hrv28d;
    score += Math.max(-25, Math.min(25, hrvDelta * 1.5));
  }

  if (rhr7d != null || hrv7d != null) {
    score = Math.round(Math.max(0, Math.min(100, score)));
    if (score >= 75) {
      status = "Recovered";
      message = "RHR is steady or down and HRV is stable or up — green light for hard training.";
    } else if (score >= 55) {
      status = "Strained";
      message = "Mild strain. Consider an aerobic-only or rest day before adding intensity.";
    } else {
      status = "Overreached";
      message = "RHR is up and/or HRV is suppressed. Prioritize sleep, fuel, and easy aerobic work.";
    }
  }

  return {
    score,
    status,
    message,
    rhr7d: rhr7d == null ? null : Math.round(rhr7d * 10) / 10,
    rhr28d: rhr28d == null ? null : Math.round(rhr28d * 10) / 10,
    hrv7d: hrv7d == null ? null : Math.round(hrv7d * 10) / 10,
    hrv28d: hrv28d == null ? null : Math.round(hrv28d * 10) / 10,
    rhrTrend: rhr7d != null && rhr28d != null ? (rhr7d > rhr28d ? "up" : "down") : null,
    hrvTrend: hrv7d != null && hrv28d != null ? (hrv7d > hrv28d ? "up" : "down") : null,
  };
}
