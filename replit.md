# Longevity Analyst

A clinical-grade longevity command center web app. Patients log labs, vitals, medications, supplements, files, and notes; the app produces a live biomarker dashboard, a top-tier clinical longevity dossier (PDF + Word), and a doctor-facing one-page A4 summary (PDF) — all evidence-based and citation-rich, with a clinical decision-support disclaimer.

## Architecture

- Monorepo (pnpm workspaces). Three artifacts:
  - `artifacts/longevity` — react-vite frontend (port via PORT env), mounted at `/`.
  - `artifacts/api-server` — Express 5 backend, all endpoints under `/api`.
  - `artifacts/mockup-sandbox` — design preview server (not started by default).
- Shared libs (`lib/*`):
  - `db` — Drizzle ORM + PostgreSQL schema (users, sessions, profiles, biomarker readings, vital readings, medications, medical files, clinical notes, analyses, conversations/messages templates).
  - `api-spec` — OpenAPI 3 contract; orval generates `api-zod` (request/response zod) and `api-client-react` (TanStack Query hooks).
  - `replit-auth-web` — `useAuth` hook for the frontend.
  - `object-storage-web` — `ObjectUploader` (Uppy 5) component with presigned-URL flow.
  - `integrations-anthropic-ai` — Anthropic SDK wrapper (model `claude-sonnet-4-6`).

## Backend

- Auth: Replit OIDC (PKCE) with cookie sessions persisted in PostgreSQL (`sessionsTable`). `authMiddleware` decorates `req.user`/`req.isAuthenticated()`. All non-auth routes require auth.
- Storage: Replit Object Storage; clients request a presigned URL, PUT the file directly, then call `POST /api/files` to register and trigger AI extraction.
- AI: Anthropic Claude (`claude-sonnet-4-6`). Two AI flows:
  - File extraction — system prompt asks for strict JSON `{summary, biomarkers, medications}`. Extracted biomarker readings and supplements are auto-persisted, file status moves PENDING → PROCESSING → COMPLETE/FAILED.
  - Analysis generation — `POST /api/analyses` with `kind = DOSSIER | DOCTOR_SUMMARY`. Snapshot of profile + latest biomarkers + vitals + meds + notes + files + risk models is sent; markdown response is persisted in `analysesTable` together with the snapshot.
- Risk models (server-side, deterministic, explainable):
  - Stroke risk — multiplicative pooled-cohort heuristic from age, sex, SBP, LDL, Lp(a), HbA1c, hs-CRP, smoking, diabetes, atrial fibrillation, prior stroke. Returns 10y/20y absolute risk plus modifiable-impact deltas.
  - Biological age — Levine PhenoAge (Aging 2018) with 9 biomarkers + chronological age; falls back to population-typical values if a biomarker is missing.
  - VO2 target — current value vs Cooper Institute elite-for-age targets, plus weekly Zone-2 and VO2 interval prescription.
  - Recovery status — 7d vs 28d trends in RHR and HRV.
- Biomarker catalog: 23 longevity-relevant markers (lipids, glycemic, inflammation, hepatic, renal, thyroid, hematology, metabolic) each with green/amber zone bounds, trigger rule, rationale and source citations. Defined in `artifacts/api-server/src/lib/biomarkerCatalog.ts`.

## Frontend

- TanStack Query + wouter routing. All API calls via generated hooks from `@workspace/api-client-react`.
- Pages: `/login`, `/` (Dashboard), `/profile`, `/biomarkers`, `/vitals`, `/medications`, `/files`, `/notes`, `/risk`, `/dossier`, `/doctor-summary`.
- Auth-gated via `useAuth()` from `@workspace/replit-auth-web`.
- File uploads: drag-and-drop via `ObjectUploader` (Uppy v5).
- PDF export: `marked` + `html2canvas` + `jspdf` rendered to A4. Word export: `docx` + `file-saver`.
- All deliverables include a clinical decision-support disclaimer at the bottom.

## Conventions

- All new ORM tables export both the table value and an inferred type (e.g. `Profile`).
- API contract in `lib/api-spec/openapi.yaml`; run `pnpm --filter @workspace/api-spec run codegen` after edits.
- Zod request bodies imported from `@workspace/api-zod` (orval names them `*Body`).
- No emojis anywhere in the UI. Never reference "Replit" in user-facing copy.
- Source citations are required in dossiers; the AI is system-prompted to include them.
