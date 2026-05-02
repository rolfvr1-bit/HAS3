import {
  pgTable,
  serial,
  varchar,
  text,
  boolean,
  timestamp,
  doublePrecision,
  date,
} from "drizzle-orm/pg-core";
import { usersTable } from "./auth";

export const profilesTable = pgTable("profiles", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id")
    .notNull()
    .unique()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  fullName: varchar("full_name"),
  sex: varchar("sex"),
  dateOfBirth: date("date_of_birth"),
  ageYears: doublePrecision("age_years"),
  heightCm: doublePrecision("height_cm"),
  weightKg: doublePrecision("weight_kg"),
  bodyFatPct: doublePrecision("body_fat_pct"),
  restingHeartRate: doublePrecision("resting_heart_rate"),
  vo2Max: doublePrecision("vo2_max"),
  systolicBp: doublePrecision("systolic_bp"),
  diastolicBp: doublePrecision("diastolic_bp"),
  smoker: boolean("smoker"),
  diabetes: boolean("diabetes"),
  atrialFibrillation: boolean("atrial_fibrillation"),
  priorStroke: boolean("prior_stroke"),
  cancerHistory: text("cancer_history"),
  familyHistory: text("family_history"),
  medicalHistory: text("medical_history"),
  allergies: text("allergies"),
  notes: text("notes"),
  // ----- Current Lifestyle -----
  alcoholUnitsPerWeek: doublePrecision("alcohol_units_per_week"),
  exerciseDaysPerWeek: doublePrecision("exercise_days_per_week"),
  cardioMinutesPerWeek: doublePrecision("cardio_minutes_per_week"),
  strengthSessionsPerWeek: doublePrecision("strength_sessions_per_week"),
  stepsPerDay: doublePrecision("steps_per_day"),
  sleepHoursPerNight: doublePrecision("sleep_hours_per_night"),
  sleepScore: doublePrecision("sleep_score"),
  stressLevel: doublePrecision("stress_level"),
  caffeineCupsPerDay: doublePrecision("caffeine_cups_per_day"),
  mindfulnessMinutesPerWeek: doublePrecision("mindfulness_minutes_per_week"),
  dietPattern: varchar("diet_pattern"),
  lifestyleNotes: text("lifestyle_notes"),
  // ----- Female-specific reproductive & hormonal screening -----
  // Only meaningful when sex = 'female'. Null = unanswered (do not assume false).
  endometriosisDiagnosed: boolean("endometriosis_diagnosed"),
  acneIssues: boolean("acne_issues"),
  excessiveHairGrowth: boolean("excessive_hair_growth"),
  scalpHairThinning: boolean("scalp_hair_thinning"),
  bodyOdorIssues: boolean("body_odor_issues"),
  excessivePeriodPain: boolean("excessive_period_pain"),
  menorrhagia: boolean("menorrhagia"),
  oligomenorrhea: boolean("oligomenorrhea"),
  amenorrhea: boolean("amenorrhea"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type Profile = typeof profilesTable.$inferSelect;
export type InsertProfile = typeof profilesTable.$inferInsert;
