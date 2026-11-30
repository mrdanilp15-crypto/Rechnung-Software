import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { helpTopic } from "../lib/helpContent";
import { LEGAL_STAND } from "../lib/legalContent";

/**
 * "?"-Symbol mit Kurzhilfe: Tippen/Klicken (oder Darüberfahren am Computer) zeigt eine kurze Erklärung, mit Link zum ausführlichen Hilfethema.
 * Der Text kommt aus dem zentralen Hilfe-Inhalt (lib/helpContent.ts), damit Kurzhilfe und Hilfeseite nie auseinanderlaufen; mit `text` lässt er
 * sich für eine einzelne Stelle überschreiben. Die Sprechblase wird am Seitenrand festgehalten, damit sie auch am Handy nie abgeschnitten wird.
 */
export function HelpTip({ topic, text, title, className = "" }: { topic?: string; text?: string; title?: string; className?: string }) {
  const t = topic ? helpTopic(topic) : undefined;
  const shown = text ?? t?.short;
  const heading = title ?? t?.title;
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; maxW: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);

  const place = useCallback(() => {
    const b = btn.current?.getBoundingClientRect();
    if (!b) return;
    const margin = 12;
    const maxW = Math.min(320, window.innerWidth - margin * 2);
    const left = Math.min(Math.max(margin, b.left + b.width / 2 - maxW / 2), window.innerWidth - maxW - margin);
    const h = pop.current?.offsetHeight ?? 120;
    const below = b.bottom + 8;
    // unter dem "?", sonst darüber; passt beides nicht (lange Texte mit Rechten und Pflichten), im Bildschirm festhalten
    const top = below + h <= window.innerHeight - margin ? below : b.top - 8 - h > margin ? b.top - 8 - h : Math.max(margin, window.innerHeight - margin - h);
    setPos({ top, left, maxW });
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place, shown]);

  useEffect(() => {
    if (!open) return;
    const close = () => { setOpen(false); setPinned(false); };
    const onDown = (e: MouseEvent | TouchEvent) => {
      const el = e.target as Node;
      if (btn.current?.contains(el) || pop.current?.contains(el)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", close, true);
    };
  }, [open, place]);

  if (!shown) return null;
  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-label={`Hilfe${heading ? `: ${heading}` : ""}`}
        aria-expanded={open}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (open && pinned) { setOpen(false); setPinned(false); } else { setOpen(true); setPinned(true); }
        }}
        onPointerEnter={(e) => { if (e.pointerType === "mouse") setOpen(true); }}
        onPointerLeave={(e) => { if (e.pointerType === "mouse" && !pinned) setOpen(false); }}
        className={`inline-flex shrink-0 items-center justify-center w-[18px] h-[18px] rounded-full border border-slate-400 dark:border-slate-500 text-slate-500 dark:text-slate-400 text-[11px] font-semibold leading-none align-middle hover:border-brand hover:text-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand ${className}`}
      >
        ?
      </button>
      {open && createPortal(
        <div
          ref={pop}
          role="tooltip"
          style={{ position: "fixed", top: pos?.top ?? -9999, left: pos?.left ?? -9999, width: pos?.maxW ?? 300, zIndex: 100 }}
          className="max-h-[70vh] overflow-y-auto overscroll-contain rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 shadow-xl p-3 text-sm text-slate-700 dark:text-slate-200 font-normal normal-case tracking-normal text-left"
          onPointerEnter={(e) => { if (e.pointerType === "mouse") setOpen(true); }}
          onPointerLeave={(e) => { if (e.pointerType === "mouse" && !pinned) setOpen(false); }}
        >
          {heading && <div className="font-medium mb-1">{heading}</div>}
          <p className="leading-snug">{shown}</p>
          {!text && t?.legal && t.legal.length > 0 && <LegalBox items={t.legal} compact />}
          {topic && t && (
            <Link to={`/help#${topic}`} onClick={() => { setOpen(false); setPinned(false); }} className="inline-block mt-2 text-brand hover:underline text-xs font-medium">
              Mehr in der Hilfe →
            </Link>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}

/** Abschnitt "Rechte und Pflichten" (im "?" kompakt, auf der Hilfeseite ausführlich) */
export function LegalBox({ items, compact = false }: { items: string[]; compact?: boolean }) {
  return (
    <div className={`mt-2.5 rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-950 dark:text-amber-100 ${compact ? "p-2.5 text-xs" : "p-3 text-sm"}`}>
      <p className="font-semibold mb-1">§ Deine Rechte und Pflichten</p>
      <ul className="space-y-1 list-disc pl-4 leading-snug">
        {items.map((x, i) => <li key={i}>{x}</li>)}
      </ul>
      <p className={`mt-1.5 text-amber-800/70 dark:text-amber-200/60 ${compact ? "text-[10px]" : "text-xs"}`}>{LEGAL_STAND}</p>
    </div>
  );
}

/** Aufklappbare Leiste "§ Rechte und Pflichten" oben auf der Seite - zeigt die Punkte zur gerade offenen Funktion */
export function LegalBar({ topic }: { topic: string }) {
  const t = helpTopic(topic);
  const [open, setOpen] = useState(false);
  if (!t?.legal || t.legal.length === 0) return null;
  return (
    <div className="mb-3">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-50 dark:bg-amber-900/20 text-amber-900 dark:text-amber-100 ring-1 ring-amber-200 dark:ring-amber-800 text-xs font-medium hover:bg-amber-100">
        <span className="font-semibold">§</span> Rechte und Pflichten <span className="text-amber-700/70 dark:text-amber-200/60 font-normal hidden sm:inline">· {t.title}</span>
        <span className={`transition-transform ${open ? "rotate-180" : ""}`} aria-hidden>▾</span>
      </button>
      {open && <LegalBox items={t.legal} />}
    </div>
  );
}

/** Eine Zeile Kurzerklärung mit "Mehr"-Link, z.B. unter den Reitern einer Seite. */
export function HelpLine({ topic, className = "" }: { topic: string; className?: string }) {
  const t = helpTopic(topic);
  if (!t) return null;
  return (
    <p className={`text-sm text-slate-500 dark:text-slate-400 mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 ${className}`}>
      <span className="inline-flex items-center justify-center w-[18px] h-[18px] rounded-full border border-slate-400 text-[11px] font-semibold shrink-0" aria-hidden>?</span>
      <span>{t.short}</span>
      <Link to={`/help#${topic}`} className="text-brand hover:underline whitespace-nowrap">Mehr in der Hilfe</Link>
    </p>
  );
}
