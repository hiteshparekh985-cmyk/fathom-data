import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { env } from "./config/env.js";
import { supabase } from "./lib/supabase.js";
import { api, isMediaPath } from "./routes/api.js";
import { publicRoutes } from "./routes/public.js";
import { errorHandler, notFound } from "./middleware/error.js";
import { startSync } from "./services/sync.js";
import { scheduleMatching } from "./services/projects.js";

const app = express();

app.disable("x-powered-by");
app.set("trust proxy", env.TRUST_PROXY);

app.use(helmet());
// No CORS: browsers never call this server. Only the frontend's server does,
// on the same machine, and server-to-server calls do not use CORS.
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
  // The matching rule may have changed. Skipped in "npm run dev", which restarts on every save.
  if (process.env.npm_lifecycle_event !== "dev") scheduleMatching("all");
});

// Automatic sync of every connected Fathom account. A sync that is still
// running is left alone; startSync() does nothing in that case.
if (env.SYNC_INTERVAL_MINUTES > 0) {
  setInterval(startSync, env.SYNC_INTERVAL_MINUTES * 60 * 1000);
  console.log(`Automatic Fathom sync every ${env.SYNC_INTERVAL_MINUTES} minutes`);
}
