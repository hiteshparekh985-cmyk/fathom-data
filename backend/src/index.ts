import express from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { env } from "./config/env.js";
import { supabase } from "./lib/supabase.js";
import { api, isMediaPath } from "./routes/api.js";
import { publicRoutes } from "./routes/public.js";
import { errorHandler, notFound } from "./middleware/error.js";
import { startSync } from "./services/sync.js";

const app = express();

app.disable("x-powered-by");
app.set("trust proxy", env.TRUST_PROXY);

app.use(helmet());
app.use(
  cors({
    origin: env.FRONTEND_URL,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);
// Per-IP ceiling against floods. It is generous because every logged-in user
// reaches this server through the frontend server, which is a single IP.
// The real per-person limit is applied per user inside /api.
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 3000,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many requests" },
    // Video chunks are limited per user instead (see routes/api.ts).
    skip: (req) => isMediaPath(req.path),
  }),
);
app.use(express.json({ limit: "100kb" }));

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

// Checks that the Supabase keys in .env are valid.
app.get("/health/db", async (_req, res) => {
  const { error } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1 });
  if (error) {
    console.error("Supabase check failed:", error.message);
    res.status(503).json({ status: "error" });
    return;
  }
  res.json({ status: "ok" });
});

app.use("/public", publicRoutes);
app.use("/api", api);

app.use(notFound);
app.use(errorHandler);

app.listen(env.PORT, () => {
  console.log(`API running on http://localhost:${env.PORT}`);
});

// Automatic sync of every connected Fathom account. A sync that is still
// running is left alone; startSync() does nothing in that case.
if (env.SYNC_INTERVAL_MINUTES > 0) {
  setInterval(startSync, env.SYNC_INTERVAL_MINUTES * 60 * 1000);
  console.log(`Automatic Fathom sync every ${env.SYNC_INTERVAL_MINUTES} minutes`);
}
