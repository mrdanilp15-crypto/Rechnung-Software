import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuthStore } from "../store/authStore";
import { useDarkMode } from "../theme/useDarkMode";
import { setLocale } from "../i18n";
import { api } from "../api/client";
import { GlobalSearch } from "./GlobalSearch";
import { NewMenu } from "./NewMenu";
import { RunningTimerChip } from "./RunningTimerChip";
import { topicForPath } from "../lib/helpContent";
import { LegalBar } from "./HelpTip";
import { Avatar } from "./Avatar";
import { Icon, type IconName } from "./Icon";
import { cachedAppearance, setAppearanceFromCompany } from "../theme/appearance";

// Die wichtigsten Bereiche als flache Liste. "tab" hebt einen Reiter der Katalogseite hervor (Produkte, Material, Drucker); "match" bestimmt,
// welche Unterseiten den Menüpunkt hervorheben.
interface NavItem {
  to: string;
  key: string;
  icon: IconName;
  match: readonly string[];
  tab?: string;
}
const navItems: readonly NavItem[] = [
  { to: "/", key: "start", icon: "home", match: [] },
  { to: "/production", key: "production", icon: "board", match: ["/production"] },
  { to: "/documents", key: "documents", icon: "document", match: ["/documents", "/invoices", "/quotes", "/order-confirmations", "/delivery-notes", "/recurring"] },
  { to: "/customers", key: "customers", icon: "users", match: ["/customers"] },
  { to: "/catalog?tab=products", key: "products", icon: "cube", match: ["/products"], tab: "products" },
  { to: "/catalog?tab=materials", key: "materials", icon: "filament", match: ["/materials"], tab: "materials" },
  { to: "/catalog?tab=printers", key: "printers", icon: "printer", match: [], tab: "printers" },
  { to: "/catalog?tab=suppliers", key: "suppliers", icon: "archive", match: [], tab: "suppliers" },
  { to: "/time", key: "time", icon: "clock", match: ["/time"] },
  { to: "/finance", key: "finance", icon: "money", match: ["/finance"] },
  { to: "/stats", key: "stats", icon: "chart", match: ["/stats"] },
  { to: "/archive", key: "archive", icon: "archive", match: ["/archive"] },
  { to: "/settings", key: "settings", icon: "cog", match: ["/settings", "/audit-log"] },
  { to: "/help", key: "help", icon: "help", match: ["/help"] },
];

// Kachelfarben im "Mehr"-Menü am Handy (Symbol-Kästchen in der Farbe des Bereichs)
const TILE_TONE: Record<string, string> = {
  start: "bg-blue-50 text-blue-600",
  production: "bg-violet-50 text-violet-600",
  documents: "bg-amber-50 text-amber-700",
  customers: "bg-sky-50 text-sky-600",
  products: "bg-blue-50 text-blue-600",
  materials: "bg-pink-50 text-pink-600",
  printers: "bg-violet-50 text-violet-600",
  suppliers: "bg-orange-50 text-orange-600",
  time: "bg-teal-50 text-teal-600",
  finance: "bg-emerald-50 text-emerald-600",
  stats: "bg-indigo-50 text-indigo-600",
  archive: "bg-slate-100 text-slate-600",
  settings: "bg-slate-100 text-slate-600",
  help: "bg-rose-50 text-rose-600",
};

