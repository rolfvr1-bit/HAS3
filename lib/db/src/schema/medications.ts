import {
  pgTable,
  serial,
  varchar,
  text,
  timestamp,
  integer,
} from "drizzle-orm/pg-core";
import { usersTable } from "./auth";

export const medicationsTable = pgTable("medications", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  name: varchar("name").notNull(),
  kind: varchar("kind").notNull(),
  dose: varchar("dose"),
  frequency: varchar("frequency"),
  notes: text("notes"),
  sourceFileId: integer("source_file_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Medication = typeof medicationsTable.$inferSelect;
export type InsertMedication = typeof medicationsTable.$inferInsert;
