// Muss vor allen anderen Imports stehen: patcht Express so, dass ein throw/eine
// abgelehnte Promise in einem async-Routen-Handler korrekt an die Error-Middleware
// weitergereicht wird. Express 4 fängt das bei async-Funktionen NICHT automatisch ab -
// eine unbehandelte Promise-Rejection würde sonst den gesamten Node-Prozess beenden
// (siehe z.B. jedes `throw new HttpError(...)` in den Modul-Routern).
import "express-async-errors";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import compression from "compression";
import pinoHttp from "pino-http";
import { randomUUID } from "crypto";
import { corsOrigins, isProd } from "./config/env";
import { logger } from "./utils/logger";
import { apiRateLimiter, authRateLimiter } from "./middleware/rateLimit";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";

import { authRouter } from "./modules/auth/router";
import { documentsRouter } from "./modules/documents/router";
import { searchRouter } from "./modules/search/router";
import { accountingRouter } from "./modules/accounting/router";
import { dunningRouter } from "./modules/dunning/router";
import { recurringRouter } from "./modules/recurring/router";
import { resetRouter } from "./modules/reset/router";
import { printersRouter } from "./modules/printers/router";
import { notificationsRouter } from "./modules/notifications/router";
import { labelsRouter } from "./modules/labels/router";
import { archiveRouter } from "./modules/archive/router";
import { productionRouter } from "./modules/production/router";
import { templatesRouter } from "./modules/templates/router";
import { maintenanceRouter } from "./modules/maintenance/router";
import { timeRouter } from "./modules/timetracking/router";
import { ordersRouter } from "./modules/orders/router";
import { statsRouter } from "./modules/stats/router";
import { qrRouter, spoolsRouter } from "./modules/qr/router";
import { assetsRouter } from "./modules/assets/router";
import { suppliersRouter } from "./modules/suppliers/router";
import { orderImportRouter } from "./modules/orderImport/router";
import { usersRouter } from "./modules/users/router";
import { companiesRouter } from "./modules/companies/router";
import { customersRouter } from "./modules/customers/router";
import { productsRouter } from "./modules/products/router";
import { safetyRouter } from "./modules/safety/router";
import { complianceRouter } from "./modules/compliance/checklist";
import { invoicesRouter } from "./modules/invoices/router";
import { quotesRouter } from "./modules/quotes/router";
import { deliveryNotesRouter } from "./modules/deliveryNotes/router";
import { orderConfirmationsRouter } from "./modules/orderConfirmations/router";
import { webhooksRouter } from "./modules/webhooks/router";
import { backupRouter } from "./modules/backup/router";
import { importRouter } from "./modules/export/importRouter";
import { openApiRouter } from "./modules/docs/openapi";
import { expensesRouter } from "./modules/expenses/router";
import { bankRouter } from "./modules/bank/router";
import { materialsRouter } from "./modules/materials/router";
import { auditRouter } from "./modules/audit/router";
import { todoRouter } from "./modules/todo/router";
import { apiKeysRouter } from "./modules/apikeys/router";
import { calendarRouter } from "./modules/calendar/router";
import { systemRouter } from "./modules/system/router";
import { geoRouter } from "./modules/geo/router";

export function createApp() {
  const app = express();

  // In Produktion i.d.R. hinter einem Reverse-Proxy (nginx/Caddy) mit TLS-Terminierung.
  app.set("trust proxy", 1);

  app.use((req, _res, next) => {
    req.requestId = randomUUID();
    next();
  });

  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as any).requestId,
      customLogLevel: (_req, res) => (res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info"),
    })
  );

  app.use(
    helmet({
      contentSecurityPolicy: isProd ? undefined : false,
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );
  // HTTPS-Only: HSTS-Header (in Produktion; TLS selbst wird vom Reverse-Proxy terminiert).
  if (isProd) {
    app.use((req, res, next) => {
      res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
      next();
    });
  }

  app.use(
    cors({
      origin: corsOrigins,
      credentials: true,
    })
  );
  app.use(compression());
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  app.use(apiRateLimiter);

  app.get("/health", (_req, res) => res.json({ status: "ok", timestamp: new Date().toISOString() }));

  app.use("/api/docs", openApiRouter);
  // Das strenge Limit gilt nur für Anmelden und Registrieren - nicht für Sitzungsprüfung (/me) und Token-Erneuerung (/refresh),
  // die beim Öffnen der Seite ohne Anmeldung ohnehin 401 liefern und sonst das Anmelde-Limit aufbrauchen.
  app.use(["/api/auth/login", "/api/auth/register"], authRateLimiter);
  app.use("/api/auth", authRouter);
  app.use("/api/users", usersRouter);
  app.use("/api/companies", companiesRouter);
  app.use("/api/customers", customersRouter);
  app.use("/api/products", productsRouter);
  app.use("/api/safety", safetyRouter);
  app.use("/api/compliance", complianceRouter);
  app.use("/api/invoices", invoicesRouter);
  app.use("/api/quotes", quotesRouter);
  app.use("/api/delivery-notes", deliveryNotesRouter);
  app.use("/api/order-confirmations", orderConfirmationsRouter);
  app.use("/api/webhooks", webhooksRouter);
  app.use("/api/backups", backupRouter);
  app.use("/api/import", importRouter);
  app.use("/api/expenses", expensesRouter);
  app.use("/api/bank", bankRouter);
  app.use("/api/materials", materialsRouter);
  app.use("/api/audit-logs", auditRouter);
  app.use("/api/documents", documentsRouter);
  app.use("/api/search", searchRouter);
  app.use("/api/accounting", accountingRouter);
  app.use("/api/dunning", dunningRouter);
  app.use("/api/recurring", recurringRouter);
  app.use("/api/reset", resetRouter);
  app.use("/api/printers", printersRouter);
  app.use("/api/notifications", notificationsRouter);
  app.use("/api/labels", labelsRouter);
  app.use("/api/archive", archiveRouter);
  app.use("/api/production", productionRouter);
  app.use("/api/templates", templatesRouter);
  app.use("/api/maintenance", maintenanceRouter);
  app.use("/api/time", timeRouter);
  app.use("/api/orders", ordersRouter);
  app.use("/api/stats", statsRouter);
  app.use("/api/qr", qrRouter);
  app.use("/api/spools", spoolsRouter);
  app.use("/api/assets", assetsRouter);
  app.use("/api/suppliers", suppliersRouter);
  app.use("/api/order-import", orderImportRouter);
  app.use("/api/todo", todoRouter);
  app.use("/api/api-keys", apiKeysRouter);
  app.use("/api/calendar", calendarRouter);
  app.use("/api/system", systemRouter);
  app.use("/api/geo", geoRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
