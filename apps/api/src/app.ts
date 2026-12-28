import express from "express";
import helmet from "helmet";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import pg from "pg";
import { config, cookieSecure, isProd } from "./config.js";
import { correlationId, csrfProtection } from "./middleware/security.js";
import { loadUser, requireAuth } from "./middleware/auth.js";
import { errorHandler, HttpError } from "./common/errors.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { usersRouter } from "./modules/users/users.routes.js";
import { auditRouter } from "./modules/audit/audit.routes.js";
import { systemRouter } from "./modules/system/system.routes.js";
import { submissionsPublicRouter } from "./modules/submissions/submissions.public.routes.js";
import { submissionsAdminRouter } from "./modules/submissions/submissions.admin.routes.js";
import { filesRouter } from "./modules/files/files.routes.js";
import { geneticsRouter, geneticTestsRouter } from "./modules/genetics/genetics.routes.js";
import { vocabularyRouter } from "./modules/vocabulary/vocabulary.routes.js";
import { analysisRouter } from "./modules/analysis/analysis.routes.js";
import { participantsRouter } from "./modules/participants/participants.routes.js";
import { turnstileVerifier, type CaptchaVerifier } from "./common/captcha.js";

export function createApp(opts: { loginRateLimitMax?: number; submissionRateLimitMax?: number; captcha?: CaptchaVerifier } = {}) {
  const app = express();
  app.disable("x-powered-by");
  if (isProd) app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS ?? 1)); // 2 when a CDN proxy (Vercel) sits in front of the host
  app.use(correlationId);
  app.use(helmet());
  app.use(express.json({ limit: "1mb" }));

  const PgStore = connectPgSimple(session);
  const pool = new pg.Pool({ connectionString: config.DATABASE_URL, max: 5 });
  app.use(session({
    name: "pgx.sid",
    store: new PgStore({ pool, tableName: "http_sessions", createTableIfMissing: true }),
    secret: config.SESSION_SECRET, resave: false, saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax", secure: cookieSecure, maxAge: 8 * 60 * 60 * 1000 },
  }));
  app.use(loadUser);
  app.use(csrfProtection);

  const v1 = express.Router();
  v1.get("/health", (_req, res) => res.json({ status: "ok" })); // public, no internals
  v1.use("/auth", authRouter(opts.loginRateLimitMax));
  v1.use("/submissions", submissionsPublicRouter(opts.captcha ?? turnstileVerifier, opts.submissionRateLimitMax));
  const admin = express.Router();
  admin.use(requireAuth);
  admin.use("/users", usersRouter);
  admin.use("/submissions", submissionsAdminRouter);
  admin.use("/audit-logs", auditRouter);
  admin.use("/system", systemRouter);
  admin.use("/vocabulary", vocabularyRouter);
  v1.use("/admin", admin);
  v1.use("/participants", requireAuth, participantsRouter);
  v1.use("/files", requireAuth, filesRouter);
  v1.use("/genetic-tests", requireAuth, geneticTestsRouter);
  v1.use("/genetics", requireAuth, geneticsRouter);
  v1.use("/analysis", requireAuth, analysisRouter);
  app.use("/api/v1", v1);

  app.use((_req, _res, next) => next(new HttpError(404, "NOT_FOUND", "Route not found")));
  app.use(errorHandler);
  return { app, close: () => pool.end() };
}
