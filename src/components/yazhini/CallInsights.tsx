import { summarizeCalls, type CallRecord } from "@/lib/yazhiniAnalytics";

const CARD = "rounded-3xl border border-slate-200/90 bg-white p-5 shadow-[0_18px_50px_-36px_rgba(15,23,42,0.35)]";

export default function CallInsights({ calls }: { calls: CallRecord[] }) {
  const summary = summarizeCalls(calls);
  const peak = Math.max(1, ...summary.daily.map((day) => day.count));
  const top = Math.max(1, ...summary.byPurpose.map((item) => item.count));
  const shortDate = (date: Date) => date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  const tiles = [
    ["Calls", summary.total, "In recent history"],
    ["Connect rate", summary.connectRate === null ? "—" : `${summary.connectRate}%`, "Completed ÷ finished calls"],
    ["Not reached", summary.missed, "Failed, busy or no answer"],
    ["Responses captured", summary.withResponse, summary.open ? `${summary.open} still in progress` : "Saved by the agent"],
  ];

  return (
    <section aria-label="Call analysis" className="space-y-4">
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(([title, value, hint]) => (
          <div key={title} className={CARD}>
            <dt className="text-xs font-semibold text-slate-500">{title}</dt>
            <dd className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">{value}</dd>
            <dd className="mt-1 text-xs text-slate-500">{hint}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className={CARD}>
          <h2 className="text-sm font-semibold text-slate-900">Calls per day · last 14 days</h2>
          <div className="mt-4 flex h-32 items-end gap-0.5 border-b border-slate-200" role="img" aria-label={summary.daily.map((day) => `${shortDate(day.date)}: ${day.count}`).join(", ")}>
            {summary.daily.map((day) => (
              <div key={day.key} title={`${shortDate(day.date)}: ${day.count} call${day.count === 1 ? "" : "s"}`} className="group flex h-full flex-1 items-end justify-center">
                <div className="w-full max-w-6 rounded-t bg-indigo-600 transition group-hover:bg-indigo-800" style={{ height: day.count ? `${Math.max(6, (day.count / peak) * 100)}%` : 0 }} />
              </div>
            ))}
          </div>
          <div className="mt-2 flex justify-between text-[11px] text-slate-500"><span>{shortDate(summary.daily[0].date)}</span><span>Busiest day: {Math.max(0, ...summary.daily.map((day) => day.count))}</span><span>Today</span></div>
        </div>
        <div className={CARD}>
          <h2 className="text-sm font-semibold text-slate-900">What calls were about</h2>
          {summary.byPurpose.length === 0 ? <p className="mt-6 text-center text-sm text-slate-500">Shows after the first call.</p> : (
            <ul className="mt-4 space-y-3">
              {summary.byPurpose.map((item) => (
                <li key={item.title} className="text-xs">
                  <div className="flex justify-between text-slate-700"><span>{item.title}</span><strong>{item.count}</strong></div>
                  <div className="mt-1 h-2 rounded bg-slate-100"><div className="h-2 rounded bg-indigo-600" style={{ width: `${(item.count / top) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
