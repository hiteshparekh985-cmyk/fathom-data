import type { RequestHandler } from "express";
import type { ZodType } from "zod";

// Rejects the request unless req.body matches the schema. The parsed value
// replaces req.body, so unknown fields are dropped before they reach the database.
export function validateBody(schema: ZodType): RequestHandler {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      res.status(400).json({
        error: "Invalid request",
        fields: result.error.issues.map((i) => ({
          field: i.path.join("."),
          message: i.message,
        })),
      });
      return;
    }
    req.body = result.data;
    next();
  };
}
