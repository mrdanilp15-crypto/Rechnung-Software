import { FormEvent, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import { RowActionsMenu } from "../components/RowActionsMenu";
import { api } from "../api/client";
import { useToast } from "../components/Toast";
import { InfoBox } from "../components/InfoBox";
import { EditPanel } from "../components/EditPanel";
import { printerHourlyCost } from "../lib/cost";
import { useAuthStore } from "../store/authStore";
import { MaintenancePanel, type MaintenanceTaskRow } from "../components/MaintenancePanel";
import { CAMERA_MODELS, PrinterLiveCard, type LiveStatus } from "../components/PrinterLive";

import { HelpTip } from "../components/HelpTip";
interface Printer {
  id: string;
  name: string;
  purchasePriceCents: number;
  lifetimeHours: number;
  usedHoursBefore?: number;
  imageDocumentId?: string | null;
  powerWatts: number;
  wearCentsPerHour: number;
  notes?: string | null;
  _count?: { products: number };
  connectionType: "NONE" | "BAMBU_LAN";
  model: string | null;
  host: string | null;
  serial: string | null;
  hasAccessCode: boolean;
  liveEnabled: boolean;
  trackedMinutes: number;
}

const MODELS: [string, string][] = [["X1C", "X1 Carbon"], ["X1E", "X1E"], ["P1P", "P1P"], ["P1S", "P1S"], ["P2S", "P2S"], ["A1", "A1"], ["A1MINI", "A1 mini"], ["H2D", "H2D"], ["H2S", "H2S"], ["OTHER", "Anderes Modell"]];

const inputClass = "mt-1 w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800";
const money = (cents: number, digits = 2) => new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(cents / 100);

// Platzhalter, solange noch kein Live-Status vom Server da ist (der Druckverlauf ist trotzdem erreichbar)
const NO_STATUS: LiveStatus = { connection: "connecting", message: null, lastSeen: null, state: "UNKNOWN", stateLabel: "", progressPercent: null, remainingMinutes: null, layer: null, totalLayers: null, jobName: null, nozzleTemp: null, nozzleTarget: null, bedTemp: null, bedTarget: null, chamberTemp: null, wifiSignal: null, errorCode: null, ams: { units: [], external: null, activeLabel: null } };

/** Kurzer Zustand für den Kopf der Druckerkarte */
function statusPill(p: { connectionType: string; liveEnabled: boolean }, s?: LiveStatus): { label: string; cls: string } {
  if (p.connectionType !== "BAMBU_LAN" || !p.liveEnabled) return { label: "Ohne Live-Verbindung", cls: "bg-slate-100 text-slate-500" };
  if (!s || s.connection !== "online") return { label: s?.connection === "auth_failed" ? "Zugangscode abgelehnt" : "Offline", cls: "bg-slate-100 text-slate-500" };
  if (s.errorCode !== null && s.state !== "IDLE") return { label: "Fehler", cls: "bg-rose-50 text-rose-700" };
  if (s.state === "RUNNING" || s.state === "PREPARE") return { label: `Druckt · ${s.progressPercent ?? 0} %`, cls: "bg-blue-50 text-blue-700" };
  if (s.state === "PAUSE") return { label: "Pausiert", cls: "bg-amber-50 text-amber-800" };
  if (s.state === "FAILED") return { label: "Druck fehlgeschlagen", cls: "bg-rose-50 text-rose-700" };
  if (s.state === "FINISH") return { label: "Fertig", cls: "bg-emerald-50 text-emerald-700" };
  return { label: "Bereit", cls: "bg-emerald-50 text-emerald-700" };
}

const emptyForm = { name: "", price: "500", lifetime: "5000", usedBefore: "0", watts: "120", wear: "0.10", notes: "", connectionType: "NONE" as "NONE" | "BAMBU_LAN", model: "P1S", host: "", serial: "", accessCode: "", liveEnabled: true };

/** Drucker/Maschinen mit eigenen Kostenwerten - jeder Drucker lässt sich einzeln anpassen. */
export default function Printers() {
  const showToast = useToast();
  const [printers, setPrinters] = useState<Printer[]>([]);
  const [electricity, setElectricity] = useState(35);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isAdmin = useAuthStore((s) => s.user?.role) === "ADMIN";
  const [liveMap, setLiveMap] = useState<Record<string, LiveStatus>>({});
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [clearCode, setClearCode] = useState(false);
  const [maintenance, setMaintenance] = useState<MaintenanceTaskRow[]>([]);
  // Sprung von Startseite/Meldung: ?printer=<id>&history=1&job=<id> öffnet den Drucker mit Druckverlauf und hebt den Druck hervor
  const [params] = useSearchParams();
  const focusId = params.get("printer");
  const openHistory = params.get("history") === "1";
  const focusJob = params.get("job");
  const printersLoaded = printers.length > 0;
  useEffect(() => {
    if (!focusId || !printersLoaded || openHistory) return;
    setTimeout(() => document.getElementById(`printer-${focusId}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
  }, [focusId, printersLoaded, openHistory]);

  function load() {
    api.get("/printers").then((r) => setPrinters(r.data));
  }
  function loadMaintenance() {
    api.get("/maintenance").then((r) => setMaintenance(r.data)).catch(() => {});
  }
  function loadLive() {
    api.get("/printers/live").then((r) => setLiveMap(r.data)).catch(() => {});
  }
  // Live-Status alle 4 Sekunden aktualisieren, solange die Seite sichtbar ist
  useEffect(() => {
    loadLive();
    const timer = setInterval(() => { if (!document.hidden) loadLive(); }, 4000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    load();
    loadMaintenance();
    api.get("/companies/me").then((r) => setElectricity(r.data.electricityCentsPerKwh ?? 35));
  }, []);

  function startCreate() {
    setEditingId(null);
    setForm(emptyForm);
    setTestResult(null);
    setClearCode(false);
    setError(null);
    setShowForm(true);
  }
  function startEdit(p: Printer) {
    setEditingId(p.id);
    setForm({ name: p.name, price: String(p.purchasePriceCents / 100), lifetime: String(p.lifetimeHours), usedBefore: String(p.usedHoursBefore ?? 0), watts: String(p.powerWatts), wear: String(p.wearCentsPerHour / 100), notes: p.notes ?? "", connectionType: p.connectionType, model: p.model ?? "P1S", host: p.host ?? "", serial: p.serial ?? "", accessCode: "", liveEnabled: p.connectionType === "NONE" ? true : p.liveEnabled });
    setTestResult(null);
    setClearCode(false);
    setError(null);
    setShowForm(true);
  }

  const draft = {
    purchasePriceCents: Math.round((parseFloat(form.price) || 0) * 100),
    lifetimeHours: parseFloat(form.lifetime) || 0,
    usedHoursBefore: Math.max(0, parseFloat(form.usedBefore) || 0),
    powerWatts: parseFloat(form.watts) || 0,
    wearCentsPerHour: (parseFloat(form.wear) || 0) * 100,
  };
  const live = printerHourlyCost(draft, electricity);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!form.name.trim()) return setError("Bitte einen Namen eingeben.");
    if (draft.lifetimeHours <= 0) return setError("Die Lebensdauer muss größer als 0 Stunden sein.");
    if (draft.usedHoursBefore >= draft.lifetimeHours) return setError("Die bereits gelaufenen Stunden müssen kleiner als die Lebensdauer sein.");
    setBusy(true);
    try {
      const payload: Record<string, unknown> = { name: form.name.trim(), ...draft, notes: form.notes.trim() || null };
      if (isAdmin) {
        payload.connectionType = form.connectionType;
        if (form.connectionType === "BAMBU_LAN") {
          Object.assign(payload, { model: form.model, host: form.host.trim(), serial: form.serial.trim(), liveEnabled: form.liveEnabled });
          if (form.accessCode.trim()) payload.accessCode = form.accessCode.trim();
          if (clearCode) payload.clearAccessCode = true;
        }
      }
      if (editingId) await api.patch(`/printers/${editingId}`, payload);
      else await api.post("/printers", payload);
      setShowForm(false);
      load();
      showToast("Drucker gespeichert", "success");
    } catch (err: any) {
      setError(err.response?.data?.error || "Speichern fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  // Foto des Druckers: Bild ins Belegarchiv legen und am Drucker eintragen (erscheint auch auf der Startseite)
  async function setImage(p: Printer, file: File | null) {
    try {
      let docId: string | null = null;
      if (file) {
        const fd = new FormData();
        fd.append("files", file);
        fd.append("category", "DESIGN");
        fd.append("title", `Drucker ${p.name}`);
        fd.append("tags", "drucker");
        const { data } = await api.post("/archive", fd, { headers: { "Content-Type": "multipart/form-data" } });
        if (data.created.length) docId = data.created[0].id;
        else if (data.skipped.length) return showToast("Dieses Bild liegt schon im Belegarchiv - bitte ein anderes wählen oder dort löschen.", "error");
        else return showToast(data.rejected[0]?.reason ?? "Bild wurde nicht angenommen.", "error");
      }
      await api.patch(`/printers/${p.id}`, { imageDocumentId: docId });
      load();
    } catch (err: any) {
      showToast(err?.response?.data?.error ?? "Bild konnte nicht gespeichert werden.", "error");
    }
  }

  async function testConnection() {
    setTesting(true);
    setTestResult(null);
    try {
      const { data } = await api.post("/printers/test-connection", { printerId: editingId ?? undefined, host: form.host.trim(), serial: form.serial.trim(), accessCode: form.accessCode.trim() || undefined });
      setTestResult(data.ok ? { ok: true, text: `Verbindung steht - Drucker meldet: ${data.status.stateLabel}${data.status.nozzleTemp !== null ? `, Düse ${Math.round(data.status.nozzleTemp)} °C` : ""}.` } : { ok: false, text: data.reason });
    } catch (err: any) {
      setTestResult({ ok: false, text: err.response?.data?.details?.fieldErrors ? Object.values(err.response.data.details.fieldErrors as Record<string, string[]>).flat().join(" ") : err.response?.data?.error || "Test fehlgeschlagen." });
    } finally {
      setTesting(false);
    }
  }

  async function remove(p: Printer) {
    const n = p._count?.products ?? 0;
    if (!confirm(`"${p.name}" entfernen?${n ? `\n\n${n} Produkt(e) nutzen diesen Drucker und rechnen danach wieder mit dem pauschalen Maschinenstundensatz.` : ""}`)) return;
    await api.delete(`/printers/${p.id}`);
    load();
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4 gap-3">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">Drucker<HelpTip topic="printers" className="ml-2" /></h1>
        <button onClick={startCreate} className="bg-brand hover:bg-brand-dark text-white px-4 py-2 rounded-full text-sm font-medium shadow-lg shadow-brand/20">+ Neu</button>
      </div>
      <InfoBox title="So kommen die Zahlen zustande - und wo sie hingehören">
        <p>Jeder Drucker hat eigene Werte. In der Produktkalkulation wählst du, auf welchem Drucker gedruckt wird - daraus rechnet die Software Strom, Abschreibung und Verschleiß automatisch. Der Strompreis ({electricity} ct/kWh) steht unter Einstellungen → Kalkulation.</p>
        <p><strong>1. Drucker anlegen</strong> (hier): Anschaffungspreis, Lebensdauer, Watt, Verschleiß. Daraus entstehen die Kosten pro Druckstunde.</p>
        <p><strong>2. Strompreis, Arbeitsstundensatz, Gemeinkosten, Gewinnaufschlag</strong> stehen einmalig unter Einstellungen → Kalkulation.</p>
        <p><strong>3. Material</strong> legst du unter "Material (Lager)" an (Gesamtpreis und Menge einer Spule eintragen, der Preis pro Gramm wird berechnet).</p>
        <p><strong>4. Pro Produkt</strong> trägst du Materialverbrauch, Druckzeit und Arbeitszeit ein (Werte aus dem Slicer) und wählen den Drucker - die Software zeigt Selbstkosten, Preisvorschlag und Gewinn.</p>
        <p><strong>Richtwerte:</strong> Lebensdauer eines Bambu/Prusa-Druckers 5.000-10.000 h, einfacher Drucker 3.000-5.000 h. Leistung im Betrieb meist 80-150 W (Datenblatt-Maximalwert liegt höher, da Heizphasen kurz sind). Verschleiß (Düsen, Bett, Riemen, Lager) 5-15 Cent pro Stunde. Ein Strommessgerät zwischen Steckdose und Drucker liefert den genauesten Wert.</p>
        <p>Änderungen an Druckern oder Sätzen wirken auf die Kalkulation in der Produktverwaltung sofort. Bereits erstellte Rechnungen und Angebote ändern sich dadurch <strong>nicht</strong> - dort steht der damals eingetragene Preis.</p>
      </InfoBox>

      <InfoBox title="Live-Anbindung für Bambu Lab (Fortschritt, Temperaturen, AMS, Kamera)">
        <p>Bei Bambu-Lab-Druckern kann die Software im <strong>LAN-Modus</strong> den Zustand direkt vom Drucker lesen: Fortschritt und Restzeit, Temperaturen, die Spulen im AMS (Material, Farbe, Füllstand), ein Kamerabild und eine Live-Ansicht (P1P, P1S, A1, A1 mini, X1C, X1E, P2S, H2). Aus den erkannten Drucken entstehen außerdem ein <strong>Druckverlauf und die tatsächlichen Betriebsstunden</strong> je Drucker.</p>
        <p><strong>Nur lesend:</strong> Die Software sendet nie Befehle (Pause, Stopp, Start) an den Drucker.</p>
        <p><strong>Einrichten (am Drucker):</strong> Einstellungen → WLAN/Netzwerk: <em>LAN-Modus</em> aktivieren; dort stehen die <strong>IP-Adresse</strong> und der <strong>Zugangscode</strong> (8 Zeichen). Die <strong>Seriennummer</strong> findest du unter Einstellungen → Gerät (oder auf dem Aufkleber). Trag die drei Werte im Formular unten ein und klick auf "Verbindung testen".</p>
        <p><strong>Voraussetzungen:</strong> Der Server, auf dem diese Software läuft, muss den Drucker im Netzwerk erreichen (typisch: gleiches Heimnetz). Läuft die Software in der Cloud oder bei einem Hoster, ist das nicht der Fall - dann ist ein VPN (z.B. Tailscale) nötig. Der Drucker sollte eine feste IP-Adresse haben (im Router reservieren). Je nach Modell und Firmware kann der LAN-Modus die Verbindung zur Bambu-Cloud (Handy-App von unterwegs) einschränken; Bambu ändert dieses Verhalten gelegentlich per Firmware. Bitte beim ersten Einrichten ausprobieren.</p>
        <p>Der Zugangscode wird verschlüsselt gespeichert und nie wieder angezeigt. Einrichten dürfen nur Administratoren.</p>
      </InfoBox>

      {showForm && (
        <EditPanel
          title={editingId ? "Drucker bearbeiten" : "Neuer Drucker"}
          subtitle={editingId ? form.name : undefined}
          onClose={() => { setShowForm(false); setEditingId(null); setError(null); }}
          onSubmit={submit}
          status={busy ? "saving" : "idle"}
          error={error}
        >
          <label className="block text-sm">
            Name
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="z.B. Bambu Lab P1S" className={inputClass} autoFocus />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block text-sm">
              Anschaffungspreis (€)
              <input type="number" min="0" step="any" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className={inputClass} />
              <span className="block text-xs text-slate-500 mt-0.5">Was der Drucker gekostet hat (inkl. Zubehör, das dazugehört).</span>
            </label>
            <label className="block text-sm">
              Lebensdauer (Druckstunden)
              <input type="number" min="1" step="any" value={form.lifetime} onChange={(e) => setForm({ ...form, lifetime: e.target.value })} className={inputClass} />
              <span className="block text-xs text-slate-500 mt-0.5">Wie viele Stunden der Drucker voraussichtlich läuft, bis er ersetzt wird. Preis ÷ Stunden = Abschreibung pro Stunde.</span>
            </label>
            <label className="block text-sm">
              Bereits gelaufene Stunden (vor der Erfassung hier)
              <input type="number" min="0" step="any" value={form.usedBefore} onChange={(e) => setForm({ ...form, usedBefore: e.target.value })} className={inputClass} />
              <span className="block text-xs text-slate-500 mt-0.5">Betriebsstunden, die der Drucker schon hatte, bevor er hier erfasst wurde, z.B. gebraucht gekauft oder neu gekauft und schon vor der Gewerbeanmeldung benutzt (steht am Drucker in der Geräteinfo). Die Abschreibung rechnet dann Preis ÷ (Lebensdauer minus diese Stunden). Sonst 0.</span>
            </label>
            <label className="block text-sm">
              Leistung (Watt)
              <input type="number" min="0" step="any" value={form.watts} onChange={(e) => setForm({ ...form, watts: e.target.value })} className={inputClass} />
              <span className="block text-xs text-slate-500 mt-0.5">Durchschnittliche Leistungsaufnahme beim Drucken (Datenblatt oder Strommessgerät). Typisch 100-200 W.</span>
            </label>
            <label className="block text-sm">
              Verschleiß &amp; Wartung (€ pro Druckstunde)
              <input type="number" min="0" step="any" value={form.wear} onChange={(e) => setForm({ ...form, wear: e.target.value })} className={inputClass} />
              <span className="block text-xs text-slate-500 mt-0.5">Düse, Druckbett, Riemen, Lager, Schmiermittel. Faustwert: 5-15 Cent pro Stunde.</span>
            </label>
          </div>
          <label className="block text-sm">
            Notiz (optional)
            <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} />
          </label>
          {isAdmin && (
            <fieldset className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-3">
              <legend className="px-1 text-sm font-medium">Live-Anbindung (optional)</legend>
              <label className="block text-sm">
                Anbindung
                <select value={form.connectionType} onChange={(e) => setForm({ ...form, connectionType: e.target.value as "NONE" | "BAMBU_LAN" })} className={inputClass}>
                  <option value="NONE">Keine</option>
                  <option value="BAMBU_LAN">Bambu Lab im LAN-Modus</option>
                </select>
              </label>
              {form.connectionType === "BAMBU_LAN" && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block text-sm">
                      Modell
                      <select value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} className={inputClass}>
                        {MODELS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                      </select>
                      <span className="block text-xs text-slate-500 mt-0.5">{["X1C", "X1E", "P2S", "H2D", "H2S"].includes(form.model) ? "Kamera/Live-Ansicht möglich - am Drucker unter Einstellungen → Netzwerk den \"LAN-Modus-Liveview\" einschalten." : CAMERA_MODELS.includes(form.model) ? "Für dieses Modell sind Kamerabild und Live-Ansicht möglich." : "Für dieses Modell gibt es keine Kamera-Anbindung."}</span>
                    </label>
                    <label className="block text-sm">
                      IP-Adresse des Druckers
                      <input value={form.host} onChange={(e) => setForm({ ...form, host: e.target.value })} placeholder="z.B. 192.168.1.50" className={inputClass} inputMode="decimal" />
                      <span className="block text-xs text-slate-500 mt-0.5">Nur Adressen aus dem eigenen Netz (192.168.x.x, 10.x.x.x ...).</span>
                    </label>
                    <label className="block text-sm">
                      Seriennummer
                      <input value={form.serial} onChange={(e) => setForm({ ...form, serial: e.target.value })} placeholder="z.B. 01P00A123456789" className={inputClass} autoCapitalize="characters" />
                    </label>
                    <label className="block text-sm">
                      Zugangscode (8 Zeichen)
                      <input type="password" autoComplete="new-password" value={form.accessCode} onChange={(e) => setForm({ ...form, accessCode: e.target.value })} placeholder={editingId && printers.find((x) => x.id === editingId)?.hasAccessCode ? "gespeichert - leer lassen zum Behalten" : "aus den Netzwerk-Einstellungen am Drucker"} className={inputClass} />
                      {editingId && printers.find((x) => x.id === editingId)?.hasAccessCode && (
                        <label className="flex items-center gap-2 text-xs text-slate-500 mt-1"><input type="checkbox" checked={clearCode} onChange={(e) => setClearCode(e.target.checked)} />gespeicherten Zugangscode löschen</label>
                      )}
                    </label>
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={form.liveEnabled} onChange={(e) => setForm({ ...form, liveEnabled: e.target.checked })} />
                    Live-Verbindung aktiv (Status anzeigen, Druckverlauf erfassen)
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <button type="button" onClick={testConnection} disabled={testing || !form.host.trim() || !form.serial.trim() || (!form.accessCode.trim() && !(editingId && printers.find((x) => x.id === editingId)?.hasAccessCode))} className="px-4 py-2 rounded-lg text-sm border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50">
                      {testing ? "Testet ... (bis 10 s)" : "Verbindung testen"}
                    </button>
                    {testResult && <span className={`text-sm ${testResult.ok ? "text-green-600" : "text-red-600"}`}>{testResult.text}</span>}
                  </div>
                </>
              )}
            </fieldset>
          )}
          <div className="text-sm rounded bg-slate-50 dark:bg-slate-900/40 p-3 space-y-1">
            <div className="font-medium">Kosten pro Druckstunde (Vorschau)</div>
            <div className="flex justify-between"><span className="text-slate-500">Strom ({form.watts || 0} W × {electricity} ct/kWh)</span><span>{money(live.electricity, 3)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Abschreibung</span><span>{money(live.depreciation, 3)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Verschleiß &amp; Wartung</span><span>{money(live.wear, 3)}</span></div>
            <div className="flex justify-between font-medium border-t border-slate-200 dark:border-slate-700 pt-1"><span>Summe pro Stunde</span><span>{money(live.total, 3)}</span></div>
          </div>
        </EditPanel>
      )}

      {/* Je Drucker eine eigene Karte: Kopf mit Bild, Name, Zustand und Kosten; darunter Live-Ansicht mit Druckverlauf, Wartung und Details */}
      <div className="space-y-4">
        {printers.map((p) => {
          const h = printerHourlyCost(p, electricity);
          const pill = statusPill(p, liveMap[p.id]);
          const due = maintenance.some((t) => t.printerId === p.id && t.due);
          const focused = focusId === p.id;
          const isLive = p.connectionType === "BAMBU_LAN" && p.liveEnabled;
          return (
            <section key={p.id} id={`printer-${p.id}`} className={`bg-white dark:bg-slate-800 rounded-3xl shadow p-4 sm:p-5 scroll-mt-24 ${focused ? "ring-2 ring-brand" : ""}`}>
              <div className="flex items-start gap-3 sm:gap-4">
                <label className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-slate-50 dark:bg-slate-900/40 flex items-center justify-center overflow-hidden shrink-0 cursor-pointer" title={p.imageDocumentId ? "Bild ändern" : "Bild hinzufügen"}>
                  {p.imageDocumentId ? <img src={`/api/archive/${p.imageDocumentId}/file`} alt={`Foto ${p.name}`} className="w-full h-full object-contain p-1.5" loading="lazy" /> : <Icon name="printer" className="w-8 h-8 text-slate-400" />}
                  <input id={`printer-img-${p.id}`} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) setImage(p, f); }} />
                </label>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-base sm:text-lg font-semibold tracking-tight truncate">{p.name}</h2>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button onClick={() => startEdit(p)} className="hidden sm:inline-flex px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-xs font-medium">Bearbeiten</button>
                      <RowActionsMenu
                        actions={[
                          { label: "Bearbeiten", onClick: () => startEdit(p) },
                          { label: p.imageDocumentId ? "Bild ändern" : "Bild hinzufügen", onClick: () => document.getElementById(`printer-img-${p.id}`)?.click() },
                          ...(p.imageDocumentId ? [{ label: "Bild entfernen", onClick: () => setImage(p, null) }] : []),
                          { label: "QR-Etikett", onClick: () => { window.location.href = `/q/printer/${p.id}`; } },
                          { label: "Entfernen", onClick: () => remove(p), danger: true },
                        ]}
                      />
                    </div>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${pill.cls}`}>{pill.label}</span>
                    {due && <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-rose-50 text-rose-700">Wartung fällig</span>}
                  </div>
                  <p className="text-sm mt-1.5"><span className="font-semibold">{money(h.total, 2)}</span> <span className="text-slate-500">pro Druckstunde{p._count?.products ? ` · von ${p._count.products} Produkt${p._count.products === 1 ? "" : "en"} genutzt` : ""}</span></p>
                  {p.notes && <p className="text-xs text-amber-600 dark:text-amber-400 mt-0.5">{p.notes}</p>}
                </div>
              </div>

              {isLive && (
                <PrinterLiveCard printerName={p.name} printerId={p.id} status={liveMap[p.id] ?? NO_STATUS} model={p.model} trackedMinutes={p.trackedMinutes} lifetimeHours={p.lifetimeHours} usedHoursBefore={p.usedHoursBefore ?? 0} openHistory={focused && openHistory} highlightJobId={focused ? focusJob : null} />
              )}

              <MaintenancePanel printerId={p.id} tasks={maintenance.filter((t) => t.printerId === p.id)} isAdmin={isAdmin} onChange={loadMaintenance} />

              <details className="mt-3 text-sm group">
                <summary className="cursor-pointer select-none text-xs font-medium text-slate-500 hover:text-slate-800 list-none flex items-center gap-1"><Icon name="chevronRight" className="w-3.5 h-3.5 transition-transform group-open:rotate-90" />Kosten und Daten</summary>
                <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    ["Anschaffung", money(p.purchasePriceCents, 0)],
                    ["Lebensdauer", `${p.lifetimeHours} h${p.usedHoursBefore ? ` (${p.usedHoursBefore} h vorher)` : ""}`],
                    ["Leistung", `${p.powerWatts} W`],
                    ["Verschleiß", `${money(p.wearCentsPerHour, 3)}/h`],
                    ["Strom", `${money(h.electricity, 3)}/h`],
                    ["Abschreibung", `${money(h.depreciation, 3)}/h`],
                    ["Verschleiß", `${money(h.wear, 3)}/h`],
                    ["Summe", `${money(h.total, 3)}/h`],
                  ].map(([k, v], i) => (
                    <div key={i} className="rounded-2xl bg-slate-50 dark:bg-slate-900/40 px-3 py-2">
                      <p className="text-xs text-slate-500">{k}</p>
                      <p className="font-medium">{v}</p>
                    </div>
                  ))}
                </div>
              </details>
            </section>
          );
        })}
        {printers.length === 0 && <div className="bg-white dark:bg-slate-800 rounded-3xl shadow p-8 text-center text-slate-500 text-sm">Noch kein Drucker angelegt.</div>}
      </div>
    </div>
  );
}
