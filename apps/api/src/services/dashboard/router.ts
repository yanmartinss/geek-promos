import { timingSafeEqual } from "node:crypto";

import { Router, type RequestHandler } from "express";

import { config } from "../../config.js";
import { isJobRunning } from "../../scheduler/cron.js";
import { loadDashboard, parsePage } from "./dashboard-data.js";
import { DASHBOARD_HTML } from "./page.js";

function sameSecret(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Com DASHBOARD_PASSWORD no .env, o navegador pede senha (usuário qualquer). Sem ela, aberto. */
const requirePassword: RequestHandler = (req, res, next) => {
  const password = config.dashboard.password;
  if (!password) return next();

  const [scheme, encoded] = (req.headers.authorization ?? "").split(" ");
  const given = scheme === "Basic" && encoded ? Buffer.from(encoded, "base64").toString().split(":").slice(1).join(":") : "";
  if (sameSecret(given, password)) return next();

  res.set("WWW-Authenticate", 'Basic realm="Painel", charset="UTF-8"').status(401).send("Senha necessária");
};

export function dashboardRouter(): Router {
  const router = Router();
  router.use(["/painel", "/api/painel"], requirePassword);

  router.get("/painel", (_req, res) => {
    res.set("Cache-Control", "no-store").type("html").send(DASHBOARD_HTML);
  });

  router.get("/api/painel", async (req, res) => {
    try {
      const channelId = typeof req.query.canal === "string" && req.query.canal ? req.query.canal : undefined;
      const page = parsePage(req.query.pagina);
      res.set("Cache-Control", "no-store").json(await loadDashboard({ running: isJobRunning(), channelId, page }));
    } catch (error) {
      console.error("❌ Falha ao montar o painel:", error);
      res.status(500).json({ error: "Falha ao carregar os dados" });
    }
  });

  return router;
}
