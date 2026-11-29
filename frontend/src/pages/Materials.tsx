import { FormEvent, useEffect, useState } from "react";
import { api } from "../api/client";
import { SaveButton } from "../components/SaveButton";
import { EditPanel } from "../components/EditPanel";
import { useSaveStatus } from "../hooks/useSaveStatus";
import { InfoBox } from "../components/InfoBox";
import { useToast } from "../components/Toast";
import { Icon } from "../components/Icon";
import { useLocation } from "react-router-dom";
import { HIGHLIGHT, useScrollHighlight } from "../hooks/useScrollHighlight";
import { ReorderDialog } from "../components/ReorderDialog";
import { SkuField } from "../components/SkuField";
import { RowActionsMenu } from "../components/RowActionsMenu";

import { HelpTip } from "../components/HelpTip";
interface Material {
  amsMeasured?: boolean;
  amsSources?: string[];
  id: string;
  name: string;
  unit: string;
  stockQuantity: number;
  costPerUnitCents: number;
  supplierId?: string | null;
  minStock?: number | null;
  sku?: string | null;
  /** FILAMENT = Druckmaterial, PART = Zukaufteil (Schrauben, Magnete ...) */
  kind?: string;
}

const emptyForm = { kind: "FILAMENT", sku: "", name: "", unit: "g", stockQuantity: "0", initialCostEur: "", costPerUnitEur: "", supplierId: "", minStock: "" };
const emptyRestock = { quantity: "", totalCostEur: "", vendor: "" };

const formatEuro = (cents: number) => new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(cents / 100);
// Preis/Einheit liegt bei kleinen Einheiten (z.B. Gramm) oft deutlich unter einem Cent -
// mit der normalen 2-Nachkommastellen-Währungsformatierung würde das auf "0,00 €" runden.
const formatUnitPrice = (cents: number) =>
  new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(cents / 100);
const formatQty = (n: number) => new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 }).format(n);

