import {
  pgTable,
  serial,
  varchar,
  text,
  timestamp,
  doublePrecision,
  integer,
  index,
} from "drizzle-orm/pg-core";
import { usersTable } from "./auth";

export const biomarkerReadingsTable = pgTable(
  "biomarker_readings",
  {
    id: serial("id").primaryKey(),
    userId: varchar("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    code: varchar("code").notNull(),
    value: doublePrecision("value").notNull(),
    unit: varchar("unit").notNull(),
    measuredAt: timestamp("measured_at", { withTimezone: true }).notNull(),
    sourceFileId: integer("source_file_id"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_biomarker_user_code").on(table.userId, table.code, table.measuredAt),
  ],
);

export type BiomarkerReading = typeof biomarkerReadingsTable.$inferSelect;
export type InsertBiomarkerReading = typeof biomarkerReadingsTable.$inferInsert;
