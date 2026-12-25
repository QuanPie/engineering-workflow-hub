import { Router, type NextFunction, type Request, type Response } from "express";
import { actorFromRequest, requireActor, type ActorInfo } from "../auth.js";
import { AppError } from "../lib/appError.js";
import { renderCaseReportPdf, renderWeeklyReportPdf } from "../services/pdfRenderer.js";
import { buildCaseReportData, buildWeeklyReportData } from "../services/reportDataBuilder.js";

export const router = Router();

function getActorInfo(req: Request): ActorInfo {
  const info = req.actorInfo ?? actorFromRequest(req);
  if (!info) throw new AppError(401, "unauthorized", "需登入後使用此操作");
  return info;
}

function handleError(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof AppError) {
    res.status(err.status).json({
      error: err.code,
      ...(err.message ? { message: err.message } : {}),
    });
    return;
  }
  next(err);
}

router.post("/case/:id/pdf", requireActor, async (req, res, next) => {
  try {
    const data = buildCaseReportData(req.params.id, req.body ?? {}, getActorInfo(req));
    const pdf = await renderCaseReportPdf(data);
    const safeCaseNo = data.case_info.case_no.replace(/[^A-Za-z0-9._-]/g, "_") || data.case_info.id;
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="case-${safeCaseNo}-${data.mode}.pdf"`);
    res.send(pdf);
  } catch (err) {
    handleError(res, next, err);
  }
});

router.post("/weekly/pdf", requireActor, async (req, res, next) => {
  try {
    const data = buildWeeklyReportData(req.body ?? {}, getActorInfo(req));
    const pdf = await renderWeeklyReportPdf(data);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="weekly-report-${data.today}.pdf"`);
    res.send(pdf);
  } catch (err) {
    handleError(res, next, err);
  }
});
