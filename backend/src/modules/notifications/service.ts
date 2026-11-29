import { prisma } from "../../db/prisma";
import { logger } from "../../utils/logger";
import { isSmtpConfigured, sendMailForCompany } from "../email/mailer";
import { sendPushToCompany } from "./push";

/**
 * Benachrichtigungen zu Druckern: Jede Meldung landet in der Meldungsliste der App (Startseite) und - wenn eingeschaltet -
 * zusätzlich als E-Mail über das SMTP-Postfach der Firma. Die Einstellungen liegen in der Tabelle Setting (ein JSON-Wert).
 */

export type NotificationType = "PRINT_FINISHED" | "PRINT_FAILED" | "PRINTER_ERROR" | "LOW_STOCK" | "MAINTENANCE_DUE" | "INVOICE_OVERDUE" | "ORDER_ASSIGNED";

export interface NotifySettings {
  email: string;
  byMail: boolean;
  onFinish: boolean;
  onFail: boolean;
  onError: boolean;
  onLowStock: boolean;
  onMaintenance: boolean;
  onOverdue: boolean;
}

const KEY = "notifySettings";
export const DEFAULT_SETTINGS: NotifySettings = { email: "", byMail: false, onFinish: true, onFail: true, onError: true, onLowStock: true, onMaintenance: true, onOverdue: true };

