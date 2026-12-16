import Link from "next/link";

const chapters = [
  { time: "00:00", title: "A familiar HR challenge", detail: "See a team working through spreadsheets and paperwork." },
  { time: "00:06", title: "Mobile attendance", detail: "Employees can mark attendance from the Clocked HRMS AI app." },
  { time: "00:10", title: "Leave and approvals", detail: "Submit a leave request on mobile and review it from the manager dashboard." },
  { time: "00:14", title: "HR overview", detail: "Bring attendance and leave activity together in one dashboard." },
];

export function WorkflowVideoSection() {
  return (
    <section id="workflow-video" aria-labelledby="workflow-video-title" className="relative isolate overflow-hidden border-y border-slate-200/80 bg-gradient-to-b from-white to-indigo-50/50 px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
      <div aria-hidden="true" className="lp-liquid-glow pointer-events-none absolute -right-40 top-0 -z-10 h-96 w-96 rounded-full bg-indigo-300/20 blur-[100px]" />
      <div className="mx-auto grid max-w-6xl items-start gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:gap-14">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-indigo-600">The Clocked workflow</p>
          <h2 id="workflow-video-title" className="mt-3 max-w-2xl text-3xl font-extrabold leading-tight tracking-[-0.035em] text-slate-950 sm:text-4xl">See how HR work moves from scattered tasks to one clear flow</h2>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-600 sm:text-base">See an employee mark attendance and request leave on mobile, then follow the manager’s approval and HR overview.</p>
          <div className="lp-glass-surface mt-8 rounded-[1.6rem] p-2 shadow-[0_25px_80px_-36px_rgba(30,27,75,.4)] sm:rounded-[2rem] sm:p-3">
            <video className="aspect-video w-full rounded-[1.2rem] bg-slate-950 text-white shadow-inner sm:rounded-[1.5rem]" controls playsInline preload="metadata" poster="/videos/clocked-hrms-ai-poster.png" aria-label="Clocked HRMS AI employee attendance and leave walkthrough">
              <source src="/videos/clocked-hrms-ai.mp4" type="video/mp4" />
              Your browser does not support embedded video. <a className="underline" href="/videos/clocked-hrms-ai.mp4">Download the video</a>.
            </video>
          </div>
          <p className="mt-3 text-xs text-slate-500">This short video is an illustrative product walkthrough.</p>
        </div>

        <aside className="lg:sticky lg:top-24">
          <h3 className="text-lg font-bold text-slate-950">What the video covers</h3>
          <ol className="mt-4 divide-y divide-slate-200/80 rounded-2xl border border-slate-200/80 bg-white/80 px-4 shadow-sm backdrop-blur-xl sm:px-5">
            {chapters.map((chapter, index) => (
              <li key={chapter.time} className="flex gap-3 py-3.5">
                <span className="mt-0.5 shrink-0 font-mono text-[10px] font-bold text-indigo-600">{chapter.time}</span>
                <span><span className="block text-xs font-bold text-slate-900">{chapter.title}</span><span className="mt-1 block text-[11px] leading-5 text-slate-600">{chapter.detail}</span></span>
                <span className="sr-only">Chapter {index + 1}</span>
              </li>
            ))}
          </ol>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href="/register" className="inline-flex h-11 items-center justify-center rounded-full bg-slate-950 px-5 text-sm font-bold text-white transition hover:bg-slate-800">Start a free trial</Link>
            <Link href="/pricing" className="inline-flex h-11 items-center justify-center rounded-full border border-slate-200 bg-white px-5 text-sm font-bold text-slate-700 transition hover:border-indigo-200 hover:text-indigo-700">Explore pricing</Link>
          </div>
        </aside>
      </div>
    </section>
  );
}
