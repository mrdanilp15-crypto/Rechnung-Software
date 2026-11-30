import { describe, expect, it } from "vitest";
import { COMPLIANCE_TASKS, openComplianceTasks } from "../src/modules/compliance/checklist";
import { buildTodo } from "../src/modules/todo/build";

const now = new Date("2026-11-30T12:00:00Z");
const empty = { now, overdueInvoices: [], openQuotes: [], orders: [], oldDrafts: 0, lowStock: [], maintenanceDue: [], unmatchedPayments: 0, lowProducts: [], unassignedJobs: [] };

describe("Pflichten-Checkliste", () => {
  it("erledigte und zurückgestellte Punkte sind nicht offen, abgelaufene Zurückstellung schon", () => {
    const open = openComplianceTasks({ lucid: { doneAt: "2026-11-01T00:00:00Z" }, dual: { snoozedUntil: "2026-12-10T00:00:00Z" }, widerruf: { snoozedUntil: "2026-11-01T00:00:00Z" } }, now).map((t) => t.id);
    expect(open).not.toContain("lucid");
    expect(open).not.toContain("dual");
    expect(open).toContain("widerruf");
    expect(open).toHaveLength(COMPLIANCE_TASKS.length - 2);
  });

  it("erscheint unter Heute zu tun mit Erledigt und Später", () => {
    const items = buildTodo({ ...empty, compliance: [COMPLIANCE_TASKS[1]], manufacturerMissing: ["Anschrift"] });
    const c = items.find((i) => i.id === "compliance-lucid")!;
    expect(c.action).toEqual({ label: "Erledigt", method: "POST", url: "/compliance/lucid", body: { status: "done" } });
    expect(c.secondaryAction?.body).toEqual({ status: "snooze" });
    expect(items.find((i) => i.id === "manufacturer-info")?.detail).toContain("Anschrift");
  });
});
