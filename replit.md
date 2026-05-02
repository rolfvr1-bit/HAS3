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
  - Stroke risk — multiplicative pooled-cohort heuristic from age, sex, SBP, DBP, LDL, Lp(a), HbA1c, hs-CRP, smoking, diabetes, atrial fibrillation, prior stroke, plus lifestyle modifiers (alcohol, sleep duration and quality, aerobic activity, chronic stress). SBP/DBP/sleep prefer recent vital readings (60d for BP, 14d for sleep) and only fall back to the steady-state profile baseline. Returns 10y/20y absolute risk plus modifiable-impact deltas.
  - Lifestyle score — weighted 0-100 composite across Movement (25%), Sleep (20%), Alcohol (15%), Smoking (15%), Stress (10%), Diet (15%), with per-domain subscore + grade (Excellent / Strong / Moderate / At Risk / High Risk). Endpoint: `GET /api/risk/lifestyle`. Surfaced as a dashboard card and inside the dossier "Lifestyle Audit" section.
  - Biological age — Levine PhenoAge (Aging 2018) with 9 biomarkers + chronological age; falls back to population-typical values if a biomarker is missing.
  - VO2 target — current value vs Cooper Institute elite-for-age targets, plus weekly Zone-2 and VO2 interval prescription.
  - Recovery status — 7d vs 28d trends in RHR and HRV.
- Vital kinds: `RHR`, `HRV`, `VO2_MAX`, `WEIGHT`, `BODY_FAT_PCT`, `BP_SYS`, `BP_DIA`, `SLEEP_HOURS`, `SLEEP_SCORE`. Blood pressure is recorded atomically via `POST /api/vitals/blood-pressure { systolic, diastolic, measuredAt, notes? }` which inserts both `BP_SYS` and `BP_DIA` rows in a single DB transaction so the pair is never orphaned.
- Biomarker catalog: 23 longevity-relevant markers (lipids, glycemic, inflammation, hepatic, renal, thyroid, hematology, metabolic) each with green/amber zone bounds, trigger rule, rationale and source citations. Defined in `artifacts/api-server/src/lib/biomarkerCatalog.ts`.

## Frontend

- TanStack Query + wouter routing. All API calls via generated hooks from `@workspace/api-client-react`.
- Pages: `/login`, `/` (Dashboard), `/profile`, `/biomarkers`, `/vitals`, `/medications`, `/files`, `/notes`, `/risk`, `/dossier`, `/doctor-summary`, `/supplements`.
- Three AI-generated report types share the `analyses` table and the same `POST /analyses` endpoint, branching on `kind`: `DOSSIER` (full clinical dossier), `DOCTOR_SUMMARY` (one-page A4 for the doctor), and `SUPPLEMENTS` (personalised supplement plan with current-stack audit, foundational + targeted recommendations, drug-supplement interactions, suggested daily schedule, monitoring plan, and references). Each kind has its own system prompt in `artifacts/api-server/src/routes/analyses.ts`.
- Markdown rendering: ALL pages that render report markdown go through `renderSafeMarkdown` (`src/lib/safeMarkdown.ts`) which runs marked + DOMPurify before any DOM injection — both for the on-screen preview and the offscreen html2canvas container used during PDF export. Never bypass this and call `marked.parse` straight into `dangerouslySetInnerHTML`; report content is partially derived from AI/uploaded data and could otherwise be an XSS vector.
- Markdown → DOCX conversion lives in `src/lib/markdownToDocx.ts` and is shared by every report page that exports Word.
- Biomarker explainers: each measured biomarker card on `/biomarkers` has an Info button that opens a dialog showing what the marker measures, why it matters for longevity, optimal/monitor target zones, "when to act" trigger rule, and evidence base. A top-level "Library" button opens a searchable catalog of every tracked biomarker grouped by category so users can learn about markers they have not yet measured. All content comes from the existing `GET /api/biomarkers/catalog` endpoint — no new API surface.
- Auth-gated via `useAuth()` from `@workspace/replit-auth-web`.
- File uploads: drag-and-drop via `ObjectUploader` (Uppy v5).
- PDF export: `marked` + `html2canvas` + `jspdf` rendered to A4. The hidden render container must be parked offscreen (`position:absolute; left:-100000px`) and stay fully visible — never use `visibility:hidden`, `display:none`, or `opacity:0`, because html2canvas honors those on cloned nodes and produces a blank capture (which manifests as blank PDF pages). Word export: `docx` + `file-saver`.
- All deliverables include a clinical decision-support disclaimer at the bottom.

## Conventions

- All new ORM tables export both the table value and an inferred type (e.g. `Profile`).
- API contract in `lib/api-spec/openapi.yaml`; run `pnpm --filter @workspace/api-spec run codegen` after edits.
- Zod request bodies imported from `@workspace/api-zod` (orval names them `*Body`).
- Optional numeric inputs in profile forms must be wired through `z.preprocess(empty -> null, z.coerce.number().nullable())` so blank fields serialize as `null` instead of being silently coerced to `0`. Optional date/string fields with strict server coercion (e.g. `dateOfBirth`, `sex`, `dietPattern`) must also be normalised from `""` to `null` before submitting, otherwise `zod.coerce.date().nullish()` rejects the empty string and the upsert returns 400.
- Profile carries 9 female-only reproductive/hormonal flags (nullable booleans): `endometriosisDiagnosed`, `acneIssues`, `excessiveHairGrowth`, `scalpHairThinning`, `bodyOdorIssues`, `excessivePeriodPain`, `menorrhagia`, `oligomenorrhea`, `amenorrhea`. The Profile UI shows them only when `sex === "female"`. The full profile row is JSON-serialized into every analysis prompt, so all four AI reports (Dossier, DoctorSummary, Supplements, Risk) automatically receive these fields; system prompts in `analyses.ts` instruct the model to add a "Reproductive & Hormonal Review" section to the dossier, surface a brief inline note in the doctor summary, and feed PCOS / iron / bone-health work-ups into supplement targeting. Null = "not asked", never assumed false.
- No emojis anywhere in the UI. Never reference "Replit" in user-facing copy.
- Source citations are required in dossiers; the AI is system-prompted to include them.