/** Schaltet bei Änderung der Fenstergröße (Drehen des Tablets) sofort um. */
function useMedia(query: string) {
  const [matches, setMatches] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

const SIDEBAR_KEY = "rechnung_sidebar_mode";
const BOTTOM_BAR_KEYS = ["start", "documents", "production", "customers"];
// Oberer Rand: Bei als App installierter Seite (iPad/iPhone) liegt die Statusleiste (Uhrzeit, Akku) über der Seite - env() schiebt alles darunter.
const SAFE_TOP = "env(safe-area-inset-top, 0px)";
const ROLE_LABEL: Record<string, string> = { ADMIN: "Administrator", MITARBEITER: "Mitarbeiter", BUCHHALTUNG: "Buchhaltung" };

const initials = (name: string | undefined) =>
  (name ?? "?").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";

/** Programmname (aus den Einstellungen), aktualisiert sich bei Änderung ohne Neuladen. */
function useAppName() {
  const [name, setName] = useState(() => cachedAppearance().appName);
  useEffect(() => {
    const on = (e: Event) => setName((e as CustomEvent).detail?.appName ?? cachedAppearance().appName);
    window.addEventListener("appearance-changed", on);
    return () => window.removeEventListener("appearance-changed", on);
  }, []);
  return name;
}

/** Benutzermenü oben rechts: Name und Rolle, Einstellungen, Sprache, Abmelden. */
function UserMenu({ onLogout }: { onLogout: () => void }) {
  const { user } = useAuthStore();
  const { i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex items-center gap-2 pl-1 pr-3 py-1 rounded-full bg-white shadow hover:bg-slate-50" aria-haspopup="menu" aria-expanded={open}>
        <Avatar id={user?.id ?? ""} name={user?.name ?? ""} avatar={user?.avatar} size="md" />
        <span className="hidden xl:block text-left leading-tight">
          <span className="block text-sm font-medium">{user?.name}</span>
          <span className="block text-xs text-slate-500">{ROLE_LABEL[user?.role ?? ""] ?? user?.role}</span>
        </span>
        <Icon name="chevronRight" className="w-3.5 h-3.5 text-slate-400 rotate-90" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 mt-2 w-60 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-lg py-1 z-50 text-sm">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-700">
            <div className="font-medium truncate">{user?.name}</div>
            <div className="text-xs text-slate-500 truncate">{user?.email}</div>
          </div>
          <button role="menuitem" onClick={() => { setOpen(false); navigate("/settings"); }} className="w-full text-left px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-2"><Icon name="cog" className="w-4 h-4" />Einstellungen</button>
          <div className="px-4 py-2 flex items-center justify-between">
            <span>Sprache</span>
            <select value={i18n.language} onChange={(e) => setLocale(e.target.value as "de" | "en")} className="bg-slate-100 dark:bg-slate-900 rounded px-2 py-1">
              <option value="de">DE</option>
              <option value="en">EN</option>
            </select>
          </div>
          <button role="menuitem" onClick={onLogout} className="w-full text-left px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-700 text-red-600 flex items-center gap-2 border-t border-slate-100 dark:border-slate-700"><Icon name="logout" className="w-4 h-4" />Abmelden</button>
        </div>
      )}
    </div>
  );
}

