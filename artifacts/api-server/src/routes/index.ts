import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import storageRouter from "./storage";
import profileRouter from "./profile";
import biomarkersRouter from "./biomarkers";
import vitalsRouter from "./vitals";
import medicationsRouter from "./medications";
import filesRouter from "./files";
import notesRouter from "./notes";
import riskRouter from "./risk";
import dashboardRouter from "./dashboard";
import analysesRouter from "./analyses";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(storageRouter);
router.use(profileRouter);
router.use(biomarkersRouter);
router.use(vitalsRouter);
router.use(medicationsRouter);
router.use(filesRouter);
router.use(notesRouter);
router.use(riskRouter);
router.use(dashboardRouter);
router.use(analysesRouter);

export default router;
