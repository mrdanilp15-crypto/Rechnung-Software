import { api } from "../api/client";
import { HelpTip } from "./HelpTip";

/** Standard-Warnhinweise (gleiche Schlüssel wie backend/src/modules/safety/warnings.ts) mit kurzer Beschriftung fürs Formular */
export const SAFETY_OPTIONS: { key: string; label: string; hint: string }[] = [
  { key: "NO_FOOD", label: "Nicht für Lebensmittel", hint: "Becher, Dosen, Ausstecher ..." },
  { key: "SMALL_PARTS", label: "Kleinteile, nicht unter 3 Jahren", hint: "alles, was verschluckt werden kann" },
  { key: "MAGNETS", label: "Enthält Magnete", hint: "z.B. Gridfinity, Boxen mit Magnetdeckel" },
  { key: "HEAT", label: "Nicht über 50 °C (PLA)", hint: "Auto, Spülmaschine, Heizung" },
  { key: "NOT_A_TOY", label: "Kein Spielzeug", hint: "Deko, Figuren für Erwachsene" },
  { key: "SHARP_EDGES", label: "Scharfe Kanten möglich", hint: "Werkzeughalter, technische Teile" },
];

export interface SafetyState {
  warnings: string[];
  note: string;
}

/** Abschnitt "Produktsicherheit" im Produktformular */
export function ProductSafetyFields({ value, onChange, sku }: { value: SafetyState; onChange: (v: SafetyState) => void; sku: string }) {
  const toggle = (k: string) => onChange({ ...value, warnings: value.warnings.includes(k) ? value.warnings.filter((x) => x !== k) : [...value.warnings, k] });
  return (
    <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/40 p-3 sm:p-4">
      <p className="text-sm font-medium flex items-center gap-1.5">Produktsicherheit <HelpTip topic="produktsicherheit" /></p>
      <p className="text-xs text-slate-500 mt-0.5">
        Pflicht beim Verkauf an Privatkunden (GPSR): Warnhinweise erscheinen auf dem Beilegzettel, auf Lieferschein und Rechnung und im Anzeigentext.
        {!sku.trim() && <span className="text-amber-700 dark:text-amber-400"> Tipp: Vergib oben eine Artikelnummer, sie dient als eindeutige Modellnummer.</span>}
      </p>
      <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {SAFETY_OPTIONS.map((o) => {
          const on = value.warnings.includes(o.key);
          return (
            <label key={o.key} className={`flex items-start gap-2.5 rounded-xl px-3 py-2 cursor-pointer text-sm ${on ? "bg-white dark:bg-slate-800 shadow ring-1 ring-brand" : "bg-white/60 dark:bg-slate-800/60"}`}>
              <input type="checkbox" checked={on} onChange={() => toggle(o.key)} className="mt-0.5 accent-[rgb(var(--brand))]" />
              <span className="min-w-0">
                <span className="block font-medium leading-tight">{o.label}</span>
                <span className="block text-xs text-slate-500">{o.hint}</span>
              </span>
            </label>
          );
        })}
      </div>
      <label className="block text-xs text-slate-500 mt-3 mb-1">Eigener Hinweis (optional)</label>
      <input value={value.note} onChange={(e) => onChange({ ...value, note: e.target.value })} maxLength={500} placeholder="z.B. Nur für trockene Innenräume." className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm" />
    </div>
  );
}

/** Anzeigentext (Hersteller, Modellnummer, Warnhinweise) holen und in die Zwischenablage kopieren. Gibt eine Meldung zurück. */
export async function copyListingText(productId: string): Promise<{ ok: boolean; message: string }> {
  try {
    const { data } = await api.get<{ text: string; missing: string[]; missingSku: boolean }>(`/safety/listing/${productId}`);
    await navigator.clipboard.writeText(data.text);
    const gaps = [...data.missing.map((m) => `${m} der Firma`), ...(data.missingSku ? ["Artikelnummer"] : [])];
    return { ok: true, message: gaps.length ? `Text kopiert - es fehlt noch: ${gaps.join(", ")}` : "Anzeigentext kopiert" };
  } catch {
    return { ok: false, message: "Text konnte nicht kopiert werden" };
  }
}
