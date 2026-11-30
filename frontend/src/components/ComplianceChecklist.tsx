import { useEffect, useState } from "react";
import { api } from "../api/client";
import { useAuthStore } from "../store/authStore";
import { useToast } from "./Toast";

/** Pflichten-Checkliste (Hilfe → "Deine Rechte und Pflichten"): abhaken oder wieder öffnen; offene Punkte stehen auch unter "Heute zu tun". */
interface Task {
  id: string;
  title: string;
  detail: string;
  doneAt: string | null;
  snoozedUntil: string | null;
}

export function ComplianceChecklist() {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const isAdmin = useAuthStore((s) => s.user?.role === "ADMIN");
  const showToast = useToast();
  const load = () => api.get<Task[]>("/compliance").then((r) => setTasks(r.data)).catch(() => setTasks([]));
  useEffect(() => { void load(); }, []);

  async function set(t: Task, status: "done" | "open") {
    try {
      await api.post(`/compliance/${t.id}`, { status });
      await load();
    } catch (e: any) {
      showToast(e?.response?.data?.error ?? "Das hat nicht geklappt", "error");
    }
  }

  if (!tasks || tasks.length === 0) return null;
  const done = tasks.filter((t) => t.doneAt).length;
  return (
    <div className="mt-3 rounded-xl bg-slate-50 dark:bg-slate-900/40 p-3">
      <p className="text-sm font-semibold">Deine Checkliste <span className="font-normal text-slate-500">· {done} von {tasks.length} erledigt</span></p>
      <p className="text-xs text-slate-500 mb-2">Offene Punkte stehen auf der Startseite unter „Heute zu tun“, bis du sie abhakst.</p>
      <ul className="space-y-1.5">
        {tasks.map((t) => (
          <li key={t.id}>
            <label className={`flex items-start gap-2.5 rounded-lg bg-white dark:bg-slate-800 px-3 py-2 shadow ${isAdmin ? "cursor-pointer" : ""}`}>
              <input type="checkbox" checked={!!t.doneAt} disabled={!isAdmin} onChange={(e) => set(t, e.target.checked ? "done" : "open")} className="mt-1 accent-[rgb(var(--brand))]" />
              <span className="min-w-0">
                <span className={`block text-sm font-medium ${t.doneAt ? "line-through text-slate-400" : ""}`}>{t.title}</span>
                <span className="block text-xs text-slate-500">{t.detail}</span>
                {t.doneAt && <span className="block text-[11px] text-emerald-700 dark:text-emerald-400">erledigt am {new Date(t.doneAt).toLocaleDateString("de-DE")}</span>}
                {!t.doneAt && t.snoozedUntil && new Date(t.snoozedUntil) > new Date() && <span className="block text-[11px] text-amber-700 dark:text-amber-400">zurückgestellt bis {new Date(t.snoozedUntil).toLocaleDateString("de-DE")}</span>}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
