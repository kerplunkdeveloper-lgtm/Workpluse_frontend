import { chromium } from "@playwright/test";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const projectRoot = process.cwd();
const outputDirectory = path.join(projectRoot, "public", "videos");
const temporaryDirectory = mkdtempSync(path.join(tmpdir(), "clocked-saas-video-"));
const htmlPath = path.join(temporaryDirectory, "explainer.html");
const videoPath = path.join(outputDirectory, "clocked-saas-workflow.webm");
const posterPath = path.join(outputDirectory, "clocked-saas-workflow-poster.png");
const clockedIconData = `data:image/png;base64,${readFileSync(path.join(projectRoot, "public", "clocked-checkmark-icon.png")).toString("base64")}`;

const scenes = [
  {
    eyebrow: "The everyday HR problem",
    title: "People work. Paperwork piles up.",
    body: "Attendance in one sheet. Leave requests in chat. Overtime in a message. Payroll trying to reconcile it all at month end.",
    visual: "problem",
    cue: "Disconnected tools make everyday HR harder than it needs to be.",
  },
  {
    eyebrow: "One connected workspace",
    title: "Bring the whole company into one flow.",
    body: "Set up your company, branches, roles, policies, and billing in one workspace that grows with your team.",
    visual: "workspace",
    cue: "Start with company setup, locations, policies, and access.",
  },
  {
    eyebrow: "People operations",
    title: "Give every employee one clear record.",
    body: "Organize teams, assign shifts, invite new hires, collect documents, and manage each employee through their lifecycle.",
    visual: "people",
    cue: "Connect employee profiles, onboarding, departments, and shifts.",
  },
  {
    eyebrow: "Attendance and approvals",
    title: "Make the workday easy to review.",
    body: "Capture punches across branches and mobile teams. Review leave, corrections, expenses, and exceptions with an approval trail.",
    visual: "attendance",
    cue: "Attendance, requests, and decisions stay in the same workflow.",
  },
  {
    eyebrow: "Planned overtime",
    title: "Make overtime clear before it starts.",
    body: "For a 9 AM–6 PM shift, set OT eligibility to 7 PM. The 6–7 PM buffer is excluded. Approval unlocks a separate OT punch session.",
    visual: "overtime",
    cue: "A 10 PM regular punch-out without approved OT is attendance only.",
  },
  {
    eyebrow: "Payroll you can trace",
    title: "Calculate pay from reviewed records.",
    body: "Payroll uses completed approved OT punches, capped by the approved time. HR prepares the run; an authorized admin approves and disburses it.",
    visual: "payroll",
    cue: "Only a completed approved OT session becomes payable OT.",
  },
  {
    eyebrow: "Lifecycle and governance",
    title: "Keep every decision accountable.",
    body: "Manage onboarding, assets, performance, exits, reports, permissions, subscription, and audit history from connected modules.",
    visual: "governance",
    cue: "The same workspace carries through employee lifecycle and reporting.",
  },
  {
    eyebrow: "Clocked HRMS",
    title: "Your people. One clear workflow.",
    body: "Replace scattered HR tasks with a connected path from setup and attendance to payroll and governance.",
    visual: "finish",
    cue: "Start your 14-day trial and set up your company workflow.",
  },
];

