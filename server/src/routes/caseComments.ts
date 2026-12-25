import { Router, type NextFunction, type Request, type Response } from "express";
import { actorFromRequest, requireActor, type ActorInfo } from "../auth.js";
import { AppError } from "../lib/appError.js";
import {
  createCaseComment,
  deleteCaseComment,
  listCaseComments,
  listMentionCandidates,
  updateCaseComment,
} from "../services/caseCommentService.js";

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

router.get("/:id/comments", requireActor, (req, res, next) => {
  try {
    const data = listCaseComments(req.params.id, getActorInfo(req));
    res.json({ data });
  } catch (err) {
    handleError(res, next, err);
  }
});

router.get("/:id/mention-candidates", requireActor, (req, res, next) => {
  try {
    const vis = typeof req.query.visibility === "string" ? req.query.visibility : undefined;
    const data = listMentionCandidates(req.params.id, vis, getActorInfo(req));
    res.json({ data });
  } catch (err) {
    handleError(res, next, err);
  }
});

router.post("/:id/comments", requireActor, (req, res, next) => {
  try {
    const data = createCaseComment(req.params.id, req.body ?? {}, getActorInfo(req));
    res.status(201).json({ data });
  } catch (err) {
    handleError(res, next, err);
  }
});

router.patch("/:id/comments/:commentId", requireActor, (req, res, next) => {
  try {
    const data = updateCaseComment(req.params.id, req.params.commentId, req.body ?? {}, getActorInfo(req));
    res.json({ data });
  } catch (err) {
    handleError(res, next, err);
  }
});

router.delete("/:id/comments/:commentId", requireActor, (req, res, next) => {
  try {
    const data = deleteCaseComment(req.params.id, req.params.commentId, getActorInfo(req));
    res.json({ data });
  } catch (err) {
    handleError(res, next, err);
  }
});
