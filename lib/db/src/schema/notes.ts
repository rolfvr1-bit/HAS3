import {
  pgTable,
  serial,
  varchar,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { usersTable } from "./auth";

export const clinicalNotesTable = pgTable("clinical_notes", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  author: varchar("author").notNull().default("patient"),
  tag: varchar("tag"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ClinicalNote = typeof clinicalNotesTable.$inferSelect;
export type InsertClinicalNote = typeof clinicalNotesTable.$inferInsert;
