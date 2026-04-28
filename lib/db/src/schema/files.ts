import {
  pgTable,
  serial,
  varchar,
  text,
  timestamp,
  integer,
} from "drizzle-orm/pg-core";
import { usersTable } from "./auth";

export const medicalFilesTable = pgTable("medical_files", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  name: varchar("name").notNull(),
  contentType: varchar("content_type").notNull(),
  objectPath: varchar("object_path").notNull(),
  kind: varchar("kind").notNull(),
  status: varchar("status").notNull().default("PENDING"),
  sizeBytes: integer("size_bytes"),
  extractedSummary: text("extracted_summary"),
  extractedJson: text("extracted_json"),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type MedicalFile = typeof medicalFilesTable.$inferSelect;
export type InsertMedicalFile = typeof medicalFilesTable.$inferInsert;
