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

export function computeStrokeRisk({ profile, biomarkers, vitals }: RiskInputs) {
  // Pooled-risk-style heuristic combining classical stroke risk factors.
  // This is intentionally conservative and explainable; not a regulated calculator.
  const age = profile?.ageYears ?? 0;
  const male = profile?.sex === "male";
  const smoker = !!profile?.smoker;
  const diabetes = !!profile?.diabetes;
  const afib = !!profile?.atrialFibrillation;
  const priorStroke = !!profile?.priorStroke;

  const sbpReading = latestVitalByKind(vitals, "SBP");
  const sbp = sbpReading?.value ?? profile?.systolicBp ?? 120;
  const ldl = latestByCode(biomarkers, "LDL_C")?.value ?? 100;
  const lpa = latestByCode(biomarkers, "LP_A")?.value ?? 50;
  const hba1c = latestByCode(biomarkers, "HBA1C")?.value ?? 5.4;
  const hscrp = latestByCode(biomarkers, "HSCRP")?.value ?? 1;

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
  addDriver("LDL-C", `${ldl} mg/dL`, 1 + Math.max(ldl - 100, 0) * 0.005);
  addDriver("Lp(a)", `${lpa} nmol/L`, 1 + Math.max(lpa - 75, 0) * 0.003);
  addDriver("HbA1c", `${hba1c}%`, 1 + Math.max(hba1c - 5.4, 0) * 0.25);
  addDriver("hs-CRP", `${hscrp} mg/L`, 1 + Math.max(hscrp - 1, 0) * 0.08);

  const annual = Math.min(baseAnnual * multiplier, 0.08);
  const tenYear = 1 - Math.pow(1 - annual, 10);
  const twentyYear = 1 - Math.pow(1 - annual, 20);

  const modifiableImpact: { label: string; action: string; deltaPct: number }[] = [];
  if (sbp > 120) {
    const newAnnual = annual / (1 + (sbp - 120) * 0.015);
    const newTen = 1 - Math.pow(1 - newAnnual, 10);
    modifiableImpact.push({
      label: "Lower SBP to 120 mmHg",
      action: "Lifestyle and antihypertensives",
      deltaPct: Math.round((tenYear - newTen) * 1000) / 10,
    });
  }
  if (ldl > 70) {
    const newAnnual = annual / (1 + (ldl - 100) * 0.005 + 0.1);
    const newTen = 1 - Math.pow(1 - newAnnual, 10);
    modifiableImpact.push({
      label: "Lower LDL-C to 70 mg/dL",
      action: "Lipid-lowering therapy",
      deltaPct: Math.round((tenYear - newTen) * 1000) / 10,
    });
  }
  if (smoker) {
    const newAnnual = annual / 1.8;
    const newTen = 1 - Math.pow(1 - newAnnual, 10);
    modifiableImpact.push({
      label: "Smoking cessation",
      action: "Quit and remain abstinent",
      deltaPct: Math.round((tenYear - newTen) * 1000) / 10,
    });
  }
  if (hba1c > 5.7) {
    const newAnnual = annual / (1 + (hba1c - 5.4) * 0.25);
    const newTen = 1 - Math.pow(1 - newAnnual, 10);
    modifiableImpact.push({
      label: "Lower HbA1c to <5.7%",
      action: "Diet, resistance training, GLP-1 if appropriate",
      deltaPct: Math.round((tenYear - newTen) * 1000) / 10,
    });
  }

  return {
    tenYearPct: Math.round(tenYear * 1000) / 10,
    twentyYearPct: Math.round(twentyYear * 1000) / 10,
    model: "Multiplicative pooled stroke-risk heuristic (educational; not Framingham-certified)",
    drivers,
    modifiableImpact,
    notes:
      "Based on age, sex, blood pressure, LDL-C, Lp(a), HbA1c, hs-CRP, smoking, diabetes, atrial fibrillation, and prior stroke. Conservative simplification of pooled cohort equations.",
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