export default function Layout() {
  const { t, i18n } = useTranslation();
  const { user, clearSession } = useAuthStore();
  useDarkMode();
  const navigate = useNavigate();
  const location = useLocation();
  const appName = useAppName();
  // Sidebar ist auf dem Handy standardmäßig eingeklappt (Overlay statt fest verankert),
  // ab 1024 px (Tablet quer, Laptop) immer sichtbar - siehe lg:translate-x-0 unten; zwischen 1024 und 1279 px als schmale Symbolleiste.
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [unread, setUnread] = useState(0);

  // Seitenleiste ab 1024 px: je nach Breite automatisch schmal (nur Symbole) oder voll - mit dem Knopf unten jederzeit umschaltbar (wird gemerkt)
  const lgUp = useMedia("(min-width: 1024px)");
  const xlUp = useMedia("(min-width: 1280px)");
  const [sidebarMode, setSidebarMode] = useState<"expanded" | "collapsed" | null>(() => {
    try {
      const v = localStorage.getItem(SIDEBAR_KEY);
      return v === "expanded" || v === "collapsed" ? v : null;
    } catch {
      return null;
    }
  });
  const isRail = lgUp && (sidebarMode ? sidebarMode === "collapsed" : !xlUp);
  function toggleSidebar() {
    const next = isRail ? "expanded" : "collapsed";
    setSidebarMode(next);
    try {
      localStorage.setItem(SIDEBAR_KEY, next);
    } catch {
      // Speicher gesperrt - gilt dann nur bis zum Neuladen
    }
  }

  // Strg+K / Cmd+K öffnet die globale Suche von jeder Seite aus
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Design, Akzentfarbe und Programmname der Firma übernehmen (gelten auf allen Geräten)
  useEffect(() => {
    api.get("/companies/me").then((res) => setAppearanceFromCompany(res.data)).catch(() => {});
  }, []);

  // Ungelesene Meldungen für die Glocke (alle 60 Sekunden, solange die Seite sichtbar ist)
  useEffect(() => {
    let alive = true;
    const load = () => api.get("/notifications").then((r) => alive && setUnread(r.data.unread ?? 0)).catch(() => {});
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, 60_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [location.pathname]);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname, location.search]);
  // Die Editoren haben eigene Aktionsleisten - dort stört der Schnellzugriff-Knopf
  const inEditor = /\/(new|edit)$/.test(location.pathname);

  async function logout() {
    try {
      await api.post("/auth/logout");
    } finally {
      clearSession();
      navigate("/login");
    }
  }

  const params = new URLSearchParams(location.search);
  const catalogTab = location.pathname.startsWith("/catalog") ? params.get("tab") ?? "products" : null;
  const isActive = (item: NavItem) => {
    if (item.tab) return catalogTab === item.tab || item.match.some((m) => location.pathname === m || location.pathname.startsWith(`${m}/`));
    if (item.to === "/") return location.pathname === "/";
    return item.match.some((m) => location.pathname === m || location.pathname.startsWith(`${m}/`));
  };

  const sidebarContent = (
    <>
      <div className={`flex items-center mb-6 ${isRail ? "lg:justify-center" : "gap-3"} justify-between lg:justify-start`}>
        <div className={`flex items-center gap-3 min-w-0 ${isRail ? "lg:justify-center" : ""}`} title={appName}>
          <span className="w-9 h-9 rounded-xl bg-brand text-white flex items-center justify-center font-semibold shrink-0 shadow-sm">{appName.trim()[0]?.toUpperCase() ?? "R"}</span>
          {!isRail && <span className="text-base font-semibold tracking-tight truncate">{appName}</span>}
        </div>
        <button
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden w-8 h-8 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
          aria-label="Menü schließen"
        >
          ✕
        </button>
      </div>
      <nav className="flex flex-col gap-1 flex-1 overflow-y-auto min-h-0">
        {navItems.map((item) => {
          const active = isActive(item);
          const layout = isRail ? "flex-col justify-center gap-0.5 px-0.5 py-2 text-[10px] leading-tight text-center" : "gap-3 px-3 py-2.5 text-sm";
          return (
            <NavLink
              key={item.to}
              to={item.to}
              title={t(`nav.${item.key}`)}
              end={item.to === "/"}
              className={`flex items-center ${isRail ? "rounded-2xl" : "rounded-full"} font-medium transition-colors ${layout} ${!inEditor && BOTTOM_BAR_KEYS.includes(item.key) ? "max-lg:hidden" : ""} ${
                active ? "bg-slate-900 text-white shadow-sm" : "hover:bg-white dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
              }`}
              aria-current={active ? "page" : undefined}
            >
              <Icon name={item.icon} className="w-5 h-5 shrink-0" />
              <span className={isRail ? "block max-w-full truncate" : ""}>{t(`nav.${item.key}`)}</span>
            </NavLink>
          );
        })}
      </nav>
      <div className="flex flex-col gap-2 pt-4">
        <button
          type="button"
          onClick={toggleSidebar}
          className={`hidden lg:flex items-center gap-2 text-sm text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 ${isRail ? "justify-center" : ""}`}
          title={isRail ? "Menü ausklappen (Beschriftungen anzeigen)" : "Menü einklappen"}
          aria-label={isRail ? "Menü ausklappen" : "Menü einklappen"}
        >
          <Icon name={isRail ? "chevronRight" : "chevronLeft"} className="w-5 h-5" />
          {!isRail && "Menü einklappen"}
        </button>
        {/* Am Handy gibt es keine obere Leiste: Sprache und Abmelden bleiben hier im Menü */}
        <div className="lg:hidden flex flex-col gap-2">
          <div className="flex items-center text-sm justify-between">
            <span>{t("settings.language")}</span>
            <select value={i18n.language} onChange={(e) => setLocale(e.target.value as "de" | "en")} className="bg-slate-100 dark:bg-slate-800 rounded px-2 py-1">
              <option value="de">DE</option>
              <option value="en">EN</option>
            </select>
          </div>
          <div className="text-xs text-slate-500 truncate" title={user?.email}>
            {user?.name} ({user?.role})
          </div>
          <button onClick={logout} className="text-sm text-red-600 hover:underline text-left" aria-label={t("nav.logout")}>
            {t("nav.logout")}
          </button>
        </div>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen">
      {/* Mobile Kopfleiste mit Hamburger-Button - ab lg verborgen, da dort die Sidebar dauerhaft sichtbar ist. */}
      <div className="lg:hidden fixed top-0 inset-x-0 z-30 flex items-center justify-between px-4 bg-[#f2f3f5]/90 backdrop-blur" style={{ height: `calc(3.5rem + ${SAFE_TOP})`, paddingTop: SAFE_TOP }}>
        {inEditor ? (
          <button onClick={() => setMobileNavOpen(true)} className="w-9 h-9 -ml-1 rounded-full flex items-center justify-center bg-white text-slate-600 shadow" aria-label="Menü öffnen">
            <Icon name="more" className="w-5 h-5" />
          </button>
        ) : (
          <span className="w-9" />
        )}
        <span className="font-semibold tracking-tight truncate">{appName}</span>
        <button onClick={() => setSearchOpen(true)} className="w-9 h-9 -mr-1 rounded-full flex items-center justify-center bg-white text-slate-600 shadow" aria-label="Suchen">
          <Icon name="search" className="w-5 h-5" />
        </button>
      </div>

      {/* Handy/Tablet: "Mehr" öffnet ein Blatt von unten mit allen Bereichen als Kacheln */}
      {mobileNavOpen && (
        <div className="lg:hidden fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Alle Bereiche">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px] animate-in" onClick={() => setMobileNavOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[88vh] overflow-y-auto rounded-t-[2rem] bg-[#f2f3f5] px-4 pt-2 shadow-2xl sheet-up" style={{ paddingBottom: "calc(1.25rem + env(safe-area-inset-bottom, 0px))" }}>
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300" aria-hidden />
            <div className="flex items-center gap-3 mb-4">
              <Avatar id={user?.id ?? ""} name={user?.name ?? ""} avatar={user?.avatar} size="md" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold truncate">{user?.name}</p>
                <p className="text-xs text-slate-500 truncate">{ROLE_LABEL[user?.role ?? ""] ?? user?.role} · {appName}</p>
              </div>
              <button onClick={() => setMobileNavOpen(false)} className="w-10 h-10 rounded-full bg-white shadow flex items-center justify-center text-slate-500" aria-label="Menü schließen">✕</button>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
              {navItems.map((item) => {
                const active = isActive(item);
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === "/"}
                    onClick={() => setMobileNavOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={`flex flex-col items-center gap-2 rounded-3xl px-2 py-3.5 text-center text-xs font-medium transition active:scale-95 ${active ? "bg-slate-900 text-white" : "bg-white text-slate-700 shadow"}`}
                  >
                    <span className={`w-11 h-11 rounded-2xl flex items-center justify-center ${active ? "bg-white/15 text-white" : TILE_TONE[item.key] ?? "bg-slate-100 text-slate-600"}`}>
                      <Icon name={item.icon} className="w-6 h-6" />
                    </span>
                    <span className="leading-tight">{t(`nav.${item.key}`)}</span>
                  </NavLink>
                );
              })}
            </div>
            <div className="mt-3 bg-white rounded-3xl shadow divide-y divide-slate-100 text-sm">
              <div className="flex items-center justify-between px-4 py-3">
                <span>{t("settings.language")}</span>
                <select value={i18n.language} onChange={(e) => setLocale(e.target.value as "de" | "en")} className="bg-slate-100 rounded-full px-3 py-1.5 text-sm">
                  <option value="de">Deutsch</option>
                  <option value="en">English</option>
                </select>
              </div>
              <button onClick={logout} className="w-full flex items-center gap-2 px-4 py-3 text-rose-600 font-medium rounded-b-3xl">
                <Icon name="logout" className="w-5 h-5" />{t("nav.logout")}
              </button>
            </div>
          </div>
        </div>
      )}

      <aside
        className={`hidden lg:flex ${isRail ? "lg:w-[5.75rem] lg:px-1.5" : "lg:w-64"} shrink-0 lg:bg-transparent dark:bg-slate-950 p-4 flex-col
          lg:sticky lg:top-0 lg:h-screen lg:self-start`}
        style={{ paddingTop: `calc(1rem + ${SAFE_TOP})` }}
      >
        {sidebarContent}
      </aside>

      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Obere Leiste (ab lg): Suche, hell/dunkel, Meldungen, Benutzermenü */}
        <header className="hidden lg:flex sticky top-0 z-20 items-center gap-3 px-8 h-16 bg-[#f2f3f5]/85 backdrop-blur w-full max-w-[76rem] mx-auto" style={{ paddingTop: SAFE_TOP }}>
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex-1 max-w-md flex items-center justify-between gap-2 px-4 h-10 rounded-full text-sm bg-white shadow text-slate-400 hover:text-slate-600"
            title="Suchen (Strg K)"
          >
            <span className="flex items-center gap-2"><Icon name="search" className="w-4 h-4" />Suche (Aufträge, Kunden, Belege ...)</span>
            <kbd className="text-[11px] px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500">Strg K</kbd>
          </button>
          <div className="ml-auto flex items-center gap-2">
            <RunningTimerChip />
            <NewMenu />
            <button onClick={() => navigate(`/help#${topicForPath(location.pathname, location.search)}`)} className="w-10 h-10 rounded-full flex items-center justify-center text-slate-500 bg-white shadow hover:text-slate-800 text-base font-semibold" aria-label="Hilfe zu dieser Seite" title="Hilfe zu dieser Seite">
              ?
            </button>
            <button onClick={() => navigate("/#meldungen")} className="relative w-10 h-10 rounded-full flex items-center justify-center text-slate-500 bg-white shadow hover:text-slate-800" aria-label={unread > 0 ? `${unread} neue Meldungen` : "Meldungen"} title="Meldungen">
              <Icon name="bell" className="w-5 h-5" />
              {unread > 0 && <span className="absolute -top-0.5 -right-0.5 min-w-[1.1rem] h-[1.1rem] px-1 rounded-full bg-red-500 text-white text-[10px] font-semibold flex items-center justify-center">{unread > 9 ? "9+" : unread}</span>}
            </button>
            <UserMenu onLogout={logout} />
          </div>
        </header>

        <main className={`flex-1 p-4 sm:p-6 lg:p-8 overflow-auto min-w-0 pt-[calc(5rem+env(safe-area-inset-top,0px))] sm:pt-[calc(5rem+env(safe-area-inset-top,0px))] lg:pt-4 ${inEditor ? "" : "pb-[calc(9rem+env(safe-area-inset-bottom,0px))] sm:pb-[calc(9rem+env(safe-area-inset-bottom,0px))] lg:pb-8"}`}>
          <div className="w-full max-w-6xl mx-auto">
            {/* Rechte und Pflichten zur gerade offenen Funktion (aufklappbar, nur wo es etwas zu beachten gibt) */}
            <LegalBar key={topicForPath(location.pathname, location.search)} topic={topicForPath(location.pathname, location.search)} />
            <Outlet />
          </div>
        </main>
      </div>

      {/* Mobil: schwebende dunkle Leiste unten - der aktive Bereich steht mit Namen in einer weißen Pille, die anderen als Symbol; "Mehr" öffnet das ganze Menü */}
      {!inEditor && (
        <nav className="lg:hidden fixed inset-x-0 bottom-0 z-30 flex justify-center px-4 pointer-events-none" style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom, 0px))" }} aria-label="Hauptnavigation">
          <div className="pointer-events-auto flex items-center gap-1 p-1.5 rounded-full bg-slate-900 shadow-lg shadow-slate-900/25">
            {BOTTOM_BAR_KEYS.map((k) => navItems.find((n) => n.key === k)!).map((item) => {
              const active = isActive(item);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  aria-label={t(`nav.${item.key}`)}
                  title={t(`nav.${item.key}`)}
                  aria-current={active ? "page" : undefined}
                  className={`h-11 rounded-full flex items-center justify-center gap-1.5 transition-all ${active ? "bg-white text-slate-900 px-4 text-sm font-medium" : "w-11 text-slate-400 hover:text-white"}`}
                >
                  <Icon name={item.icon} className="w-5 h-5 shrink-0" />
                  {active && <span className="whitespace-nowrap">{t(`nav.${item.key}`)}</span>}
                </NavLink>
              );
            })}
            <button type="button" onClick={() => setMobileNavOpen(true)} className="w-11 h-11 rounded-full flex items-center justify-center text-slate-400 hover:text-white" aria-label="Mehr" title="Mehr">
              <Icon name="more" className="w-5 h-5" />
            </button>
          </div>
        </nav>
      )}

    </div>
  );
}
