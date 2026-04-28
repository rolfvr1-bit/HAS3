import {
  pgTable,
  serial,
  varchar,
  text,
  timestamp,
  doublePrecision,
  index,
} from "drizzle-orm/pg-core";
import { usersTable } from "./auth";

export const vitalReadingsTable = pgTable(
  "vital_readings",
  {
    id: serial("id").primaryKey(),
    userId: varchar("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    kind: varchar("kind").notNull(),
    value: doublePrecision("value").notNull(),
    unit: varchar("unit").notNull(),
    measuredAt: timestamp("measured_at", { withTimezone: true }).notNull(),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_vital_user_kind").on(table.userId, table.kind, table.measuredAt),
  ],
);

export type VitalReading = typeof vitalReadingsTable.$inferSelect;
export type InsertVitalReading = typeof vitalReadingsTable.$inferInsert;
