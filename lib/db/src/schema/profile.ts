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
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type Profile = typeof profilesTable.$inferSelect;
export type InsertProfile = typeof profilesTable.$inferInsert;