export default function Materials() {
  const [materials, setMaterials] = useState<Material[]>([]);
  const highlighted = useScrollHighlight(new URLSearchParams(useLocation().search).get("material"), materials.length > 0, "material");
  const [showForm, setShowForm] = useState(false);
  // ?reorder=1 (aus "Heute zu tun") öffnet die Nachbestellliste sofort
  const [reorderOpen, setReorderOpen] = useState(() => new URLSearchParams(window.location.search).get("reorder") === "1");
  // Sprung aus Meldung/Startseite: ?material=<id> hebt das Material hervor, ?reorder=1 öffnet die Nachbestellliste (auch wenn die Seite schon offen ist)
  const location = useLocation();
  useEffect(() => {
    if (new URLSearchParams(location.search).get("reorder") === "1") setReorderOpen(true);
  }, [location.search]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [kindFilter, setKindFilter] = useState<"ALL" | "FILAMENT" | "PART">("ALL");
  const [restockingId, setRestockingId] = useState<string | null>(null);
  const [restockForm, setRestockForm] = useState(emptyRestock);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const createSave = useSaveStatus();
  const restockSave = useSaveStatus();
  const showToast = useToast();

  function load() {
    api.get("/materials").then((res) => setMaterials(res.data));
  }
  useEffect(load, []);
  useEffect(() => {
    api.get("/suppliers").then((res) => setSuppliers(res.data)).catch(() => setSuppliers([]));
  }, []);

  // ?new=1 (aus dem Schnellmenü): Formular zum Anlegen sofort öffnen
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("new") === "1") {
      startCreate();
      url.searchParams.delete("new"); // nicht erneut öffnen, wenn man den Reiter wechselt
      window.history.replaceState(null, "", url);
    }
    // nur beim Öffnen der Seite
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function startCreate() {
    setEditingId(null);
    setForm(emptyForm);
    setShowForm(true);
  }

  function startEdit(m: Material) {
    setEditingId(m.id);
    setForm({
      kind: m.kind ?? "FILAMENT",
      sku: m.sku ?? "",
      name: m.name,
      unit: m.unit,
      stockQuantity: String(m.stockQuantity),
      initialCostEur: "",
      costPerUnitEur: m.costPerUnitCents ? String(m.costPerUnitCents / 100) : "",
      supplierId: m.supplierId ?? "",
      minStock: m.minStock ? String(m.minStock) : "",
    });
    setShowForm(true);
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const stockQuantity = parseFloat(form.stockQuantity) || 0;
    const payload: Record<string, unknown> = { kind: form.kind, sku: form.sku.trim() || null, name: form.name, unit: form.unit, stockQuantity, supplierId: form.supplierId || null, minStock: parseFloat(form.minStock) > 0 ? parseFloat(form.minStock) : null };
    if (editingId) {
      if (form.costPerUnitEur) payload.costPerUnitCents = parseFloat(form.costPerUnitEur) * 100;
    } else {
      if (form.initialCostEur) payload.initialCostCents = Math.round(parseFloat(form.initialCostEur) * 100);
    }
    try {
      await createSave.run(() =>
        editingId ? api.patch(`/materials/${editingId}`, payload) : api.post("/materials", payload)
      );
      setForm(emptyForm);
      setEditingId(null);
      setShowForm(false);
      load();
      showToast(editingId ? "Material aktualisiert" : "Material angelegt", "success");
    } catch (err: any) {
      setError(err.response?.data?.error || "Fehler beim Speichern");
    }
  }

  function startRestock(m: Material) {
    setRestockingId(m.id);
    setRestockForm(emptyRestock);
  }

  async function handleRestock(e: FormEvent, material: Material) {
    e.preventDefault();
    setError(null);
    try {
      await restockSave.run(() =>
        api.post(`/materials/${material.id}/restock`, {
          quantity: parseFloat(restockForm.quantity),
          totalCostCents: Math.round(parseFloat(restockForm.totalCostEur) * 100),
          vendor: restockForm.vendor || undefined,
        })
      );
      setRestockingId(null);
      load();
      showToast(`${material.name} nachbestellt, Ausgabe automatisch angelegt`, "success");
    } catch (err: any) {
      setError(err.response?.data?.error || "Fehler beim Nachbestellen");
    }
  }

  async function handleArchive(m: Material) {
    if (!confirm(`Material "${m.name}" wirklich archivieren?`)) return;
    await api.delete(`/materials/${m.id}`);
    load();
    showToast(`${m.name} archiviert`, "success");
  }

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 mb-6">
        <h1 className="text-2xl font-semibold">Material<HelpTip topic="materials" className="ml-2" /></h1>
        <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
          <button onClick={() => setReorderOpen(true)} className="px-4 py-2 rounded text-sm border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700" title="Material unter dem Mindestbestand je Lieferant, mit vorbereiteter Bestell-E-Mail">
            Nachbestellliste{materials.filter((m) => !!m.minStock && m.minStock > 0 && m.stockQuantity <= m.minStock).length > 0 ? ` (${materials.filter((m) => !!m.minStock && m.minStock > 0 && m.stockQuantity <= m.minStock).length})` : ""}
          </button>
          <button onClick={startCreate} className="bg-brand hover:bg-brand-dark text-white px-4 py-2 rounded text-sm">
            Neues Material
          </button>
        </div>
      </div>

      <InfoBox title="Wozu dient Material?" defaultOpen>
        <p>Hier erfasst du <strong>Rohstoffe</strong>, die du selbst einkaufst (z.B. Filament) - getrennt von den Produkten, die du verkaufst.</p>
        <p>Trage beim Anlegen direkt ein, wie viel du hast und was du dafür insgesamt bezahlt hast (z.B. 1000g für 24,99€) - der Preis pro Einheit wird automatisch berechnet und eine passende Ausgabe angelegt (Finanzen → Ausgaben), du musst den Einkauf also nicht doppelt eintragen. Käufst du später nach, geht das genauso über <strong>"Nachbestellen"</strong>.</p>
<p><strong>Wichtig für die Kalkulation:</strong> Beim Nachbestellen rechnet die Software mit dem <em>gleitenden Durchschnittspreis</em>: Reste der alten Spule behalten ihren alten Preis, die neue Lieferung ihren neuen - daraus entsteht ein gemeinsamer Preis pro Einheit (z.B. 500 g Rest zu 0,02 € + 1000 g für 30 € ergeben rund 0,0267 €/g). Rabatte und Versandkosten gehören in den Gesamtpreis, damit der echte Einkaufspreis stimmt. Bei "Bearbeiten" kannst du den Preis auch von Hand korrigieren.</p>
        <p>Bei <strong>Produkte</strong> kannst du hinterlegen, wie viel von welchem Material ein Produkt pro Stück verbraucht (z.B. "15g Filament pro Druck"). Beim Erstellen einer Rechnung wird der Bestand hier automatisch entsprechend reduziert.</p>
        <p><strong>Zukaufteile</strong> (Schrauben, Magnete, Federn ...) legst du hier mit der Art <em>Zukaufteil</em> an: Einkaufspreis, Lieferant, Bestand und Mindestbestand wie beim Filament. Beim Produkt wählst du nur die Menge je verkaufter Einheit; der Preis kommt aus dem Lager, beim Verkauf wird abgebucht.</p>
      </InfoBox>

      {reorderOpen && <ReorderDialog onClose={() => setReorderOpen(false)} />}
      {error && !showForm && <p className="text-red-600 text-sm mb-4">{error}</p>}

      {showForm && (
        <EditPanel
          title={editingId ? "Material bearbeiten" : "Neues Material"}
          subtitle={editingId ? form.name : undefined}
          onClose={() => { setShowForm(false); setEditingId(null); setError(null); }}
          onSubmit={handleCreate}
          status={createSave.status}
          saveLabel={editingId ? "Speichern" : "Anlegen"}
          error={error}
        >
         <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-3">
            <label className="block text-sm mb-1">Art<HelpTip topic="purchased" className="ml-1.5" /></label>
            <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-600 overflow-hidden text-sm" role="radiogroup" aria-label="Art des Materials">
              {([["FILAMENT", "Druckmaterial (Filament)"], ["PART", "Zukaufteil (Schrauben, Magnete ...)"]] as const).map(([k, label]) => (
                <button key={k} type="button" role="radio" aria-checked={form.kind === k} onClick={() => setForm((f) => ({ ...f, kind: k, unit: k === "PART" && (f.unit === "g" || f.unit === "kg") ? "Stk." : k === "FILAMENT" && f.unit === "Stk." ? "g" : f.unit }))} className={`px-3 py-2 ${form.kind === k ? "bg-brand text-white" : "bg-white dark:bg-slate-800"}`}>{label}</button>
              ))}
            </div>
            <p className="text-xs text-slate-500 mt-1">{form.kind === "PART" ? "Zukaufteile kaufst du fertig ein und verbaust sie: Preis, Lieferant und Bestand pflegst du hier, beim Produkt wählst du nur die Menge je verkaufter Einheit (ohne Ausschuss, nicht je Druckplatte). Beim Verkauf werden sie abgebucht." : "Druckmaterial wird gedruckt: Verbrauch in Gramm je Platte, mit Ausschuss, Spulen und AMS-Zuordnung."}</p>
          </div>
          <SkuField kind="materials" value={form.sku} onChange={(v) => setForm((f) => ({ ...f, sku: v }))} selfId={editingId} />
          <div>
            <label className="block text-sm mb-1">Name *</label>
            <input required placeholder="z.B. PLA Filament schwarz" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800" />
          </div>
          <div>
            <label className="block text-sm mb-1">Einheit</label>
            <input placeholder="z.B. g, kg, Stk., m" value={form.unit} onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))} className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800" />
            <p className="text-xs text-slate-500 mt-1">Wähl die kleinste Einheit, die du beim Verbrauch pro Produkt eintippen willst - bei Filament z.B. <strong>g</strong> statt kg, da ein Druck oft nur wenige Gramm braucht.</p>
          </div>
          <div>
            <label className="block text-sm mb-1">{editingId ? "Bestand (Korrektur)" : "Aktueller Bestand"}</label>
            <input type="number" step="any" min="0" value={form.stockQuantity} onFocus={(e) => e.target.select()} onChange={(e) => setForm((f) => ({ ...f, stockQuantity: e.target.value }))} className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800" />
            <p className="text-xs text-slate-500 mt-1">{editingId ? "Nur ändern, wenn du nachgezählt/-gewogen haben (z.B. Spule wiegen minus Leerspule). Normalerweise bucht die Software den Verbrauch selbst." : "Menge in der oben gewählten Einheit, z.B. 1000 für eine 1-kg-Spule bei Einheit g."}</p>
          </div>
          {editingId ? (
            <div>
              <label className="block text-sm mb-1">Preis pro Einheit (€, Korrektur)</label>
              <input type="number" step="any" min="0" placeholder="z.B. 0,025" value={form.costPerUnitEur} onFocus={(e) => e.target.select()} onChange={(e) => setForm((f) => ({ ...f, costPerUnitEur: e.target.value }))} className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800" />
              <p className="text-xs text-slate-500 mt-1">Preis je {form.unit || "Einheit"}. Beispiel: 1 kg für 24,99 € = 0,02499 € pro g. Dieser Preis fließt in die Produktkalkulation ein.</p>
            </div>
          ) : (
            <div>
              <label className="block text-sm mb-1">Gesamtpreis dafür (€, optional)</label>
              <input type="number" step="0.01" min="0" placeholder="z.B. 24,99" value={form.initialCostEur} onFocus={(e) => e.target.select()} onChange={(e) => setForm((f) => ({ ...f, initialCostEur: e.target.value }))} className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800" />
              <p className="text-xs text-slate-500 mt-1">Was du für den oben angegebenen Bestand insgesamt bezahlt hast - der Preis/Einheit wird automatisch berechnet, eine Ausgabe automatisch angelegt.</p>
            </div>
          )}
          <div>
            <label className="block text-sm mb-1">Mindestbestand (optional)</label>
            <input type="number" step="any" min="0" placeholder={`z.B. 500 ${form.unit || ""}`.trim()} value={form.minStock} onFocus={(e) => e.target.select()} onChange={(e) => setForm((f) => ({ ...f, minStock: e.target.value }))} className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800" />
            <p className="text-xs text-slate-500 mt-1">Fällt der Bestand auf diese Menge oder darunter, bekommst du eine Meldung (Startseite, Push aufs Handy). Leer lassen = keine Meldung.</p>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-sm mb-1">Lieferant (optional)</label>
            <select value={form.supplierId} onChange={(e) => setForm((f) => ({ ...f, supplierId: e.target.value }))} className="w-full sm:max-w-sm px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800">
              <option value="">Kein Lieferant</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <p className="text-xs text-slate-500 mt-1">Wo du dieses Material normalerweise kaufst. Nachbestellungen werden auf diesen Lieferanten gebucht (Lieferanten pflegst du unter Katalog → Lieferanten).</p>
          </div>
         </div>
        </EditPanel>
      )}

      {materials.some((m) => m.kind === "PART") && (
        <div className="flex gap-2 mb-3 text-sm" role="group" aria-label="Materialart filtern">
          {([["ALL", "Alle"], ["FILAMENT", "Druckmaterial"], ["PART", "Zukaufteile"]] as const).map(([k, label]) => (
            <button key={k} type="button" onClick={() => setKindFilter(k)} aria-pressed={kindFilter === k} className={`px-3.5 py-1.5 rounded-full text-xs font-medium ${kindFilter === k ? "bg-slate-900 text-white" : "bg-white text-slate-600 shadow"}`}>{label}</button>
          ))}
        </div>
      )}
      <div className="bg-white dark:bg-slate-800 rounded-3xl shadow divide-y divide-slate-100 dark:divide-slate-700">
        {materials.filter((m) => kindFilter === "ALL" || (m.kind ?? "FILAMENT") === kindFilter).map((m) => {
          const low = !!m.minStock && m.minStock > 0 && m.stockQuantity <= m.minStock;
          const stockValue = (
            <span className={m.stockQuantity < 0 ? "text-red-600 font-medium" : ""}>
              {formatQty(m.stockQuantity)} {m.unit}
              {low && <span className="ml-2 text-xs px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 font-normal" title={`Mindestbestand ${formatQty(m.minStock!)} ${m.unit}`}>wenig</span>}
            </span>
          );
          const actions = (
            <div className="flex gap-2 justify-end items-center">
              <a href={`/q/material/${m.id}`} className="hidden md:inline-flex px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-xs font-medium whitespace-nowrap" title="QR-Etikett drucken und einzelne Spulen verwalten">QR / Spulen</a>
              <button onClick={() => startRestock(m)} className="px-3 py-1.5 rounded-full bg-slate-900 hover:bg-slate-700 text-white text-xs font-medium whitespace-nowrap">Nachbestellen</button>
              <RowActionsMenu
                actions={[
                  { label: "QR-Etikett und Spulen", onClick: () => { window.location.href = `/q/material/${m.id}`; } },
                  { label: "Bearbeiten", onClick: () => startEdit(m) },
                  { label: "Archivieren", onClick: () => handleArchive(m), danger: true },
                ]}
              />
            </div>
          );
          return (
          <div key={m.id} id={`material-${m.id}`} className={`scroll-mt-24 first:rounded-t-3xl last:rounded-b-3xl ${highlighted === m.id ? HIGHLIGHT : ""}`}>
            {/* Eine Zeile je Material (alle Bildschirme): Symbol, Name, Bestand, Preis, Aktionen */}
            <div className="flex flex-col md:grid md:grid-cols-[1fr_130px_120px_auto] md:items-center gap-2 md:gap-4 px-4 py-3 text-sm">
              <span className="min-w-0 flex items-center gap-3"><span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${low || m.stockQuantity < 0 ? "bg-rose-50 text-rose-600" : m.kind === "PART" ? "bg-violet-50 text-violet-600" : "bg-pink-50 text-pink-600"}`}><Icon name={m.kind === "PART" ? "cube" : "filament"} className="w-5 h-5" /></span><span className="min-w-0 flex-1"><span className="block font-medium truncate">{m.name}{m.kind === "PART" && <span className="ml-2 text-xs px-1.5 py-0.5 rounded bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300 font-normal">Zukaufteil</span>}{m.amsMeasured && <span className="ml-2 text-xs px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 font-normal" title={(m.amsSources ?? []).join(", ") + " - der Verbrauch wird aus dem AMS gemessen und automatisch abgebucht, nicht über Rechnungs-Rezepte"}>AMS-gemessen</span>}</span>{(m.sku || m.supplierId) && <span className="block text-xs text-slate-500 truncate">{[m.sku, suppliers.find((s) => s.id === m.supplierId)?.name].filter(Boolean).join(" · ")}</span>}</span></span>
              <span className="pl-[3.25rem] md:pl-0 flex md:block justify-between gap-3 md:text-right"><span className="md:hidden text-slate-500">Bestand</span><span className="font-semibold">{stockValue}</span></span>
              <span className="pl-[3.25rem] md:pl-0 flex md:block justify-between gap-3 md:text-right text-slate-500"><span className="md:hidden">Preis</span><span>{formatUnitPrice(m.costPerUnitCents)}/{m.unit}</span></span>
              {actions}
            </div>
            {restockingId === m.id && (
              <form onSubmit={(e) => handleRestock(e, m)} className="grid grid-cols-1 sm:grid-cols-4 gap-3 px-4 py-3 bg-slate-50 dark:bg-slate-900/40 border-t border-slate-100 dark:border-slate-700">
                <div>
                  <label className="block text-sm mb-1">Menge ({m.unit})</label>
                  <input required type="number" step="any" min="0.01" value={restockForm.quantity} onFocus={(e) => e.target.select()} onChange={(e) => setRestockForm((f) => ({ ...f, quantity: e.target.value }))} className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800" />
                </div>
                <div>
                  <label className="block text-sm mb-1">Gesamtpreis (€)</label>
                  <input required type="number" step="0.01" min="0" value={restockForm.totalCostEur} onFocus={(e) => e.target.select()} onChange={(e) => setRestockForm((f) => ({ ...f, totalCostEur: e.target.value }))} className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800" />
                </div>
                <div>
                  <label className="block text-sm mb-1">Händler (optional)</label>
                  <input value={restockForm.vendor} onChange={(e) => setRestockForm((f) => ({ ...f, vendor: e.target.value }))} className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800" />
                </div>
                <div className="flex items-end gap-2">
                  <SaveButton status={restockSave.status} className="flex-1 bg-brand hover:bg-brand-dark text-white py-2 rounded justify-center">Buchen</SaveButton>
                  <button type="button" onClick={() => setRestockingId(null)} className="px-3 py-2 rounded bg-slate-200 dark:bg-slate-700">✕</button>
                </div>
              </form>
            )}
          </div>
          );
        })}
        {materials.length === 0 && <p className="px-4 py-6 text-center text-slate-500">Kein Material erfasst.</p>}
      </div>
    </div>
  );
}
