import type { ErrorRequestHandler, RequestHandler } from "express";
import { logActivity } from "../services/activity.js";
import { describeError } from "../services/sync-history.js";

export const notFound: RequestHandler = (_req, res) => {
  res.status(404).json({ error: "Not found" });
};

// Logs the real error on the server and sends the client a generic message,
// so stack traces and database details never leak.
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const status =
    typeof err?.status === "number" && err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) {
    console.error(err);
    // Kept in the activity log too, so it is not lost when the terminal closes.
    const user = res.locals.user;
    logActivity(user ? { id: user.id, email: user.email } : null, "server.error", undefined, {
      method: req.method,
      path: req.path,
      message: describeError(err),
    });
  }
  res.status(status).json({ error: status === 500 ? "Internal server error" : "Bad request" });
};
