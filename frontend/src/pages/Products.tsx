import { Link } from "react-router-dom";
import { Fragment, FormEvent, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import Fuse from "fuse.js";
import { api } from "../api/client";
import { EditPanel } from "../components/EditPanel";
import { GrossPriceField } from "../components/AmountTaxFields";
import { useSaveStatus } from "../hooks/useSaveStatus";
import { useToast } from "../components/Toast";
import { RowActionsMenu } from "../components/RowActionsMenu";
import { ProductSafetyFields, copyListingText, type SafetyState } from "../components/ProductSafety";
import { SearchPill } from "../components/SearchPill";
import { useLocation } from "react-router-dom";
import { HIGHLIGHT, useScrollHighlight } from "../hooks/useScrollHighlight";
import { Icon } from "../components/Icon";
import { SkuField } from "../components/SkuField";
import { ProductStockDialog } from "../components/ProductStockDialog";
import { ProductParts } from "../components/ProductParts";
import { aggregateRows, newPartKey, type PartRow } from "../lib/parts";
import { ProductFiles, type Applied3mf } from "../components/ProductFiles";
import { calcCost, feesAt, sollParts, type CostRates, type PriceTier, type PrinterCosts } from "../lib/cost";

import { HelpTip } from "../components/HelpTip";
interface Material {
  id: string;
  name: string;
  unit: string;
  costPerUnitCents?: number;
  /** FILAMENT (Druckmaterial) oder PART (Zukaufteil wie Schrauben, Magnete) */
  kind?: string;
}

type Rates = CostRates;
interface PrinterOption extends PrinterCosts {
  id: string;
  name: string;
}
interface ProductMaterial {
  materialId: string;
  quantityPerUnit: number;
  costOverrideCents?: number | null;
  material: Material;
}
interface Product {
  id: string;
  sku?: string;
  name: string;
  description?: string;
  unit: string;
  unitPriceCents: number;
  vatRateBps: number;
  printTimeMinutes?: number;
  laborMinutes?: number;
  printerId?: string | null;
  setupMinutes?: number;
  packagingCents?: number;
  extraMaterialPercent?: number;
  priceTiers?: PriceTier[] | null;
  piecesPerPlate?: number;
  imageDocumentId?: string | null;
  safetyWarnings?: string[];
  safetyNote?: string | null;
  extraCosts?: { label: string; amountCents: number; quantity?: number; unitCents?: number }[] | null;
  trackStock?: boolean;
  stockQuantity?: number;
  stockMin?: number | null;
  parts?: { id: string; name: string; documentId: string | null; fileName: string | null; quantityPerProduct: number; piecesPerPlate: number; printMinutes: number; materials: { materialId: string; quantity: number }[] }[];
  materials: ProductMaterial[];
}
/** Ist-Werte aus Drucken, die Aufträgen mit diesem Produkt zugeordnet sind (GET /production/product-actuals) */
interface ProductActual {
  productId: string;
  orders: number;
  quantity: number;
  materialCents: number;
  machineCents: number;
}
interface TierRow {
  minQuantity: string;
  priceEur: string;
}
interface MaterialUsageRow {
  materialId: string;
  quantityPerUnit: string; // je Druckplatte (Slicer-Angabe); gespeichert wird je Stück = Platte / Stück pro Platte
  override: string; // eigener Preis je Material-Einheit in Euro (leer = Lagerpreis)
}
interface ExtraRow {
  label: string;
  /** Preis je Stück des Zukaufteils (oder Pauschalbetrag) in Euro */
  amountEur: string;
  /** Anzahl je verkaufter Einheit, z.B. 4 Schrauben */
  qty: string;
}
/** Kosten dieser Zeile je verkaufter Einheit in Cent */
const rowCents = (r: ExtraRow) => Math.round((parseFloat(r.qty.replace(",", ".")) || 1) * (parseFloat(r.amountEur) || 0) * 100);

const EXTRA_SUGGESTIONS = ["Schrauben", "Magnete", "Gewindeeinsätze", "Feder", "Karabiner / Schlüsselring", "Kugellager", "LED / Elektronik", "Gummifüße", "Lackieren / Bemalen", "Klarlack", "Schleifen / Spachteln", "Montage", "Geschenkverpackung"];
/** Zahl für ein Eingabefeld: ohne Rechenrauschen (z.B. 0.30000000000000004) */
const field = (n: number) => String(Math.round(n * 10000) / 10000);

const emptyForm = { trackStock: false, stockMin: "", sku: "", name: "", description: "", unit: "Stk.", unitPriceEur: "0.00", vatRateBps: 1900, printTimeMinutes: "", laborMinutes: "", printerId: "", setupMinutes: "", packagingEur: "", extraMaterialPercent: "", piecesPerPlate: "1" };

export default function Products() {
  const { t } = useTranslation();
  const [products, setProducts] = useState<Product[]>([]);
  // Sprung aus "Heute zu tun" (Lager knapp): ?product=<id> scrollt zum Produkt und hebt es hervor
  const highlighted = useScrollHighlight(new URLSearchParams(useLocation().search).get("product"), products.length > 0, "product");
  const [stockFor, setStockFor] = useState<Product | null>(null);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [query, setQuery] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [materialRows, setMaterialRows] = useState<MaterialUsageRow[]>([]);
  // Zukaufteile aus dem Lager (Materialart PART): Menge je verkaufter Einheit (nicht je Druckplatte), ohne Ausschuss
  const [stockPartRows, setStockPartRows] = useState<MaterialUsageRow[]>([]);
  // Bauteile (Produkt aus mehreren 3MF): ihre Summe bestimmt Druckzeit und Material des Produkts
  const [partRows, setPartRows] = useState<PartRow[]>([]);
  const partsMode = partRows.length > 0;
  const [error, setError] = useState<string | null>(null);
  const [rates, setRates] = useState<Rates>({ machineRateCentsPerHour: 0, laborRateCentsPerHour: 0, materialWastePercent: 5, targetMarginPercent: 30, electricityCentsPerKwh: 35, overheadPercent: 5, failRatePercent: 5, platformFeePercent: 0, priceRounding: "NONE", minPriceCents: 0 });
  const [printers, setPrinters] = useState<PrinterOption[]>([]);
  const [actuals, setActuals] = useState<Map<string, ProductActual>>(new Map());
  const [tierRows, setTierRows] = useState<TierRow[]>([]);
  const [calcQty, setCalcQty] = useState("1");
  const [extraRows, setExtraRows] = useState<ExtraRow[]>([]);
  // Kleinunternehmer (§19 UStG): keine USt. - Netto/Brutto/Steuersatz würden nur verwirren
  const [smallBusiness, setSmallBusiness] = useState(false);
  const { status, run } = useSaveStatus();
  const showToast = useToast();
  const [safety, setSafety] = useState<SafetyState>({ warnings: [], note: "" });

  function load() {
    api.get("/products").then((res) => setProducts(res.data));
  }
  useEffect(load, []);
  useEffect(() => {
    api.get("/materials").then((res) => setMaterials(res.data));
    api.get("/companies/me").then((res) => {
      setSmallBusiness(!!res.data.isSmallBusiness);
      setRates({
        machineRateCentsPerHour: res.data.machineRateCentsPerHour ?? 0,
        laborRateCentsPerHour: res.data.laborRateCentsPerHour ?? 0,
        materialWastePercent: res.data.materialWastePercent ?? 5,
        targetMarginPercent: res.data.targetMarginPercent ?? 30,
        electricityCentsPerKwh: res.data.electricityCentsPerKwh ?? 35,
        overheadPercent: res.data.overheadPercent ?? 5,
        failRatePercent: res.data.failRatePercent ?? 5,
        platformFeePercent: res.data.platformFeePercent ?? 0,
        priceRounding: res.data.priceRounding ?? "NONE",
        minPriceCents: res.data.minPriceCents ?? 0,
      });
    });
    api.get("/printers").then((res) => setPrinters(res.data));
    api.get("/production/product-actuals").then((res) => setActuals(new Map((res.data as ProductActual[]).map((a) => [a.productId, a])))).catch(() => undefined);
  }, []);

  const fuse = useMemo(() => new Fuse(products, { keys: ["name", "sku", "description"], threshold: 0.35 }), [products]);
  const filtered = query ? fuse.search(query).map((r) => r.item) : products;

  // Mit Bauteilen gilt deren Summe: Druckzeit und Materialverbrauch im Formular folgen den Bauteilen (eigene Preise je Material bleiben erhalten)
  useEffect(() => {
    if (partRows.length === 0) return;
    const agg = aggregateRows(partRows);
    setForm((f) => ({ ...f, printTimeMinutes: String(agg.printMinutes), piecesPerPlate: "1" }));
    setMaterialRows((prev) => agg.materials.map((m) => ({ materialId: m.materialId, quantityPerUnit: String(m.quantity), override: prev.find((x) => x.materialId === m.materialId)?.override ?? "" })));
  }, [partRows]);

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
    setSafety({ warnings: [], note: "" });
    setMaterialRows([]);
    setStockPartRows([]);
    setPartRows([]);
    setTierRows([]);
    setExtraRows([]);
    setCalcQty("1");
    setShowForm(true);
  }

  function startEdit(p: Product) {
    setEditingId(p.id);
    setSafety({ warnings: p.safetyWarnings ?? [], note: p.safetyNote ?? "" });
    const n = p.piecesPerPlate && p.piecesPerPlate > 1 ? p.piecesPerPlate : 1; // gespeichert wird je Stück, angezeigt je Druckplatte
    setForm({
      sku: p.sku || "",
      name: p.name,
      description: p.description || "",
      unit: p.unit,
      unitPriceEur: (p.unitPriceCents / 100).toFixed(2),
      vatRateBps: p.vatRateBps,
      printTimeMinutes: p.printTimeMinutes ? field(p.printTimeMinutes * n) : "",
      laborMinutes: p.laborMinutes ? String(p.laborMinutes) : "",
      printerId: p.printerId ?? "",
      setupMinutes: p.setupMinutes ? String(p.setupMinutes) : "",
      packagingEur: p.packagingCents ? String(p.packagingCents / 100) : "",
      extraMaterialPercent: p.extraMaterialPercent ? String(p.extraMaterialPercent) : "",
      piecesPerPlate: String(n),
      trackStock: !!p.trackStock,
      stockMin: p.stockMin != null ? String(p.stockMin) : "",
    });
    setExtraRows((p.extraCosts ?? []).map((x) => (x.quantity && x.unitCents != null ? { label: x.label, qty: String(x.quantity), amountEur: (x.unitCents / 100).toFixed(2) } : { label: x.label, qty: "1", amountEur: (x.amountCents / 100).toFixed(2) })));
    setTierRows((p.priceTiers ?? []).map((t) => ({ minQuantity: String(t.minQuantity), priceEur: (t.unitPriceCents / 100).toFixed(2) })));
    setCalcQty("1");
    setStockPartRows(p.materials.filter((m) => m.material.kind === "PART").map((m) => ({ materialId: m.materialId, quantityPerUnit: field(m.quantityPerUnit), override: m.costOverrideCents != null ? field(m.costOverrideCents / 100) : "" })));
    setMaterialRows(p.materials.filter((m) => m.material.kind !== "PART").map((m) => ({ materialId: m.materialId, quantityPerUnit: field(m.quantityPerUnit * n), override: m.costOverrideCents != null ? field(m.costOverrideCents / 100) : "" })));
    setPartRows((p.parts ?? []).map((x) => ({ key: newPartKey(), name: x.name, qty: String(x.quantityPerProduct), pieces: String(x.piecesPerPlate), minutes: String(x.printMinutes), documentId: x.documentId, fileName: x.fileName, materials: (x.materials ?? []).map((m) => ({ materialId: m.materialId, quantity: String(m.quantity) })) })));
    setShowForm(true);
  }

  /** Bisherige Einzelwerte des Produkts (Druckzeit/Material je Platte) als erstes Bauteil übernehmen und auf Bauteile umstellen. */
  function startParts() {
    const rows = materialRows.filter((r) => r.materialId && parseFloat(r.quantityPerUnit) > 0).map((r) => ({ materialId: r.materialId, quantity: r.quantityPerUnit }));
    setPartRows([{ key: newPartKey(), name: form.name ? form.name + " - Teil 1" : "Teil 1", qty: "1", pieces: form.piecesPerPlate || "1", minutes: form.printTimeMinutes, documentId: null, fileName: null, materials: rows }]);
  }

  /** Werte einer 3MF als Bauteil übernehmen (neues oder vorhandenes). */
  function applyPart(target: string, name: string, r: Applied3mf, file: { documentId: string; fileName: string }) {
    const mats = r.rows.map((x) => ({ materialId: x.materialId, quantity: String(x.quantity) }));
    setPartRows((prev) =>
      target === "new"
        ? [...prev, { key: newPartKey(), name, qty: "1", pieces: String(r.pieces ?? 1), minutes: String(r.printMinutes), documentId: file.documentId, fileName: file.fileName, materials: mats }]
        : prev.map((p) => (p.key === target ? { ...p, minutes: String(r.printMinutes), pieces: r.pieces ? String(r.pieces) : p.pieces, documentId: file.documentId, fileName: file.fileName, materials: mats } : p))
    );
  }

  function addMaterialRow() {
    if (filamentMats.length === 0) return;
    setMaterialRows((rows) => [...rows, { materialId: filamentMats[0].id, quantityPerUnit: "", override: "" }]);
  }
  function addStockPartRow() {
    if (partMats.length === 0) return;
    setStockPartRows((rows) => [...rows, { materialId: partMats[0].id, quantityPerUnit: "1", override: "" }]);
  }
  // Werte aus einer fertig geslicten 3MF: Druckzeit und Materialverbrauch gelten für die ganze Platte
  function applyFrom3mf(r: Applied3mf) {
    setForm((f) => ({ ...f, printTimeMinutes: String(r.printMinutes), ...(r.pieces ? { piecesPerPlate: String(r.pieces) } : {}) }));
    setMaterialRows(r.rows.map((x) => ({ materialId: x.materialId, quantityPerUnit: field(x.quantity), override: "" })));
  }

  function updateMaterialRow(idx: number, patch: Partial<MaterialUsageRow>) {
    setMaterialRows((rows) => rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }
  function removeMaterialRow(idx: number) {
    setMaterialRows((rows) => rows.filter((_, i) => i !== idx));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const validMaterialRows = materialRows.filter((r) => r.materialId && parseFloat(r.quantityPerUnit) > 0);
    const n = pieces; // Zeit und Material sind je Druckplatte erfasst, gespeichert wird je Stück
    const payload = {
      trackStock: form.trackStock,
      stockMin: form.trackStock && parseFloat(form.stockMin.replace(",", ".")) > 0 ? parseFloat(form.stockMin.replace(",", ".")) : null,
      sku: form.sku || undefined,
      name: form.name,
      description: form.description || undefined,
      safetyWarnings: safety.warnings,
      safetyNote: safety.note.trim() || null,
      unit: form.unit,
      unitPriceCents: Math.round(parseFloat(form.unitPriceEur) * 100),
      vatRateBps: form.vatRateBps,
      printTimeMinutes: (parseFloat(form.printTimeMinutes) || 0) / n,
      piecesPerPlate: n,
      extraCosts: extraRows.filter((x) => x.label.trim() && rowCents(x) > 0).map((x) => { const q = parseFloat(x.qty.replace(",", ".")) || 1; return { label: x.label.trim(), amountCents: rowCents(x), ...(q !== 1 ? { quantity: q, unitCents: Math.round((parseFloat(x.amountEur) || 0) * 100) } : {}) }; }),
      laborMinutes: parseFloat(form.laborMinutes) || 0,
      printerId: form.printerId || null,
      setupMinutes: parseFloat(form.setupMinutes) || 0,
      packagingCents: Math.round((parseFloat(form.packagingEur) || 0) * 100),
      extraMaterialPercent: parseFloat(form.extraMaterialPercent) || 0,
      priceTiers: tierRows
        .map((r) => ({ minQuantity: parseFloat(r.minQuantity), unitPriceCents: Math.round((parseFloat(r.priceEur) || 0) * 100) }))
        .filter((r) => r.minQuantity >= 2 && r.unitPriceCents > 0),
      parts: partRows.filter((p) => p.name.trim()).map((p) => ({
        name: p.name.trim(),
        documentId: p.documentId,
        fileName: p.fileName,
        quantityPerProduct: parseFloat(p.qty.replace(",", ".")) > 0 ? parseFloat(p.qty.replace(",", ".")) : 1,
        piecesPerPlate: Math.max(1, Math.round(parseFloat(p.pieces) || 1)),
        printMinutes: parseFloat(p.minutes.replace(",", ".")) || 0,
        materials: p.materials.filter((m) => m.materialId && parseFloat(m.quantity) > 0).map((m) => ({ materialId: m.materialId, quantity: parseFloat(m.quantity.replace(",", ".")) })),
      })),
      materials: [
        ...validMaterialRows.map((r) => ({ materialId: r.materialId, quantityPerUnit: parseFloat(r.quantityPerUnit) / n, costOverrideCents: r.override.trim() !== "" && parseFloat(r.override) >= 0 ? parseFloat(r.override) * 100 : null })),
        // Zukaufteile: Menge je verkaufter Einheit, nicht durch die Stück pro Platte geteilt
        ...stockPartRows.filter((r) => r.materialId && parseFloat(r.quantityPerUnit.replace(",", ".")) > 0).map((r) => ({ materialId: r.materialId, quantityPerUnit: parseFloat(r.quantityPerUnit.replace(",", ".")), costOverrideCents: r.override.trim() !== "" && parseFloat(r.override) >= 0 ? parseFloat(r.override) * 100 : null })),
      ],
    };
    try {
      await run(async () => {
        if (editingId) {
          await api.patch(`/products/${editingId}`, payload);
        } else {
          await api.post("/products", payload);
        }
      });
      setForm(emptyForm);
      setEditingId(null);
      setShowForm(false);
      load();
    } catch (err: any) {
      setError(err.response?.data?.error || t("common.error"));
    }
  }

  async function handleDelete(p: Product) {
    if (!confirm(`"${p.name}" wirklich archivieren?`)) return;
    try {
      await api.delete(`/products/${p.id}`);
      load();
      showToast(`${p.name} archiviert`, "success");
    } catch (err: any) {
      setError(err.response?.data?.error || t("common.error"));
    }
  }

  // Live-Kalkulation für das gerade bearbeitete Produkt
  const pieces = Math.max(1, Math.floor(parseFloat(form.piecesPerPlate) || 1));
  const extraTotalCents = extraRows.reduce((s, x) => s + rowCents(x), 0);
  function formExtras(quantity: number) {
    return { extraCostsCents: extraTotalCents, setupMinutes: parseFloat(form.setupMinutes) || 0, packagingCents: Math.round((parseFloat(form.packagingEur) || 0) * 100), extraMaterialPercent: parseFloat(form.extraMaterialPercent) || 0, quantity };
  }
  const filamentMats = materials.filter((m) => m.kind !== "PART");
  const partMats = materials.filter((m) => m.kind === "PART");
  const livePartsUsed = stockPartRows
    .map((r) => ({ quantityPerUnit: parseFloat(r.quantityPerUnit.replace(",", ".")) || 0, part: true, costPerUnitCents: r.override.trim() !== "" && parseFloat(r.override) >= 0 ? parseFloat(r.override) * 100 : materials.find((m) => m.id === r.materialId)?.costPerUnitCents ?? 0 }))
    .filter((r) => r.quantityPerUnit > 0);
  const liveUsed = materialRows
    .map((r) => ({ quantityPerUnit: (parseFloat(r.quantityPerUnit) || 0) / pieces, costPerUnitCents: r.override.trim() !== "" && parseFloat(r.override) >= 0 ? parseFloat(r.override) * 100 : materials.find((m) => m.id === r.materialId)?.costPerUnitCents ?? 0 }))
    .filter((r) => r.quantityPerUnit > 0)
    .concat(livePartsUsed as never[]);
  const costAtQuantity = (q: number) =>
    calcCost(liveUsed, (parseFloat(form.printTimeMinutes) || 0) / pieces, parseFloat(form.laborMinutes) || 0, rates, printers.find((pr) => pr.id === form.printerId), formExtras(q));
  const liveCost = costAtQuantity(Math.max(1, parseFloat(calcQty) || 1));
  const livePriceCents = Math.round(parseFloat(form.unitPriceEur) * 100) || 0;
  const liveFees = feesAt(livePriceCents, rates);
  const liveProfit = livePriceCents - liveFees - liveCost.total;

  const formatPrice = (cents: number) => new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(cents / 100);

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 mb-6">
        <h1 className="text-2xl font-semibold">{t("products.title")}<HelpTip topic="products" className="ml-2" /></h1>
        <button onClick={startCreate} className="bg-brand hover:bg-brand-dark text-white px-4 py-2 rounded text-sm w-full sm:w-auto">
          {t("products.new")}
        </button>
      </div>

      {stockFor && <ProductStockDialog product={{ id: stockFor.id, name: stockFor.name, unit: stockFor.unit, stockQuantity: stockFor.stockQuantity ?? 0 }} onClose={() => setStockFor(null)} onSaved={() => { setStockFor(null); load(); }} />}
      {error && !showForm && <p className="text-red-600 text-sm mb-4">{error}</p>}

      {showForm && (
        <EditPanel
          title={editingId ? "Produkt bearbeiten" : "Neues Produkt"}
          subtitle={editingId ? form.name : undefined}
          onClose={() => { setShowForm(false); setEditingId(null); setError(null); }}
          onSubmit={handleSubmit}
          status={status}
          saveLabel={t("common.save")}
          error={error}
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-sm mb-1">{t("products.name")} *</label>
              <input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800" />
            </div>
            <SkuField kind="products" value={form.sku} onChange={(v) => setForm((f) => ({ ...f, sku: v }))} selfId={editingId} />
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <div className="flex items-center gap-1.5">
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.trackStock} onChange={(e) => setForm((f) => ({ ...f, trackStock: e.target.checked }))} /> Lagerbestand führen (Fertigteile auf Vorrat)</label>
              <HelpTip topic="stock-products" />
            </div>
            {form.trackStock && (
              <label className="flex items-center gap-2">Mindestbestand
                <input type="number" min="0" step="any" inputMode="decimal" value={form.stockMin} onChange={(e) => setForm((f) => ({ ...f, stockMin: e.target.value }))} placeholder="optional" className="w-24 px-2 py-1 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800" />
              </label>
            )}
            {form.trackStock && <span className="text-xs text-slate-500 w-full">Verkäufe über Rechnungen buchen den Bestand ab, Zugänge (z.B. fertig gedruckt) buchst du in der Liste über "Bestand".</span>}
          </div>
          <div>
            <label className="block text-sm mb-1">Beschreibung</label>
            <textarea
              placeholder="z.B. Details für Angebote/Rechnungen"
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800"
              rows={2}
            />
          </div>
          <ProductSafetyFields value={safety} onChange={setSafety} sku={form.sku} />
          <div className={`grid grid-cols-1 gap-4 ${smallBusiness ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
            <div>
              <label className="block text-sm mb-1">{t("products.unit")}</label>
              <input value={form.unit} onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))} placeholder="z.B. Stk., g, Std., m" className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800" />
            </div>
            <div>
              <label className="block text-sm mb-1">{t("products.unitPrice")} (€ pro Einheit)</label>
              <input type="number" step="0.01" value={form.unitPriceEur} onFocus={(e) => e.target.select()} onChange={(e) => setForm((f) => ({ ...f, unitPriceEur: e.target.value }))} className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800" />
              {smallBusiness ? (
                <p className="text-xs text-slate-500 mt-1">Das ist der <strong>Endpreis</strong>, den der Kunde zahlt. Als Kleinunternehmer (§19 UStG) kommt keine Umsatzsteuer dazu. Den Preisvorschlag aus der Kalkulation unten kannst du mit "Übernehmen" eintragen.</p>
              ) : (
                <>
                  <GrossPriceField netEur={form.unitPriceEur} vatRateBps={form.vatRateBps} onNetChange={(v) => setForm((f) => ({ ...f, unitPriceEur: v }))} />
                  <p className="text-xs text-slate-500 mt-1">Verkaufspreis <strong>netto</strong> (ohne USt.). Den Preisvorschlag aus der Kalkulation unten kannst du mit "Übernehmen" eintragen.</p>
                </>
              )}
            </div>
            <div className={smallBusiness ? "hidden" : ""}>
              <label className="block text-sm mb-1">{t("products.vatRate")}</label>
              <select value={form.vatRateBps} onChange={(e) => setForm((f) => ({ ...f, vatRateBps: Number(e.target.value) }))} className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800">
                <option value={1900}>19% (Standard)</option>
                <option value={700}>7% (ermäßigt)</option>
                <option value={0}>0% (Kleinunternehmer/steuerfrei)</option>
              </select>
            </div>
          </div>

          {editingId ? (
            <ProductFiles productId={editingId} productName={form.name} materials={filamentMats} onApply={applyFrom3mf} parts={partRows.map((p) => ({ key: p.key, name: p.name || "Bauteil" }))} onApplyPart={applyPart} imageDocumentId={products.find((p) => p.id === editingId)?.imageDocumentId} onSetImage={async (docId) => { try { await api.patch(`/products/${editingId}`, { imageDocumentId: docId }); load(); } catch (e: any) { setError(e?.response?.data?.error || "Produktbild konnte nicht gesetzt werden"); } }} />
          ) : (
            <p className="text-xs text-slate-500">Dateien (STL, 3MF, STEP) mit Versionen lassen sich zuordnen, sobald das Produkt einmal gespeichert ist. Aus einer 3MF kannst du dann Druckzeit und Materialverbrauch übernehmen.</p>
          )}

          {partsMode ? (
            <>
              <ProductParts rows={partRows} setRows={setPartRows} materials={filamentMats} />
              {materialRows.length > 0 && (
                <div>
                  <label className="block text-sm mb-1">Materialverbrauch pro {form.unit || "Einheit"} (Summe der Bauteile)</label>
                  <p className="text-xs text-slate-500 mb-2">Berechnet aus den Bauteilen. Nur ein eigener Preis je Material lässt sich hier eintragen (leer = Lagerpreis).</p>
                  {materialRows.map((row, idx) => {
                    const mat = materials.find((m) => m.id === row.materialId);
                    return (
                      <div key={row.materialId} className="grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_130px_150px] gap-2 mb-2 items-center text-sm">
                        <span>{mat?.name ?? "Material"}</span>
                        <span className="text-slate-500">{row.quantityPerUnit} {mat?.unit}</span>
                        <input type="number" step="any" min="0" placeholder={"Preis €/" + (mat?.unit || "Einheit") + " (optional)"} value={row.override} onFocus={(e) => e.target.select()} onChange={(e) => updateMaterialRow(idx, { override: e.target.value })} className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800" />
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
          <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
            <div className="grid grid-cols-1 sm:grid-cols-[160px_1fr] gap-3 items-start">
              <div>
                <label className="block text-sm mb-1">Stück pro Druckplatte</label>
                <input type="number" min="1" step="1" value={form.piecesPerPlate} onFocus={(e) => e.target.select()} onChange={(e) => setForm((f) => ({ ...f, piecesPerPlate: e.target.value }))} className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800" />
              </div>
              <p className="text-xs text-slate-500 sm:pt-6">
                {pieces > 1
                  ? <>Druckzeit und Materialverbrauch unten trägst du <strong>für die ganze Platte</strong> ein (so zeigt es der Slicer) - die Software teilt durch {pieces} Stück. Pro Stück: {field((parseFloat(form.printTimeMinutes) || 0) / pieces)} min Druckzeit.</>
                  : <>Passen mehrere gleiche Teile auf eine Druckplatte, trag hier die Anzahl ein. Dann gelten Druckzeit und Materialverbrauch unten für die ganze Platte, und die Kosten werden auf die Stück verteilt. Bei 1 gelten die Werte pro Stück.</>}
              </p>
            </div>
          </div>

          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="block text-sm">Materialverbrauch {pieces > 1 ? "pro Druckplatte" : `pro ${form.unit || "Einheit"}`} (optional)<HelpTip topic="costs" className="ml-1.5" /></label>
              <button type="button" onClick={addMaterialRow} disabled={filamentMats.length === 0} className="text-brand hover:underline text-sm disabled:opacity-50 disabled:cursor-not-allowed">
                + Material hinzufügen
              </button>
            </div>
            <p className="text-xs text-slate-500 mb-2">Wie viel Material ein Stück verbraucht - den Wert zeigt dein Slicer (Bambu Studio, Cura, PrusaSlicer) nach dem Slicen an, <strong>inklusive Stützstrukturen, Skirt und Purge</strong>. Beim Erstellen einer Rechnung wird der Bestand automatisch um diese Menge verringert.</p>
            {filamentMats.length === 0 && <p className="text-xs text-slate-500">Noch kein Material angelegt - siehe Katalog → Material (Lager).</p>}
            {materialRows.map((row, idx) => (
              <div key={idx} className="grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_130px_150px_auto] gap-2 mb-2">
                <select value={row.materialId} onChange={(e) => updateMaterialRow(idx, { materialId: e.target.value })} className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800">
                  {filamentMats.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
                <input
                  type="number"
                  step="any"
                  min="0"
                  placeholder={`Menge (${materials.find((m) => m.id === row.materialId)?.unit || ""})`}
                  value={row.quantityPerUnit}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => updateMaterialRow(idx, { quantityPerUnit: e.target.value })}
                  className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800"
                />
                <input
                  type="number"
                  step="any"
                  min="0"
                  placeholder={`Preis €/${materials.find((m) => m.id === row.materialId)?.unit || "Einheit"} (optional)`}
                  title={`Eigener Preis nur für dieses Produkt. Leer = Lagerpreis (${new Intl.NumberFormat("de-DE", { maximumFractionDigits: 5 }).format((materials.find((m) => m.id === row.materialId)?.costPerUnitCents ?? 0) / 100)} €/${materials.find((m) => m.id === row.materialId)?.unit || ""})`}
                  value={row.override}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => updateMaterialRow(idx, { override: e.target.value })}
                  className={`w-full px-3 py-2 rounded border bg-white dark:bg-slate-800 ${row.override.trim() !== "" ? "border-brand" : "border-slate-300 dark:border-slate-600"}`}
                />
                <button type="button" onClick={() => removeMaterialRow(idx)} className="text-red-500 px-2">✕</button>
              </div>
            ))}
          </div>
              <div>
                <button type="button" onClick={startParts} className="text-sm text-brand hover:underline">Besteht das Produkt aus mehreren Drucken (z.B. Scharnier und Deckel)? Bauteile verwenden</button>
              </div>
            </>
          )}

          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="block text-sm">Zukaufteile aus dem Lager pro {form.unit || "Einheit"} (optional)<HelpTip topic="purchased" className="ml-1.5" /></label>
              <button type="button" onClick={addStockPartRow} disabled={partMats.length === 0} className="text-brand hover:underline text-sm disabled:opacity-50 disabled:cursor-not-allowed">+ Zukaufteil hinzufügen</button>
            </div>
            <p className="text-xs text-slate-500 mb-2">Teile, die du einkaufst und mit verbaust (Schrauben, Magnete, Federn ...): einmal unter <Link to="/catalog?tab=materials" className="text-brand hover:underline">Katalog → Material</Link> mit Einkaufspreis, Lieferant und Bestand anlegen (Art: Zukaufteil), hier nur die <strong>Menge je verkaufter Einheit</strong> wählen. Der Preis kommt aus dem Lager, ändert sich der Einkaufspreis, passen sich alle Produkte an. Beim Verkauf werden sie vom Bestand abgebucht, bei knappem Bestand kommt die Nachbestellung.</p>
            {partMats.length === 0 && <p className="text-xs text-slate-500">Noch kein Zukaufteil angelegt - unter Katalog → Material mit Art "Zukaufteil" anlegen. Für einmalige Posten ohne Lager gibt es unten "Zukaufteile &amp; Veredelung".</p>}
            {stockPartRows.map((row, idx) => {
              const mat = materials.find((m) => m.id === row.materialId);
              const unitCents = row.override.trim() !== "" && parseFloat(row.override) >= 0 ? parseFloat(row.override) * 100 : mat?.costPerUnitCents ?? 0;
              const patch = (p: Partial<MaterialUsageRow>) => setStockPartRows((rows) => rows.map((r, i) => (i === idx ? { ...r, ...p } : r)));
              return (
                <div key={idx} className="flex flex-wrap items-center gap-2 mb-2">
                  <select value={row.materialId} onChange={(e) => patch({ materialId: e.target.value })} className="min-w-0 w-full sm:w-auto sm:flex-1 sm:min-w-[160px] px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm">
                    {partMats.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    {!mat && <option value={row.materialId}>(nicht mehr verfügbar)</option>}
                  </select>
                  <input type="number" step="any" min="0" inputMode="decimal" aria-label={`Menge je ${form.unit || "Einheit"} (${mat?.unit ?? "Stk."})`} title={`Menge je verkaufter Einheit in ${mat?.unit ?? "Stk."}`} placeholder="Menge" value={row.quantityPerUnit} onFocus={(e) => e.target.select()} onChange={(e) => patch({ quantityPerUnit: e.target.value })} className="min-w-0 w-20 px-2 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm" />
                  <span className="text-xs text-slate-500">{mat?.unit ?? "Stk."} à</span>
                  <input type="number" step="any" min="0" inputMode="decimal" aria-label="Eigener Preis je Einheit in Euro (optional)" title={`Eigener Preis nur für dieses Produkt. Leer = Lagerpreis (${new Intl.NumberFormat("de-DE", { maximumFractionDigits: 4 }).format((mat?.costPerUnitCents ?? 0) / 100)} €)`} placeholder={`${new Intl.NumberFormat("de-DE", { maximumFractionDigits: 4 }).format((mat?.costPerUnitCents ?? 0) / 100)} €`} value={row.override} onFocus={(e) => e.target.select()} onChange={(e) => patch({ override: e.target.value })} className={`min-w-0 w-24 px-2 py-2 rounded border bg-white dark:bg-slate-800 text-sm ${row.override.trim() !== "" ? "border-brand" : "border-slate-300 dark:border-slate-600"}`} />
                  <span className="text-xs text-slate-500 whitespace-nowrap ml-auto">= {formatPrice((parseFloat(row.quantityPerUnit.replace(",", ".")) || 0) * unitCents)}</span>
                  <button type="button" onClick={() => setStockPartRows((rows) => rows.filter((_, i) => i !== idx))} className="text-red-500 px-1" aria-label="Zukaufteil entfernen">✕</button>
                </div>
              );
            })}
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-3">
            <div className="text-sm font-medium">Kalkulation (optional)<HelpTip topic="costs" className="ml-1.5" /></div>
            <p className="text-xs text-slate-500 -mt-2">
              Ergebnis = Material (mit Ausschuss) + Strom + Abschreibung + Verschleiß + Arbeit + Gemeinkosten = <strong>Selbstkosten</strong>. Darauf kommt der Gewinnaufschlag = <strong>Preisvorschlag</strong>. Alle Sätze stehen unter Einstellungen → Kalkulation, die Maschinenwerte unter Katalog → Drucker.
            </p>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Drucker (bestimmt Strom, Abschreibung und Verschleiß)</label>
              <select value={form.printerId} onChange={(e) => setForm((f) => ({ ...f, printerId: e.target.value }))} className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800">
                <option value="">Kein Drucker - pauschaler Maschinenstundensatz ({formatPrice(rates.machineRateCentsPerHour)}/h)</option>
                {printers.map((pr) => (
                  <option key={pr.id} value={pr.id}>{pr.name}</option>
                ))}
              </select>
              <p className="text-xs text-slate-500 mt-1">Drucker und ihre Werte pflegst du unter Katalog → Drucker.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Druckzeit {pieces > 1 ? "pro Druckplatte" : `pro ${form.unit || "Einheit"}`} (Minuten)</label>
                <input type="number" min="0" step="any" value={form.printTimeMinutes} disabled={partsMode} title={partsMode ? "Summe der Bauteile" : undefined} onFocus={(e) => e.target.select()} onChange={(e) => setForm((f) => ({ ...f, printTimeMinutes: e.target.value }))} className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800" />
                <p className="text-xs text-slate-500 mt-1">Reine Druckzeit laut Slicer. Beispiel: 2 h 30 min = 150. {pieces > 1 ? "Für die ganze Platte." : "Bei mehreren Teilen pro Platte oben die Stückzahl eintragen."}</p>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Arbeitszeit pro {form.unit || "Einheit"} (Minuten, Nachbearbeitung/Verpackung)</label>
                <input type="number" min="0" step="any" value={form.laborMinutes} onFocus={(e) => e.target.select()} onChange={(e) => setForm((f) => ({ ...f, laborMinutes: e.target.value }))} className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800" />
                <p className="text-xs text-slate-500 mt-1">Deine eigene Zeit, in der du arbeitest statt der Drucker: Platte vorbereiten, Stützen entfernen, schleifen, verpacken. Typisch 3-10 Minuten. Wird mit dem Arbeitsstundensatz bewertet.</p>
              </div>
            </div>
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="block text-xs text-slate-500">Zukaufteile &amp; Veredelung (feste Kosten pro {form.unit || "Einheit"})<HelpTip topic="purchased" className="ml-1.5" /></label>
                <button type="button" onClick={() => setExtraRows((rows) => [...rows, { label: "", amountEur: "", qty: "1" }])} className="text-brand hover:underline text-sm">+ Zukaufteil / Posten hinzufügen</button>
              </div>
              <p className="text-xs text-slate-500 mb-2">Alles, was du für ein Stück <strong>dazukaufst oder extern machen lässt</strong>: z.B. 4 Schrauben je 0,05 €, 2 Magnete je 0,50 €, Feder, Lackieren 40 €, Klarlack 2 €. Anzahl mal Einzelpreis fließt in die Selbstkosten ein. Deine eigene Arbeitszeit trägst du oben als Arbeitszeit ein.</p>
              {extraRows.map((row, idx) => (
                <div key={idx} className="flex flex-wrap items-center gap-2 mb-2">
                  <input list="extra-suggestions" placeholder="Bezeichnung, z.B. Schrauben" value={row.label} onChange={(e) => setExtraRows((rows) => rows.map((r, i) => (i === idx ? { ...r, label: e.target.value } : r)))} className="min-w-0 w-full sm:w-auto sm:flex-1 sm:min-w-[140px] px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-transparent text-sm" />
                  <input type="number" min="0" step="any" inputMode="decimal" aria-label="Anzahl" title="Anzahl je verkaufter Einheit" placeholder="Anz." value={row.qty} onFocus={(e) => e.target.select()} onChange={(e) => setExtraRows((rows) => rows.map((r, i) => (i === idx ? { ...r, qty: e.target.value } : r)))} className="min-w-0 w-16 px-2 py-2 rounded border border-slate-300 dark:border-slate-600 bg-transparent text-sm" />
                  <input type="number" min="0" step="0.01" inputMode="decimal" aria-label="Preis je Stück in Euro" title="Preis je Stück in Euro" placeholder="€ je Stk." value={row.amountEur} onFocus={(e) => e.target.select()} onChange={(e) => setExtraRows((rows) => rows.map((r, i) => (i === idx ? { ...r, amountEur: e.target.value } : r)))} className="min-w-0 w-24 px-2 py-2 rounded border border-slate-300 dark:border-slate-600 bg-transparent text-sm" />
                  <span className="text-xs text-slate-500 whitespace-nowrap ml-auto">= {formatPrice(rowCents(row))}</span>
                  <button type="button" onClick={() => setExtraRows((rows) => rows.filter((_, i) => i !== idx))} className="text-red-500 px-1" aria-label="Posten entfernen">✕</button>
                </div>
              ))}
              <datalist id="extra-suggestions">{EXTRA_SUGGESTIONS.map((x) => <option key={x} value={x} />)}</datalist>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Rüstzeit pro Auftrag (Minuten)</label>
                <input type="number" min="0" step="any" value={form.setupMinutes} onFocus={(e) => e.target.select()} onChange={(e) => setForm((f) => ({ ...f, setupMinutes: e.target.value }))} className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800" />
                <p className="text-xs text-slate-500 mt-1">Zeit, die <strong>einmal pro Auftrag</strong> anfällt, egal wie viele Stück: Datei slicen, Platte und Material einrichten, Auftrag abwickeln. Verteilt sich auf die Stückzahl (Tabelle unten).</p>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Verpackung &amp; Versand pro {form.unit || "Einheit"} (€)</label>
                <input type="number" min="0" step="0.01" value={form.packagingEur} onFocus={(e) => e.target.select()} onChange={(e) => setForm((f) => ({ ...f, packagingEur: e.target.value }))} className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800" />
                <p className="text-xs text-slate-500 mt-1">Karton, Polstermaterial, Etikett. Porto nur eintragen, wenn du den Versand <strong>nicht</strong> separat berechnen.</p>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Zusätzlicher Materialverlust (%)</label>
                <input type="number" min="0" step="any" value={form.extraMaterialPercent} onFocus={(e) => e.target.select()} onChange={(e) => setForm((f) => ({ ...f, extraMaterialPercent: e.target.value }))} className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800" />
                <p className="text-xs text-slate-500 mt-1">Nur für Sonderfälle zusätzlich zum allgemeinen Ausschuss: z.B. Mehrfarbdruck mit AMS (Spülblock/Purge, oft 20-100 %) oder sehr viele Stützen. Sonst leer lassen.</p>
              </div>
            </div>
            {liveCost.total > 0 ? (
              <div className="text-sm space-y-1 bg-slate-50 dark:bg-slate-900/40 rounded p-3">
                <div className="flex items-center justify-between gap-2 pb-1">
                  <label className="text-xs text-slate-500" htmlFor="calc-qty">Berechnet für Auftragsmenge (Stück) - bestimmt den Rüstzeit-Anteil</label>
                  <input id="calc-qty" type="number" min="1" step="1" value={calcQty} onFocus={(e) => e.target.select()} onChange={(e) => setCalcQty(e.target.value)} className="w-20 px-2 py-1 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-right" />
                </div>
                <div className="flex justify-between"><span className="text-slate-500">Material (inkl. {rates.materialWastePercent + (parseFloat(form.extraMaterialPercent) || 0)}% Ausschuss/Verlust)</span><span>{formatPrice(liveCost.material)}</span></div>
                {liveCost.purchased > 0 && <div className="flex justify-between"><span className="text-slate-500">Zukaufteile aus dem Lager</span><span>{formatPrice(liveCost.purchased)}</span></div>}
                {form.printerId ? (
                  <>
                    <div className="flex justify-between"><span className="text-slate-500">Strom</span><span>{formatPrice(liveCost.electricity)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-500">Abschreibung Drucker</span><span>{formatPrice(liveCost.depreciation)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-500">Verschleiß &amp; Wartung</span><span>{formatPrice(liveCost.wear)}</span></div>
                  </>
                ) : (
                  <div className="flex justify-between"><span className="text-slate-500">Maschine (pauschal)</span><span>{formatPrice(liveCost.machineFlat)}</span></div>
                )}
                {rates.failRatePercent > 0 && <div className="flex justify-between"><span className="text-slate-500">Fehldrucke ({rates.failRatePercent}% auf Maschinenzeit)</span><span>{formatPrice(liveCost.failures)}</span></div>}
                <div className="flex justify-between"><span className="text-slate-500">Arbeit{liveCost.setup > 0 ? ` (davon Rüstzeit ${formatPrice(liveCost.setup)})` : ""}</span><span>{formatPrice(liveCost.labor)}</span></div>
                {extraRows.filter((x) => x.label.trim() && rowCents(x) > 0).map((x, i) => (
                  <div key={i} className="flex justify-between"><span className="text-slate-500">{x.label}{(parseFloat(x.qty.replace(",", ".")) || 1) !== 1 ? ` (${x.qty}×)` : ""}</span><span>{formatPrice(rowCents(x))}</span></div>
                ))}
                {liveCost.packaging > 0 && <div className="flex justify-between"><span className="text-slate-500">Verpackung &amp; Versand</span><span>{formatPrice(liveCost.packaging)}</span></div>}
                {rates.overheadPercent > 0 && <div className="flex justify-between"><span className="text-slate-500">Gemeinkosten ({rates.overheadPercent}%)</span><span>{formatPrice(liveCost.overhead)}</span></div>}
                <div className="flex justify-between font-medium border-t border-slate-200 dark:border-slate-700 pt-1"><span>Selbstkosten</span><span>{formatPrice(liveCost.total)}</span></div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500" title={`${rates.targetMarginPercent}% Aufschlag auf die Selbstkosten entsprechen ${(100 - 10000 / (100 + rates.targetMarginPercent)).toFixed(0)}% Gewinn vom Verkaufspreis`}>
                    Preisvorschlag ({smallBusiness ? "" : "netto, "}+{rates.targetMarginPercent}% auf Selbstkosten{rates.platformFeePercent > 0 ? `, ${rates.platformFeePercent}% Gebühren eingerechnet` : ""})
                  </span>
                  <span className="flex items-center gap-2">
                    {formatPrice(liveCost.recommended)}
                    <button type="button" onClick={() => setForm((f) => ({ ...f, unitPriceEur: (liveCost.recommended / 100).toFixed(2) }))} className="text-brand hover:underline text-xs">Übernehmen</button>
                  </span>
                </div>
                {Math.abs(liveCost.recommended - liveCost.recommendedRaw) > 0.5 && (
                  <p className="text-xs text-slate-500">
                    {liveCost.recommendedRaw < rates.minPriceCents && liveCost.recommended === rates.minPriceCents ? `Mindestpreis ${formatPrice(rates.minPriceCents)} greift (rechnerisch ${formatPrice(liveCost.recommendedRaw)}).` : `Gerundet von ${formatPrice(liveCost.recommendedRaw)} (Einstellungen → Kalkulation).`}
                  </p>
                )}
                {rates.platformFeePercent > 0 && livePriceCents > 0 && <div className="flex justify-between"><span className="text-slate-500">Plattform-/Zahlungsgebühren bei aktuellem Preis ({rates.platformFeePercent}%)</span><span>{formatPrice(liveFees)}</span></div>}
                <div className={`flex justify-between font-medium ${liveProfit < 0 ? "text-red-600" : "text-green-600"}`}>
                  <span>Gewinn bei aktuellem Preis ({formatPrice(livePriceCents)})</span>
                  <span>{formatPrice(liveProfit)}{livePriceCents > 0 ? ` (${Math.round((liveProfit / livePriceCents) * 100)}% vom Preis)` : ""}</span>
                </div>
                <p className="text-xs text-slate-500 pt-1">"Gewinn" ist vor Steuern und deinem Unternehmerlohn - Einkommen-/Gewerbesteuer und Sozialabgaben sind darin nicht berücksichtigt. {liveCost.depreciation > 0 && "Die Abschreibung ist eine Rücklage für den nächsten Drucker, kein Geld, das du sofort ausgibst."}</p>
              </div>
            ) : (
              <p className="text-xs text-slate-500">Material oben, Druck-/Arbeitszeit hier eintragen und die Stundensätze unter Einstellungen → Kalkulation hinterlegen - dann erscheinen Selbstkosten, Preisvorschlag und Gewinn.</p>
            )}
            {liveCost.total > 0 && (parseFloat(form.setupMinutes) || 0) > 0 && (
              <div className="text-sm bg-slate-50 dark:bg-slate-900/40 rounded p-3">
                <div className="font-medium mb-1">Preis je Stück nach Auftragsmenge</div>
                <div className="grid grid-cols-[repeat(4,auto)] gap-x-4 gap-y-0.5 justify-start text-xs sm:text-sm">
                  <span className="text-slate-500">Menge</span><span className="text-slate-500 text-right">Selbstkosten</span><span className="text-slate-500 text-right">Preisvorschlag</span><span className="text-slate-500 text-right">Gewinn bei Preis</span>
                  {[1, 5, 10, 25, 50, 100].map((q) => {
                    const c = costAtQuantity(q);
                    const p = livePriceCents - liveFees - c.total;
                    return (
                      <Fragment key={q}>
                        <span>{q} Stk.</span><span className="text-right">{formatPrice(c.total)}</span><span className="text-right">{formatPrice(c.recommended)}</span><span className={`text-right ${p < 0 ? "text-red-600" : "text-green-600"}`}>{livePriceCents > 0 ? formatPrice(p) : "-"}</span>
                      </Fragment>
                    );
                  })}
                </div>
                <p className="text-xs text-slate-500 mt-1">Je mehr Stück pro Auftrag, desto kleiner der Rüstzeit-Anteil. Das kannst du unten als Staffelpreis weitergeben.</p>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
            <div className="flex justify-between items-center gap-2 flex-wrap">
              <div className="text-sm font-medium">Staffelpreise (optional)</div>
              <div className="flex gap-3 text-sm">
                {liveCost.total > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const rows: TierRow[] = [];
                      for (const q of [10, 50, 100]) {
                        const price = costAtQuantity(q).recommended;
                        const limit = rows.length ? Math.round(parseFloat(rows[rows.length - 1].priceEur) * 100) : livePriceCents || Infinity;
                        if (price < limit) rows.push({ minQuantity: String(q), priceEur: (price / 100).toFixed(2) });
                      }
                      setTierRows(rows);
                    }}
                    className="text-brand hover:underline"
                  >
                    Aus Kalkulation vorschlagen
                  </button>
                )}
                <button type="button" onClick={() => setTierRows((rows) => [...rows, { minQuantity: "", priceEur: "" }])} className="text-brand hover:underline">+ Staffel hinzufügen</button>
              </div>
            </div>
            <p className="text-xs text-slate-500">Günstigerer Stückpreis ab einer Mindestmenge, z.B. ab 10 Stück 9,00 €. Beim Erstellen eines Angebots oder einer Rechnung wird der Preis automatisch passend zur Menge gesetzt (einen von Hand geänderten Preis überschreibt das nicht).{smallBusiness ? "" : " Preise netto."} "Aus Kalkulation vorschlagen" setzt Staffeln ab 10, 50 und 100 Stück, sofern sie günstiger als der aktuelle Preis sind.</p>
            {tierRows.map((row, idx) => (
              <div key={idx} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-center">
                <input type="number" min="2" step="1" placeholder="Ab Menge (Stk.)" value={row.minQuantity} onFocus={(e) => e.target.select()} onChange={(e) => setTierRows((rows) => rows.map((r, i) => (i === idx ? { ...r, minQuantity: e.target.value } : r)))} className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800" />
                <input type="number" min="0" step="0.01" placeholder="Preis pro Stück (€)" value={row.priceEur} onFocus={(e) => e.target.select()} onChange={(e) => setTierRows((rows) => rows.map((r, i) => (i === idx ? { ...r, priceEur: e.target.value } : r)))} className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800" />
                <button type="button" onClick={() => setTierRows((rows) => rows.filter((_, i) => i !== idx))} className="text-red-500 px-2">✕</button>
              </div>
            ))}
          </div>

        </EditPanel>
      )}

      <SearchPill placeholder={t("products.search")} value={query} onChange={setQuery} />

      <div className="bg-white dark:bg-slate-800 rounded-3xl shadow divide-y divide-slate-100 dark:divide-slate-700">
        {filtered.map((p) => {
          const actions = (
            <div className="flex gap-1.5 justify-end items-center shrink-0">
              <button onClick={() => startEdit(p)} className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-xs font-medium">
                {t("common.edit")}
              </button>
              {p.trackStock && <button onClick={() => setStockFor(p)} className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-xs font-medium" title="Zugang, Abgang oder Inventur buchen">Bestand</button>}
              <RowActionsMenu actions={[{ label: "Anzeigentext kopieren", onClick: async () => { const r = await copyListingText(p.id); showToast(r.message, r.ok ? "success" : "error"); } }, { label: "QR-Code", onClick: () => { window.location.href = `/q/product/${p.id}`; } }, { label: t("common.delete"), onClick: () => handleDelete(p), danger: true }]} />
            </div>
          );
          return (
            <div key={p.id} id={`product-${p.id}`} className={`scroll-mt-24 first:rounded-t-3xl last:rounded-b-3xl ${highlighted === p.id ? HIGHLIGHT : ""}`}>
              {/* Eine Zeile je Produkt (alle Bildschirme): Bild oder Symbol, Name mit Kalkulation, Preis, Aktionen */}
              <div className="flex flex-col md:grid md:grid-cols-[1fr_140px_80px_auto] md:items-center gap-2 md:gap-4 px-4 py-3 text-sm">
                <div className="min-w-0 flex items-start gap-3">
                  {p.imageDocumentId ? <img src={`/api/archive/${p.imageDocumentId}/file`} alt="" className="w-10 h-10 rounded-xl object-cover shrink-0" loading="lazy" /> : <span className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0"><Icon name="cube" className="w-5 h-5" /></span>}
                  <div className="min-w-0 flex-1">
                  <div className="font-medium truncate">{p.name}</div>
                  {p.trackStock && (
                    <div className={`text-xs ${(p.stockQuantity ?? 0) < 0 || (p.stockMin != null && (p.stockQuantity ?? 0) <= p.stockMin) ? "text-red-600" : "text-slate-500"}`}>
                      Lager: {p.stockQuantity ?? 0} {p.unit}{p.stockMin != null ? ` (Mindestbestand ${p.stockMin})` : ""}{(p.stockQuantity ?? 0) < 0 ? " - mehr verkauft als vorrätig" : ""}
                    </div>
                  )}
                  {(p.sku || p.description) && (
                    <div className="text-xs text-slate-500 truncate">{[p.sku, p.description].filter(Boolean).join(" · ")}</div>
                  )}
                  {(() => {
                    const cost = calcCost(
                      p.materials.map((m) => ({ quantityPerUnit: m.quantityPerUnit, costPerUnitCents: m.costOverrideCents ?? m.material.costPerUnitCents ?? 0, part: m.material.kind === "PART" })),
                      p.printTimeMinutes ?? 0,
                      p.laborMinutes ?? 0,
                      rates,
                      printers.find((pr) => pr.id === p.printerId),
                      { setupMinutes: p.setupMinutes, packagingCents: p.packagingCents, extraMaterialPercent: p.extraMaterialPercent, extraCostsCents: (p.extraCosts ?? []).reduce((s, x) => s + x.amountCents, 0) }
                    );
                    if (cost.total <= 0 || p.unitPriceCents <= 0) return null;
                    const profit = p.unitPriceCents - feesAt(p.unitPriceCents, rates) - cost.total;
                    return (
                      <div className={`text-xs ${profit < 0 ? "text-red-600" : "text-green-600"}`}>
                        Kosten {formatPrice(cost.total)}{(p.setupMinutes ?? 0) > 0 ? " (bei 1 Stk.)" : ""} · Gewinn {formatPrice(profit)} ({Math.round((profit / p.unitPriceCents) * 100)}%)
                      </div>
                    );
                  })()}
                  {(() => {
                    const a = actuals.get(p.id);
                    if (!a || a.quantity <= 0) return null;
                    const soll = sollParts(p, printers.find((pr) => pr.id === p.printerId), rates, 1);
                    const istMat = a.materialCents / a.quantity;
                    const istMach = a.machineCents / a.quantity;
                    const sollSum = soll.material + soll.machine;
                    const pct = sollSum > 0 ? Math.round(((istMat + istMach - sollSum) / sollSum) * 100) : null;
                    return (
                      <div className="text-xs text-slate-500" title="Aus den Drucken, die Aufträgen mit genau diesem Produkt zugeordnet sind (Fehldrucke eingerechnet)">
                        Ist je Stück ({a.orders} {a.orders === 1 ? "Auftrag" : "Aufträge"}, {a.quantity} Stk.): Material {formatPrice(istMat)} · Maschine {formatPrice(istMach)}
                        {pct !== null && <span className={pct > 10 ? "text-red-600" : pct < -10 ? "text-green-600" : ""}> · {pct > 0 ? "+" : ""}{pct} % gegenüber Kalkulation ({formatPrice(sollSum)})</span>}
                      </div>
                    );
                  })()}
                  {p.priceTiers && p.priceTiers.length > 0 && (
                    <div className="text-xs text-slate-400 truncate">
                      Staffelpreise: {p.priceTiers.map((t) => `ab ${t.minQuantity} Stk. ${formatPrice(t.unitPriceCents)}`).join(" · ")}
                    </div>
                  )}
                  {p.parts && p.parts.length > 0 && (
                    <div className="text-xs text-slate-500 truncate">Bauteile: {p.parts.map((x) => x.name + (x.quantityPerProduct !== 1 ? " ×" + x.quantityPerProduct : "")).join(" · ")}</div>
                  )}
                  {p.materials.length > 0 && (
                    <div className="text-xs text-slate-400 truncate">
                      Verbraucht: {p.materials.map((m) => `${m.quantityPerUnit}${m.material.unit} ${m.material.name}`).join(", ")}
                    </div>
                  )}
                  </div>
                </div>
                <span className="pl-[3.25rem] md:pl-0 md:text-right font-semibold">{formatPrice(p.unitPriceCents)} <span className="font-normal text-slate-500">/ {p.unit}</span></span>
                <span className="hidden md:block text-slate-500 text-right text-xs">{smallBusiness ? "" : `${(p.vatRateBps / 100).toFixed(0)}% USt.`}</span>
                {actions}
              </div>
            </div>
          );
        })}
        {filtered.length === 0 && <p className="px-4 py-6 text-center text-slate-500">Keine Produkte gefunden.</p>}
      </div>
    </div>
  );
}
