import { useEffect, useState } from "react";

/**
 * Sprung zu einem Eintrag (aus Meldung, "Heute zu tun" oder Startseite): Sobald die Liste geladen ist, wird zum Element
 * mit der id `${prefix}-${id}` gescrollt und es einige Sekunden hervorgehoben. Gibt die gerade hervorgehobene id zurück.
 */
export function useScrollHighlight(id: string | null, ready: boolean, prefix: string): string | null {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    if (!id || !ready) return;
    let off: ReturnType<typeof setTimeout> | undefined;
    const t = setTimeout(() => {
      const el = document.getElementById(`${prefix}-${id}`);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setActive(id);
      off = setTimeout(() => setActive(null), 5000);
    }, 150);
    return () => {
      clearTimeout(t);
      if (off) clearTimeout(off);
    };
  }, [id, ready, prefix]);
  return active;
}

/** Klassen für einen hervorgehobenen Listeneintrag */
export const HIGHLIGHT = "bg-amber-50 ring-2 ring-amber-300 ring-inset transition-colors";
