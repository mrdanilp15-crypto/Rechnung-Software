import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db/prisma";
import { requireAuth } from "../../middleware/auth";
import { HttpError } from "../../middleware/errorHandler";

/**
 * Pflichten-Checkliste: einmalige Dinge, die man für den Verkauf an Privatkunden braucht (Verpackungsregister, Widerrufsbelehrung,
 * Lizenzen ...). Offene Punkte erscheinen unter "Heute zu tun" (nur für Administratoren), bis sie abgehakt oder für später
 * zurückgestellt sind. Gespeichert je Firma in Setting "complianceChecklist" als { [id]: { doneAt?, snoozedUntil? } }.
 */

export interface ComplianceTask {
  id: string;
  title: string;
  detail: string;
}

export const COMPLIANCE_TASKS: ComplianceTask[] = [
  { id: "gewerbe", title: "Gewerbe angemeldet und beim Finanzamt erfasst?", detail: "Gewerbeamt, danach Fragebogen zur steuerlichen Erfassung über ELSTER (Kleinunternehmerregelung wählen)." },
  { id: "lucid", title: "Im Verpackungsregister LUCID registriert?", detail: "Pflicht vor dem ersten Paket an Privatkunden (Verpackungsgesetz) - wird oft abgemahnt. Kostenlos auf lucid.verpackungsregister.org." },
  { id: "dual", title: "Versandverpackungen bei einem dualen System lizenziert?", detail: "Kartons, Füllmaterial und Klebeband an Privatkunden müssen lizenziert sein; die Menge meldest du auch bei LUCID." },
  { id: "widerruf", title: "Widerrufsbelehrung in Shop und Anzeigen?", detail: "Standardteile aus dem Katalog dürfen Privatkunden 14 Tage zurückgeben. Anfertigungen nach Kundenwunsch sind ausgenommen - das gehört in die Belehrung." },
  { id: "lizenzen", title: "Lizenzen deiner Modelle geprüft?", detail: "Modelle mit \"non-commercial\"-Lizenz und fremde Marken, Logos oder Figuren nicht verkaufen - häufigster Abmahngrund im 3D-Druck." },
  { id: "impressum", title: "Impressum und Datenschutzerklärung in jedem Shop?", detail: "Etsy, eBay, Kleinanzeigen (gewerblich) und eigene Website: Name, Anschrift, E-Mail (§ 5 DDG) plus Datenschutzerklärung." },
];

export interface ComplianceState {
  doneAt?: string;
  snoozedUntil?: string;
}
type StateMap = Record<string, ComplianceState>;

const KEY = "complianceChecklist";
const SNOOZE_DAYS = 14;

export async function getComplianceState(companyId: string): Promise<StateMap> {
  const row = await prisma.setting.findUnique({ where: { companyId_key: { companyId, key: KEY } } });
  if (!row) return {};
  try {
    const v = JSON.parse(row.value);
    return v && typeof v === "object" ? (v as StateMap) : {};
  } catch {
    return {};
  }
}

async function saveState(companyId: string, s: StateMap) {
  await prisma.setting.upsert({ where: { companyId_key: { companyId, key: KEY } }, create: { companyId, key: KEY, value: JSON.stringify(s) }, update: { value: JSON.stringify(s) } });
}

/** Offene Punkte (nicht erledigt, nicht zurückgestellt) - für "Heute zu tun". Rein, testbar. */
export function openComplianceTasks(state: StateMap, now: Date): ComplianceTask[] {
  return COMPLIANCE_TASKS.filter((t) => {
    const s = state[t.id];
    if (s?.doneAt) return false;
    if (s?.snoozedUntil && new Date(s.snoozedUntil) > now) return false;
    return true;
  });
}

export const complianceRouter = Router();
complianceRouter.use(requireAuth);

// ganze Liste mit Stand (für die Checkliste in der Hilfe)
complianceRouter.get("/", async (req, res) => {
  const state = await getComplianceState(req.auth!.companyId);
  res.json(COMPLIANCE_TASKS.map((t) => ({ ...t, doneAt: state[t.id]?.doneAt ?? null, snoozedUntil: state[t.id]?.snoozedUntil ?? null })));
});

// abhaken, zurückstellen oder wieder öffnen
complianceRouter.post("/:id", async (req, res) => {
  if (req.auth!.role !== "ADMIN") throw new HttpError(403, "Nur ein Administrator kann die Pflichten-Checkliste ändern.");
  const task = COMPLIANCE_TASKS.find((t) => t.id === req.params.id);
  if (!task) throw new HttpError(404, "Unbekannter Punkt");
  const { status } = z.object({ status: z.enum(["done", "snooze", "open"]) }).parse(req.body);
  const state = await getComplianceState(req.auth!.companyId);
  const now = new Date();
  state[task.id] = status === "done" ? { doneAt: now.toISOString() } : status === "snooze" ? { snoozedUntil: new Date(now.getTime() + SNOOZE_DAYS * 86_400_000).toISOString() } : {};
  await saveState(req.auth!.companyId, state);
  res.json({ id: task.id, ...state[task.id] });
});
