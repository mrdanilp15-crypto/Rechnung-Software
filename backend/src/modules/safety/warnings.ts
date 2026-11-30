/**
 * Produktsicherheit nach GPSR (Verordnung (EU) 2023/988): Herstellerangaben, eindeutige Produktkennzeichnung (Artikelnummer)
 * und Warnhinweise. Daraus entstehen der Beilegzettel fürs Paket, der Block "Produktsicherheit" auf Lieferschein und Rechnung
 * und der kopierbare Text für Online-Anzeigen. Reine Funktionen (testbar), die Datenbank liest der Router.
 */

/** Standard-Warnhinweise für 3D-Druck-Teile (Schlüssel werden beim Produkt gespeichert). */
export const SAFETY_WARNINGS = {
  NO_FOOD: "Nicht für den Kontakt mit Lebensmitteln geeignet.",
  SMALL_PARTS: "Achtung: Enthält Kleinteile. Nicht für Kinder unter 3 Jahren geeignet - Erstickungsgefahr.",
  MAGNETS: "Enthält Magnete. Außer Reichweite von Kindern aufbewahren - verschluckte Magnete können schwere Verletzungen verursachen.",
  HEAT: "Nicht über 50 °C erwärmen (z.B. im Auto in der Sonne, Spülmaschine) - Verformungsgefahr.",
  NOT_A_TOY: "Kein Spielzeug.",
  SHARP_EDGES: "Kann scharfe Kanten haben - vorsichtig handhaben.",
} as const;

export type SafetyWarningKey = keyof typeof SAFETY_WARNINGS;
export const SAFETY_WARNING_KEYS = Object.keys(SAFETY_WARNINGS) as SafetyWarningKey[];

export interface SafetyCompany {
  name: string;
  legalForm?: string | null;
  street?: string | null;
  postalCode?: string | null;
  city?: string | null;
  country?: string | null;
  email?: string | null;
  website?: string | null;
}

export interface SafetyProduct {
  id: string;
  name: string;
  sku?: string | null;
  safetyWarnings?: string[] | null;
  safetyNote?: string | null;
}

/** Herstellerangabe in einer Zeile: Name, Postanschrift, elektronische Adresse (Art. 9 Abs. 6 GPSR). */
export function manufacturerLine(c: SafetyCompany): string {
  const name = [c.name, c.legalForm].filter(Boolean).join(" ");
  const place = [c.postalCode, c.city].filter(Boolean).join(" ");
  const address = [c.street, place, c.country && c.country !== "DE" ? c.country : null].filter(Boolean).join(", ");
  return [name, address, c.email, c.website].filter((x) => x && String(x).trim()).join(" · ");
}

/** Was in der Herstellerangabe noch fehlt (für einen Hinweis in der App). */
export function missingManufacturerInfo(c: SafetyCompany): string[] {
  const missing: string[] = [];
  if (!c.street || !c.postalCode || !c.city) missing.push("Anschrift");
  if (!c.email && !c.website) missing.push("E-Mail oder Website");
  return missing;
}

/** Warnhinweise eines Produkts als Sätze (Standard-Hinweise in fester Reihenfolge, dann der eigene Zusatz). */
export function productWarnings(p: SafetyProduct): string[] {
  const chosen = new Set(p.safetyWarnings ?? []);
  const list: string[] = SAFETY_WARNING_KEYS.filter((k) => chosen.has(k)).map((k) => SAFETY_WARNINGS[k]);
  const note = p.safetyNote?.trim();
  if (note) list.push(note);
  return list;
}

/**
 * Welche Produkte stecken in den Positionen eines Belegs? Über die gespeicherte Produkt-ID, sonst (Aufträge und Lieferscheine
 * merken sich kein Produkt) über den Namen: die Positionsbeschreibung beginnt mit dem Produktnamen (längster Name gewinnt).
 * Jedes Produkt nur einmal, in der Reihenfolge der Positionen.
 */
export function matchItemProducts<P extends SafetyProduct>(items: { description: string; productId?: string | null }[], products: P[]): P[] {
  const byId = new Map(products.map((p) => [p.id, p]));
  const byName = [...products].filter((p) => p.name.trim().length >= 3).sort((a, b) => b.name.length - a.name.length);
  const seen = new Set<string>();
  const out: P[] = [];
  for (const it of items) {
    let hit = it.productId ? byId.get(it.productId) : undefined;
    if (!hit) {
      const d = it.description.trim().toLowerCase();
      hit = byName.find((p) => {
        const n = p.name.trim().toLowerCase();
        return d === n || (d.startsWith(n) && /[\s,:(\-–·/]/.test(d.charAt(n.length)));
      });
    }
    if (hit && !seen.has(hit.id)) {
      seen.add(hit.id);
      out.push(hit);
    }
  }
  return out;
}

/** Eine Zeile je Produkt: "Name (Art.-Nr. X): Hinweis Hinweis" */
function productLine(p: SafetyProduct): string {
  const id = p.sku?.trim() ? ` (Art.-Nr. ${p.sku.trim()})` : "";
  const w = productWarnings(p);
  return `${p.name}${id}${w.length ? `: ${w.join(" ")}` : ""}`;
}

/**
 * Block "Produktsicherheit" für Lieferschein und Rechnung - nur wenn mindestens ein Produkt Warnhinweise hat
 * (sonst bleibt der Beleg wie bisher). Herstellerangabe plus je Produkt Kennzeichnung und Hinweise.
 */
export function documentSafetyText(company: SafetyCompany, products: SafetyProduct[]): string | null {
  const withWarnings = products.filter((p) => productWarnings(p).length > 0);
  if (withWarnings.length === 0) return null;
  return [`Hersteller: ${manufacturerLine(company)}`, ...withWarnings.map(productLine)].join("\n");
}

/** Text für Online-Anzeigen (Etsy, eBay, Kleinanzeigen): Hersteller, Kennzeichnung, Warnhinweise. */
export function listingText(company: SafetyCompany, p: SafetyProduct): string {
  const lines = ["Herstellerangaben (Produktsicherheit / GPSR)", `Hersteller: ${manufacturerLine(company)}`];
  lines.push(`Produkt: ${p.name}${p.sku?.trim() ? ` · Artikel-/Modellnummer: ${p.sku.trim()}` : ""}`);
  const w = productWarnings(p);
  if (w.length) {
    lines.push("", "Sicherheits- und Warnhinweise:");
    for (const x of w) lines.push(`- ${x}`);
  }
  return lines.join("\n");
}