const visualFor = (kind) => {
  const check = '<span class="check">✓</span>';
  const chip = (icon, title, value, tone = "indigo") => `<div class="metric ${tone}"><span>${icon}</span><strong>${value}</strong><small>${title}</small></div>`;
  const row = (icon, title, detail, status = "Ready", tone = "green") => `<div class="row"><span class="row-icon ${tone}">${icon}</span><span class="row-copy"><b>${title}</b><small>${detail}</small></span><span class="status ${tone}">${status}</span></div>`;
  if (kind === "problem") return `
    <div class="messy-grid">
      <article class="messy-card spreadsheet"><span class="messy-icon">▦</span><b>Attendance.xlsx</b><small>Which version is final?</small><span class="red-tag">3 copies</span></article>
      <article class="messy-card chat"><span class="messy-icon">◌</span><b>Leave in chat</b><small>Was it approved?</small><span class="amber-tag">No record</span></article>
      <article class="messy-card paper"><span class="messy-icon">◷</span><b>Overtime note</b><small>Which hours count?</small><span class="amber-tag">Unclear</span></article>
      <article class="messy-card payroll"><span class="messy-icon">₹</span><b>Payroll day</b><small>Reconcile everything</small><span class="red-tag">Manual work</span></article>
      <div class="messy-center">Too many disconnected<br/>steps</div>
    </div>`;
  if (kind === "workspace") return `
    <div class="app-preview"><div class="app-top"><span class="brand-mark">C</span><div><b>Acme Workspace</b><small>Company administration</small></div><span class="top-pill">SETUP</span></div>
      <div class="metrics">${chip("⌂", "Branches", "03", "blue")}${chip("◫", "Policies", "Ready", "violet")}${chip("◷", "Shifts", "06", "cyan")}</div>
      ${row("⌖", "Company locations", "Branch geofences and timezone", "Configured")}
      ${row("⚙", "Attendance policy", "Grace, breaks, and weekly offs", "Reviewed")}
      ${row("▣", "Payroll cycle", "Company pay period and day basis", "Ready")}
    </div>`;
  if (kind === "people") return `
    <div class="app-preview"><div class="app-top"><span class="brand-mark">C</span><div><b>People operations</b><small>One employee lifecycle</small></div><span class="top-pill green">TEAM</span></div>
      <div class="people-head"><div></div><span>EMPLOYEE</span><span>TEAM</span><span>STATUS</span></div>
      ${[["AR", "Ananya Rao", "Operations", "Active"], ["IS", "Imran Shaikh", "Warehouse", "Onboarding"], ["LI", "Lakshmi Iyer", "Finance", "Documents"]].map((person, index) => `<div class="person-row"><span class="avatar avatar-${index}">${person[0]}</span><b>${person[1]}</b><span>${person[2]}</span><span class="mini-status">${person[3]}</span></div>`).join("")}
      <div class="workflow-line"><span>${check} Invite</span><i></i><span>${check} Verify</span><i></i><span>Activate</span></div>
    </div>`;
  if (kind === "attendance") return `
    <div class="app-preview"><div class="app-top"><span class="brand-mark">C</span><div><b>Today’s attendance</b><small>Team activity and requests</small></div><span class="live-dot">LIVE</span></div>
      <div class="metrics">${chip("◉", "Present", "84", "green")}${chip("⌂", "Remote", "12", "blue")}${chip("◷", "Review", "04", "amber")}</div>
      ${row("✓", "Punch recorded", "Branch location checked", "Verified")}
      ${row("◷", "Leave request", "Waiting for manager review", "Pending", "amber")}
      ${row("↻", "Offline punch", "Saved time syncs when connected", "Synced", "blue")}
    </div>`;
  if (kind === "overtime") return `
    <div class="app-preview"><div class="app-top"><span class="brand-mark">C</span><div><b>General Shift · IST</b><small>09:00 AM–06:00 PM</small></div><span class="top-pill violet">OVERTIME</span></div>
      <div class="ot-timeline"><div class="time-box"><small>REGULAR SHIFT</small><b>09:00 AM</b><i></i><b>06:00 PM</b></div><div class="buffer-box"><span>06:00–07:00 PM</span><b>Excluded buffer</b></div><div class="time-box eligible"><small>OT ELIGIBLE</small><b>07:00 PM</b><i></i><b>Requested end</b></div></div>
      ${row("✓", "Manager approved", "Separate OT session enabled at 7 PM", "Approved", "green")}
      ${row("◷", "OT punch session", "Actual completed time flows to payroll", "Separate", "violet")}
      <div class="notice">Regular punch-out at 10 PM alone does not create OT pay.</div>
    </div>`;
  if (kind === "payroll") return `
    <div class="app-preview"><div class="app-top"><span class="brand-mark">C</span><div><b>Payroll review</b><small>Monthly run · reviewable inputs</small></div><span class="top-pill green">DRAFT</span></div>
      <div class="salary-row"><span>Base and allowances</span><b>Configured salary</b></div>
      <div class="salary-row"><span>Approved OT session</span><b class="pay-green">Completed time</b></div>
      <div class="salary-row"><span>Unrequested late punch</span><b class="pay-muted">No OT added</b></div>
      <div class="salary-total"><span>Review pay inputs</span><strong>Admin approval</strong></div>
      <div class="approval-line"><span>HR prepares</span><i></i><span>Admin approves</span><i></i><span>Disburse</span></div>
    </div>`;
  if (kind === "governance") return `
    <div class="app-preview"><div class="app-top"><span class="brand-mark">C</span><div><b>Workspace control</b><small>Lifecycle through governance</small></div><span class="top-pill">CONTROL</span></div>
      ${row("＋", "New hire onboarding", "Profile and documents reviewed", "Complete")}
      ${row("▣", "Asset clearance", "Ownership and return tracked", "In progress", "amber")}
      ${row("▤", "Reports and audit", "Decisions have a history", "Available", "blue")}
      <div class="governance-chips"><span>Role permissions</span><span>Subscription</span><span>Reports</span></div>
    </div>`;
  return `
    <div class="finish-visual"><span class="finish-orbit orbit-one"></span><span class="finish-orbit orbit-two"></span><span class="finish-logo">C</span><div class="finish-check">✓</div><b>Everything in one workforce workspace</b><small>Setup → People → Attendance → Payroll → Governance</small></div>`;
};

const documentHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Clocked HRMS — one clear workflow</title>
<style>
*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#090e22;color:#f8fafc;font-family:Inter,Segoe UI,Arial,sans-serif}body{position:relative;background:radial-gradient(ellipse at 20% 0%,rgba(79,70,229,.24),transparent 45%),radial-gradient(ellipse at 92% 82%,rgba(6,182,212,.14),transparent 42%),#090e22}.grid{position:absolute;inset:0;opacity:.14;background-image:linear-gradient(rgba(255,255,255,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.07) 1px,transparent 1px);background-size:48px 48px;mask-image:radial-gradient(ellipse,black,transparent 82%)}.orb{position:absolute;width:440px;height:440px;border-radius:50%;filter:blur(110px);opacity:.25;animation:float 12s ease-in-out infinite alternate}.orb.one{left:-190px;top:180px;background:#6366f1}.orb.two{right:-170px;bottom:-180px;background:#06b6d4;animation-delay:-4s}@keyframes float{to{transform:translate(60px,-30px) scale(1.1)}}.shell{position:relative;z-index:1;width:100%;height:100%;padding:50px 76px 40px;display:grid;grid-template-rows:auto 1fr auto;gap:30px}.topline{display:flex;align-items:center;justify-content:space-between}.brand{display:flex;align-items:center;gap:12px;font-weight:750;letter-spacing:-.03em;font-size:20px}.brand-icon{display:flex;align-items:center;justify-content:center;width:38px;height:38px;border-radius:13px;background:linear-gradient(135deg,#6366f1,#4f46e5);font-weight:900;box-shadow:0 10px 28px rgba(79,70,229,.45)}.brand small{display:block;margin-top:3px;color:#94a3b8;font-weight:500;letter-spacing:.02em;font-size:10px}.tag{border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.06);border-radius:999px;padding:9px 14px;color:#c7d2fe;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase}.content{display:grid;grid-template-columns:.93fr 1.07fr;gap:68px;align-items:center;min-height:0}.copy{padding:0 0 8px}.eyebrow{font-size:11px;letter-spacing:.19em;text-transform:uppercase;color:#a5b4fc;font-weight:800;display:flex;align-items:center;gap:10px}.eyebrow:before{content:"";width:22px;height:1px;background:#818cf8}.title{font-size:54px;line-height:1.04;letter-spacing:-.055em;font-weight:790;margin:22px 0 0;max-width:600px}.body{font-size:18px;line-height:1.65;color:#b8c1d6;max-width:570px;margin:20px 0 0}.cue{font-size:13px;color:#c4b5fd;margin-top:20px;font-weight:650}.visual-wrap{position:relative;padding:13px;border:1px solid rgba(255,255,255,.18);border-radius:30px;background:linear-gradient(145deg,rgba(255,255,255,.15),rgba(255,255,255,.045));box-shadow:0 34px 90px -45px rgba(0,0,0,.85),inset 0 1px 0 rgba(255,255,255,.2);backdrop-filter:blur(18px)}.visual{background:#fff;border-radius:20px;color:#15203b;min-height:424px;padding:24px;overflow:hidden;box-shadow:0 1px 2px rgba(15,23,42,.1)}.app-top{display:flex;align-items:center;gap:12px;margin-bottom:20px}.brand-mark{width:40px;height:40px;flex:none;border-radius:13px;background:linear-gradient(135deg,#6366f1,#4338ca);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:19px;box-shadow:0 8px 18px rgba(79,70,229,.25)}.app-top b{display:block;font-size:14px;letter-spacing:-.01em}.app-top small{display:block;color:#778198;font-size:10px;margin-top:4px}.top-pill,.live-dot{margin-left:auto;padding:6px 10px;border-radius:99px;background:#eef2ff;color:#4f46e5;font-size:9px;font-weight:800;letter-spacing:.1em}.top-pill.green{background:#ecfdf5;color:#047857}.top-pill.violet{background:#f5f3ff;color:#6d28d9}.live-dot{background:#ecfdf5;color:#047857}.metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:14px 0 16px}.metric{border:1px solid #e7eaf2;border-radius:14px;padding:11px 12px;background:#fafbff}.metric span{display:block;color:#6366f1;font-size:12px}.metric strong{display:block;margin-top:5px;font-size:17px;letter-spacing:-.03em}.metric small{display:block;margin-top:3px;color:#7c879d;font-size:9px}.metric.green span{color:#059669}.metric.blue span{color:#0284c7}.metric.violet span{color:#7c3aed}.metric.cyan span{color:#0891b2}.metric.amber span{color:#d97706}.row{display:flex;align-items:center;gap:10px;margin-top:9px;padding:11px;border:1px solid #edf0f5;border-radius:13px;background:#fff}.row-icon{width:30px;height:30px;flex:none;border-radius:10px;display:flex;align-items:center;justify-content:center;background:#ecfdf5;color:#059669;font-weight:900}.row-icon.amber{background:#fffbeb;color:#b45309}.row-icon.blue{background:#eff6ff;color:#2563eb}.row-icon.violet{background:#f5f3ff;color:#7c3aed}.row-copy{flex:1;min-width:0}.row-copy b{display:block;font-size:10px}.row-copy small{display:block;margin-top:3px;color:#8992a4;font-size:9px}.status{color:#047857;background:#ecfdf5;border-radius:99px;padding:5px 7px;font-size:8px;font-weight:800;white-space:nowrap}.status.amber{background:#fffbeb;color:#a16207}.status.blue{background:#eff6ff;color:#1d4ed8}.status.violet{background:#f5f3ff;color:#6d28d9}.messy-grid{height:370px;position:relative;display:grid;grid-template-columns:1fr 1fr;gap:15px;padding:14px}.messy-card{position:relative;z-index:1;border:1px solid #e9eaf0;border-radius:18px;background:#fff;padding:18px 16px;box-shadow:0 14px 35px -25px rgba(15,23,42,.45);display:flex;flex-direction:column;justify-content:center}.messy-card:nth-child(2){transform:translateY(16px) rotate(1.5deg)}.messy-card:nth-child(3){transform:translateY(-10px) rotate(-1deg)}.messy-card:nth-child(4){transform:translateY(14px) rotate(1deg)}.messy-icon{width:34px;height:34px;border-radius:11px;background:#f1f5f9;color:#475569;display:flex;align-items:center;justify-content:center;font-size:17px;margin-bottom:12px}.messy-card b{font-size:12px}.messy-card small{margin-top:5px;color:#8791a4;font-size:10px}.red-tag,.amber-tag{margin-top:13px;font-size:8px;text-transform:uppercase;letter-spacing:.08em;font-weight:800;color:#be123c}.amber-tag{color:#b45309}.messy-center{position:absolute;z-index:2;left:50%;top:50%;transform:translate(-50%,-50%);background:#151a2e;color:white;text-align:center;border:1px solid rgba(255,255,255,.2);border-radius:15px;padding:13px 16px;font-size:11px;line-height:1.4;font-weight:800;box-shadow:0 15px 36px rgba(15,23,42,.22)}.people-head,.person-row{display:grid;grid-template-columns:44px 1.4fr .9fr .9fr;align-items:center;gap:10px}.people-head{color:#98a1b3;font-size:8px;font-weight:800;letter-spacing:.12em;padding:5px 8px}.person-row{border:1px solid #edf0f5;border-radius:12px;padding:9px 8px;margin-top:8px;font-size:9px;color:#596276}.person-row b{font-size:10px;color:#1e293b}.avatar{width:30px;height:30px;border-radius:10px;background:#e0e7ff;color:#4338ca;display:flex;align-items:center;justify-content:center;font-weight:800}.avatar-1{background:#ffedd5;color:#c2410c}.avatar-2{background:#dcfce7;color:#047857}.mini-status{padding:5px 6px;border-radius:99px;background:#f1f5f9;text-align:center;font-size:8px;font-weight:700}.workflow-line,.approval-line{display:flex;align-items:center;justify-content:space-between;margin-top:20px;padding:12px;border-radius:12px;background:#f8fafc;color:#536079;font-size:9px;font-weight:750}.workflow-line i,.approval-line i{height:1px;flex:1;margin:0 8px;background:#cbd5e1}.ot-timeline{display:grid;grid-template-columns:1fr .85fr 1fr;gap:8px;align-items:stretch;margin:15px 0}.time-box,.buffer-box{border:1px solid #e6e9f0;border-radius:13px;padding:12px;display:flex;flex-direction:column;justify-content:center;gap:6px}.time-box small{font-size:8px;color:#64748b;font-weight:800;letter-spacing:.1em}.time-box b{font-size:13px}.time-box i{height:1px;background:#d9deea}.time-box.eligible{border-color:#c4b5fd;background:#f5f3ff;color:#5b21b6}.buffer-box{background:#fff7ed;border-color:#fed7aa;text-align:center;color:#9a3412}.buffer-box span{font-size:9px;font-weight:800}.buffer-box b{font-size:8px}.notice{margin-top:12px;background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;border-radius:11px;padding:10px;font-size:9px;font-weight:700;line-height:1.4}.salary-row{display:flex;justify-content:space-between;align-items:center;padding:15px 12px;border-bottom:1px solid #edf0f5;font-size:10px;color:#667085}.salary-row b{color:#26324b}.pay-green{color:#047857!important}.pay-muted{color:#94a3b8!important}.salary-total{display:flex;justify-content:space-between;align-items:center;margin-top:14px;background:#f5f3ff;border:1px solid #ddd6fe;border-radius:13px;padding:14px;font-size:10px;color:#5b21b6}.salary-total strong{font-size:12px}.finish-visual{height:370px;border-radius:17px;background:radial-gradient(circle at 50% 44%,rgba(99,102,241,.18),transparent 40%),linear-gradient(150deg,#f8fafc,#eef2ff);position:relative;display:flex;align-items:center;justify-content:center;flex-direction:column;overflow:hidden}.finish-logo{width:88px;height:88px;display:flex;align-items:center;justify-content:center;border-radius:28px;background:linear-gradient(135deg,#6366f1,#4338ca);color:white;font-size:42px;font-weight:900;box-shadow:0 20px 55px rgba(79,70,229,.35);z-index:1}.finish-check{position:absolute;left:calc(50% + 42px);top:calc(50% - 43px);width:30px;height:30px;border-radius:50%;background:#059669;color:white;display:flex;align-items:center;justify-content:center;border:3px solid white;z-index:2}.finish-visual>b{margin-top:22px;font-size:14px;z-index:1}.finish-visual>small{margin-top:8px;color:#737e94;font-size:10px;z-index:1}.finish-orbit{position:absolute;width:245px;height:245px;border:1px solid rgba(99,102,241,.18);border-radius:50%;animation:orbit 20s linear infinite}.orbit-two{width:330px;height:330px;animation-direction:reverse;border-color:rgba(6,182,212,.16)}@keyframes orbit{to{transform:rotate(360deg)}}.bottom{display:flex;align-items:center;gap:20px}.timeline{position:relative;flex:1;height:3px;background:rgba(255,255,255,.12);overflow:hidden;border-radius:99px}.timeline-fill{height:100%;width:0;background:linear-gradient(90deg,#818cf8,#22d3ee);box-shadow:0 0 16px rgba(129,140,248,.7)}.counter{font-size:10px;color:#8290aa;font-variant-numeric:tabular-nums;letter-spacing:.12em}.sound{font-size:9px;color:#7986a1;margin-left:auto}.fade-in{animation:fadeIn .7s cubic-bezier(.2,.8,.2,1) both}.fade-out{animation:fadeOut .45s ease both}@keyframes fadeIn{from{opacity:0;transform:translateY(13px)}to{opacity:1;transform:translateY(0)}}@keyframes fadeOut{to{opacity:0;transform:translateY(-8px)}}.progress{transition:width .1s linear}.check{color:#fff;width:17px;height:17px;display:flex;align-items:center;justify-content:center;background:#059669;border-radius:50%;font-size:10px}
@media(max-width:900px){.shell{padding:35px 42px 30px;gap:18px}.content{gap:32px}.title{font-size:43px}.body{font-size:15px}.visual{min-height:380px;padding:18px}}
@media(max-width:700px){.shell{padding:22px 20px 18px;gap:14px}.topline{align-items:flex-start}.brand{font-size:15px}.brand-icon{height:31px;width:31px;border-radius:10px}.tag{font-size:8px;padding:7px 9px}.content{grid-template-columns:1fr;gap:15px;align-content:center}.copy{text-align:center;padding:0}.eyebrow{justify-content:center;font-size:9px}.title{font-size:32px;margin-top:13px}.body{font-size:12px;line-height:1.5;margin:10px auto 0;max-width:530px}.cue{font-size:10px;margin-top:9px}.visual-wrap{padding:7px;border-radius:21px;max-width:530px;width:100%;margin:0 auto}.visual{min-height:278px;padding:13px;border-radius:15px}.app-top{margin-bottom:11px}.app-top b{font-size:11px}.app-top small{font-size:8px}.brand-mark{height:31px;width:31px;border-radius:10px;font-size:15px}.metrics{gap:6px;margin:9px 0}.metric{padding:7px;border-radius:10px}.metric strong{font-size:13px}.metric small{font-size:7px}.row{margin-top:6px;padding:7px;gap:7px}.row-icon{width:24px;height:24px;border-radius:8px;font-size:11px}.row-copy b{font-size:8px}.row-copy small{font-size:7px;margin-top:2px}.status{font-size:7px;padding:4px 5px}.messy-grid{height:240px;gap:8px;padding:3px}.messy-card{padding:10px;border-radius:12px}.messy-icon{height:25px;width:25px;margin-bottom:7px;font-size:12px}.messy-card b{font-size:9px}.messy-card small{font-size:7px}.messy-center{font-size:8px;padding:9px 10px}.people-head,.person-row{grid-template-columns:30px 1.3fr .75fr .75fr;gap:5px}.people-head{font-size:6px}.person-row{font-size:7px;padding:6px 5px;margin-top:5px}.person-row b{font-size:7px}.avatar{height:23px;width:23px;border-radius:7px;font-size:7px}.mini-status{font-size:6px;padding:4px}.workflow-line,.approval-line{font-size:7px;margin-top:11px;padding:8px}.ot-timeline{gap:5px;margin:8px 0}.time-box,.buffer-box{padding:7px;gap:4px;border-radius:9px}.time-box small{font-size:6px}.time-box b{font-size:9px}.buffer-box span{font-size:7px}.buffer-box b{font-size:6px}.notice{margin-top:7px;padding:7px;font-size:7px}.salary-row{padding:10px 8px;font-size:8px}.salary-total{padding:10px;margin-top:8px;font-size:8px}.salary-total strong{font-size:9px}.finish-visual{height:238px}.finish-logo{width:62px;height:62px;border-radius:20px;font-size:29px}.finish-visual>b{font-size:10px;margin-top:14px}.finish-visual>small{font-size:7px}.finish-check{left:calc(50% + 30px);top:calc(50% - 31px);width:24px;height:24px}.finish-orbit{width:175px;height:175px}.orbit-two{width:230px;height:230px}.bottom{gap:10px}.counter{font-size:8px}.sound{font-size:7px}}
</style>
<style>.shell{opacity:1;transition:opacity .7s ease,transform .7s ease}.shell.hidden{opacity:0;transform:scale(.985)}.brand-icon{overflow:hidden;padding:3px}.brand-icon img{height:100%;width:100%;object-fit:cover;border-radius:10px}.cue span{display:block;margin-bottom:5px;color:#a5b4fc;font-size:9px;letter-spacing:.14em}.intro{position:fixed;inset:0;z-index:20;display:grid;place-items:center;background:radial-gradient(circle at 50% 46%,rgba(99,102,241,.2),transparent 34%),#090e22;transition:opacity .7s ease}.intro.intro-out{opacity:0;pointer-events:none}.intro-card{display:flex;flex-direction:column;align-items:center;gap:15px;animation:intro-rise .9s cubic-bezier(.2,.8,.2,1) both}.intro-card img{width:126px;height:126px;border-radius:31px;box-shadow:0 24px 70px rgba(49,46,129,.55)}.intro-card strong{font-size:37px;letter-spacing:-.05em}.intro-card small{color:#a5b4fc;font-size:10px;font-weight:800;letter-spacing:.24em;text-transform:uppercase}@keyframes intro-rise{from{opacity:0;transform:translateY(14px) scale(.96)}to{opacity:1;transform:translateY(0) scale(1)}}</style>
<body><div class="grid"></div><div class="orb one"></div><div class="orb two"></div><section class="intro" id="intro"><div class="intro-card"><img src="${clockedIconData}" alt="Clocked checkmark logo"/><strong>Clocked</strong><small>One clear HR workflow</small></div></section><main class="shell hidden" id="shell"><header class="topline"><div class="brand"><span class="brand-icon"><img src="${clockedIconData}" alt=""/></span><span>Clocked<small>HRMS · attendance · payroll</small></span></div><span class="tag">A clearer workday, end to end</span></header><section class="content"><div class="copy" id="copy"></div><div class="visual-wrap"><div class="visual" id="visual"></div></div></section><footer class="bottom"><span class="counter" id="counter">01 / 08</span><div class="timeline"><div id="timeline" class="timeline-fill"></div></div><span class="sound">Animated workflow tour</span></footer></main>
<script>
const scenes=${JSON.stringify(scenes)};const duration=8000;let index=0;let started=0;const copy=document.getElementById('copy');const visual=document.getElementById('visual');const counter=document.getElementById('counter');const timeline=document.getElementById('timeline');function render(){const s=scenes[index];copy.className='copy fade-in';copy.innerHTML='<div class="eyebrow">'+s.eyebrow+'</div><h1 class="title">'+s.title+'</h1><p class="body">'+s.body+'</p><div class="cue"><span>KEY POINT</span>'+s.cue+'</div>';visual.className='visual fade-in';visual.innerHTML=${JSON.stringify(scenes.map(x=>visualFor(x.visual)))}[index];counter.textContent=String(index+1).padStart(2,'0')+' / '+String(scenes.length).padStart(2,'0');timeline.style.width=((index+1)/scenes.length*100)+'%'}function next(){if(index>=scenes.length-1)return;index++;render();started=Date.now()}setTimeout(()=>{document.getElementById('intro').classList.add('intro-out');document.getElementById('shell').classList.remove('hidden');render();started=Date.now()},3000);setInterval(next,duration);setInterval(()=>{if(!started)return;const elapsed=Date.now()-started;timeline.style.width=Math.min(100,((index+elapsed/duration)/scenes.length)*100)+'%'},100);
</script></body></html>`;

mkdirSync(outputDirectory, { recursive: true });
writeFileSync(htmlPath, documentHtml, "utf8");

const browser = await chromium.launch({ headless: true });
const viewport = { width: 1280, height: 720 };
try {
  const posterContext = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const posterPage = await posterContext.newPage();
  await posterPage.goto(pathToFileURL(htmlPath).href);
  await posterPage.screenshot({ path: posterPath, animations: "disabled" });
  await posterContext.close();

  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    recordVideo: { dir: temporaryDirectory, size: viewport },
  });
  const page = await context.newPage();
  const video = page.video();
  await page.goto(pathToFileURL(htmlPath).href);
  await page.waitForTimeout(3000 + scenes.length * 8000);
  await context.close();
  await video.saveAs(videoPath);
} finally {
  await browser.close();
  if (path.resolve(temporaryDirectory).startsWith(path.resolve(tmpdir()) + path.sep)) {
    rmSync(temporaryDirectory, { recursive: true, force: true });
  }
}

const sourceVideo = readdirSync(outputDirectory).find((file) => file === path.basename(videoPath));
if (!sourceVideo) throw new Error("Playwright did not produce a video recording");
console.log(`Created ${videoPath}`);