export async function getNotifySettings(companyId: string): Promise<NotifySettings> {
  const row = await prisma.setting.findUnique({ where: { companyId_key: { companyId, key: KEY } } });
  if (!row) return { ...DEFAULT_SETTINGS };
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(row.value) as Partial<NotifySettings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveNotifySettings(companyId: string, s: NotifySettings): Promise<void> {
  await prisma.setting.upsert({
    where: { companyId_key: { companyId, key: KEY } },
    create: { companyId, key: KEY, value: JSON.stringify(s) },
    update: { value: JSON.stringify(s) },
  });
}

export function isEnabled(type: NotificationType, s: NotifySettings): boolean {
  switch (type) {
    case "PRINT_FINISHED": return s.onFinish;
    case "PRINT_FAILED": return s.onFail;
    case "LOW_STOCK": return s.onLowStock;
    case "MAINTENANCE_DUE": return s.onMaintenance;
    case "INVOICE_OVERDUE": return s.onOverdue;
    default: return s.onError;
  }
}

export function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`;
}

/** Fehlercode des Druckers wie in der Bambu-Wiki angegeben, z.B. 0300-4000. */
export function formatErrorCode(code: number): string {
  const h = code.toString(16).toUpperCase().padStart(8, "0");
  return `${h.slice(0, 4)}-${h.slice(4)}`;
}

export interface PrinterEvent {
  type: NotificationType;
  printerId: string;
  printerName: string;
  jobName: string | null;
  /** Druckauftrag (PrinterJob), damit die Meldung genau diesen Druck im Verlauf markiert */
  jobId?: string | null;
  minutes?: number;
  errorCode?: number;
  materialUsage?: { name: string; grams: number }[];
}

export function buildMessage(e: PrinterEvent): { title: string; body: string } {
  const job = e.jobName ? `"${e.jobName}"` : "Druck";
  const usage = e.materialUsage && e.materialUsage.length > 0 ? ` Verbrauch: ${e.materialUsage.map((u) => `${u.name} ${Math.round(u.grams)} g`).join(", ")}.` : "";
  if (e.type === "PRINT_FINISHED") return { title: `${e.printerName}: ${job} ist fertig`, body: `Der Druck ${job} auf ${e.printerName} ist fertig${e.minutes ? ` (Dauer ${formatDuration(e.minutes)})` : ""}.${usage}` };
  if (e.type === "PRINT_FAILED") return { title: `${e.printerName}: ${job} fehlgeschlagen`, body: `Der Druck ${job} auf ${e.printerName} ist fehlgeschlagen${e.minutes ? ` (nach ${formatDuration(e.minutes)})` : ""}. Bitte am Drucker nachsehen.${usage}` };
  return { title: `${e.printerName}: Drucker meldet einen Fehler`, body: `${e.printerName} meldet beim Druck ${job} den Fehler ${e.errorCode !== undefined ? formatErrorCode(e.errorCode) : ""}. Der Druck ist vermutlich angehalten - bitte am Drucker nachsehen (Bedeutung des Codes in der Bambu-Wiki).` };
}

/** Meldung anlegen und je nach Einstellung per E-Mail verschicken. Fehler beim Mailversand werden nur protokolliert. */
export async function notifyPrinterEvent(companyId: string, event: PrinterEvent): Promise<void> {
  const { title, body } = buildMessage(event);
  await notify(companyId, event.type, title, body, event.printerId, event.jobId ? `${defaultNotificationLink(event.type, event.printerId)}&job=${event.jobId}` : null);
}

/**
 * Wohin eine Meldung beim Antippen führt: Druckermeldungen direkt zum Drucker mit geöffnetem Druckverlauf, Wartung zum Drucker,
 * Material knapp zur Nachbestellliste, überfällige Rechnungen zur Liste der offenen Rechnungen.
 */
export function defaultNotificationLink(type: string, printerId: string | null): string | null {
  if (printerId && (type === "PRINT_FINISHED" || type === "PRINT_FAILED" || type === "PRINTER_ERROR")) return `/catalog?tab=printers&printer=${printerId}&history=1`;
  if (printerId && type === "MAINTENANCE_DUE") return `/catalog?tab=printers&printer=${printerId}`;
  if (type === "LOW_STOCK") return "/catalog?tab=materials&reorder=1";
  if (type === "INVOICE_OVERDUE") return "/documents?type=OPEN_INVOICE";
  return null;
}

/** Meldung anlegen (sofern für diese Art eingeschaltet), als Push an alle Geräte schicken und optional per E-Mail verschicken. */
export async function notify(companyId: string, type: NotificationType, title: string, body: string, printerId: string | null = null, linkOverride: string | null = null): Promise<void> {
  const settings = await getNotifySettings(companyId);
  if (!isEnabled(type, settings)) return;
  const link = linkOverride ?? defaultNotificationLink(type, printerId);
  await prisma.notification.create({ data: { companyId, type, title, body, printerId, link } });
  // Push aufs Handy an alle angemeldeten Geräte (jedes Gerät hat sich selbst dafür angemeldet); Antippen öffnet direkt die passende Seite
  sendPushToCompany(companyId, { title, body, url: link ?? "/" }).catch((err) => logger.warn({ err: (err as Error).message }, "Push-Nachricht fehlgeschlagen"));
  if (!settings.byMail || !settings.email) return;
  try {
    const company = await prisma.company.findUnique({ where: { id: companyId } });
    if (!company || !isSmtpConfigured(company)) {
      logger.warn({ companyId }, "Benachrichtigung per E-Mail nicht möglich: SMTP ist nicht eingerichtet");
      return;
    }
    await sendMailForCompany(company, { to: settings.email, subject: title, text: `${body}\n\nDiese Nachricht kommt automatisch von deiner Rechnungssoftware.` });
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "Benachrichtigung per E-Mail fehlgeschlagen");
  }
}

export type AssignedKind = "ORDER" | "QUOTE" | "INVOICE";
const ASSIGNED_TITLE: Record<AssignedKind, string> = { ORDER: "Neuer Auftrag für dich", QUOTE: "Neues Angebot für dich", INVOICE: "Neue Rechnung für dich" };

/** Text der Meldung "zugewiesen" für Auftrag, Angebot oder Rechnung (rein, testbar). */
export function buildAssignmentMessage(o: { orderNumber: string | null; customerName: string; items: string[]; byName: string | null; kind?: AssignedKind }): { title: string; body: string } {
  const what = o.items.length === 0 ? "" : o.items.length <= 2 ? o.items.join(", ") : `${o.items.slice(0, 2).join(", ")} u.a.`;
  return {
    title: `${ASSIGNED_TITLE[o.kind ?? "ORDER"]}${o.orderNumber ? `: ${o.orderNumber}` : ""}`,
    body: [o.customerName, what, o.byName ? `zugewiesen von ${o.byName}` : ""].filter(Boolean).join(" · "),
  };
}

/**
 * Persönliche Meldung an einen Mitarbeiter (z.B. Auftrag zugewiesen): erscheint nur in seiner Meldungsliste, geht als Push an seine Geräte
 * und - wenn "Per E-Mail benachrichtigen" eingeschaltet und ein Postfach eingerichtet ist - an seine eigene E-Mail-Adresse.
 */
export async function notifyUser(companyId: string, userId: string, title: string, body: string, link: string | null, type: NotificationType = "ORDER_ASSIGNED"): Promise<void> {
  await prisma.notification.create({ data: { companyId, userId, type, title, body, link } });
  sendPushToCompany(companyId, { title, body, url: link ?? "/" }, userId).catch((err) => logger.warn({ err: (err as Error).message }, "Push-Nachricht fehlgeschlagen"));
  try {
    const settings = await getNotifySettings(companyId);
    if (!settings.byMail) return;
    const [company, user] = await Promise.all([
      prisma.company.findUnique({ where: { id: companyId } }),
      prisma.user.findUnique({ where: { id: userId }, select: { email: true } }),
    ]);
    if (!company || !user?.email || !isSmtpConfigured(company)) return;
    await sendMailForCompany(company, { to: user.email, subject: title, text: `${body}

Diese Nachricht kommt automatisch von deiner Rechnungssoftware.` });
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "Persönliche Benachrichtigung per E-Mail fehlgeschlagen");
  }
}
