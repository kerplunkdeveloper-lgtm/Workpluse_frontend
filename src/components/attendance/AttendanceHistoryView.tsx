"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import ExcelJS from "exceljs";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Download, ExternalLink, FileSearch, MapPin, Pencil, Plus, Printer, RefreshCw } from "lucide-react";
import { attendanceApi, branchesApi, correctionsApi, departmentsApi } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { formatTime, unwrapList } from "@/lib/utils";
import { toast } from "sonner";
import type { Attendance, Branch, Department } from "@/types";
import Pagination from "@/components/ui/Pagination";
import RegularizationModal from "./RegularizationModal";
import AdminMarkDialog, { type AdminMarkInitial } from "./AdminMarkDialog";
import EmployeeCombobox, { type EmployeeOption } from "./EmployeeCombobox";
import AttendanceDateFilter, { ATTENDANCE_RANGES, type AttendanceRangeValue } from "./AttendanceDateFilter";
import { breakMinutesOf, formatClock, formatHm, localDateKey, lunchMinutesOf, recordDateKey, statusMeta, totalAttendanceMinutes, workedMinutes } from "./attendanceUtils";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";
import CorrectionAuditLog from "./CorrectionAuditLog";
import PunchMethodBadge, { punchMethodName } from "./PunchMethodBadge";

const TEAM_ROLES = ["SUPER_ADMIN", "COMPANY_ADMIN", "DEPARTMENT_MANAGER", "TEAM_LEADER", "MANAGER", "HR"];
const csvCell = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
const plannedOvertimeRequest = (row: Attendance) =>
  row.overtimeRequests?.find((request) => request.status === "APPROVED" && Boolean(request.plannedStartTime)) || null;
const overtimePunchTime = (value?: string | null) => value ? formatTime(value) : "—";
const punchMethodLabel = (row: Attendance, type: "CHECK_IN" | "CHECK_OUT") => {
  const method = row.events?.find((event) => event.type === type)?.method;
  return punchMethodName(method);
};
const sortAttendanceRows = (rows: Attendance[]) => [...rows].sort((a, b) => {
  const dateOrder = recordDateKey(b).localeCompare(recordDateKey(a));
  if (dateOrder) return dateOrder;
  const aIn = a.checkIn ? new Date(a.checkIn).getTime() : Number.POSITIVE_INFINITY;
  const bIn = b.checkIn ? new Date(b.checkIn).getTime() : Number.POSITIVE_INFINITY;
  if (aIn !== bIn) return aIn - bIn;
  return String(a.employee?.employeeCode || "").localeCompare(String(b.employee?.employeeCode || ""), undefined, { numeric: true, sensitivity: "base" });
});

const downloadAttendanceCsv = (rows: Attendance[], selectedStatus: string, from?: string, to?: string) => {
  const headers = ["Employee Code", "Employee", "Department", "Designation", "Date", "Status", "Punch In", "Punch In Method", "Punch Out", "Punch Out Method", "OT Punch In", "OT Punch Out", "Worked", "Break", "Lunch", "Total Hours Taken", "Late", "Overtime", "Work Mode", "Punch In Location", "Punch Out Location"];
  const records = sortAttendanceRows(rows)
    .filter((row) => attendanceMatchesFilter(row, selectedStatus))
    .map((row) => {
      const employee = row.employee;
      const name = `${employee?.firstName || ""} ${employee?.lastName || ""}`.trim() || "—";
      const overtime = overtimeDisplay(row);
      return [
        employee?.employeeCode || "—",
        name,
        employee?.department?.name || "General",
        employee?.designation || "—",
        recordDateKey(row),
        attendanceStatusLabel(row),
        row.checkIn ? new Date(row.checkIn).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "—",
        punchMethodLabel(row, "CHECK_IN") || "—",
        row.checkOut ? new Date(row.checkOut).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "—",
        punchMethodLabel(row, "CHECK_OUT") || "—",
        overtimePunchTime(plannedOvertimeRequest(row)?.otCheckIn),
        overtimePunchTime(plannedOvertimeRequest(row)?.otCheckOut),
        formatHm(workedMinutes(row)),
        formatHm(breakMinutesOf(row)),
        formatHm(lunchMinutesOf(row)),
        row.checkIn ? formatHm(totalAttendanceMinutes(row)) : "",
        Number(row.lateMinutes || 0) > 0 ? formatHm(Number(row.lateMinutes)) : "â€”",
        overtime.text,
        workModeDisplay(row).label,
        row.checkInLocation || "â€”",
        row.checkOutLocation || "â€”",
      ].map(csvCell).join(",");
    });
  const csv = [headers.map(csvCell).join(","), ...records].join("\n");
  const suffix = from && to && from !== to ? `${from}-to-${to}` : from || localDateKey(new Date());
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
  const category = selectedStatus.toLowerCase();
  link.download = `Clocked_Attendance_${category}_${suffix}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
  return records.length;
};

const downloadAttendanceCsvFixed = (rows: Attendance[], selectedStatus: string, from?: string, to?: string) => {
  const headers = ["Date", "Employee Code", "Employee", "Department", "Designation", "Status", "Holiday / Company Leave", "Punch In", "Punch In Method", "Punch Out", "Punch Out Method", "OT Punch In", "OT Punch Out", "Worked", "Break", "Lunch", "Total Hours Taken", "Late", "Overtime", "Work Mode", "Punch In Location", "Punch Out Location", "Shoot Name", "Shoot Hours"];
  const records = sortAttendanceRows(rows)
    .filter((row) => attendanceMatchesFilter(row, selectedStatus))
    .map((row) => {
      const employee = row.employee;
      const name = `${employee?.firstName || ""} ${employee?.lastName || ""}`.trim() || "-";
      const dash = "-";
      const overtime = overtimeDisplay(row);
      return [
        recordDateKey(row),
        employee?.employeeCode || dash,
        name,
        employee?.department?.name || "General",
        employee?.designation || dash,
        attendanceStatusLabel(row),
        row.holidayName || dash,
        row.checkIn ? new Date(row.checkIn).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : dash,
        punchMethodLabel(row, "CHECK_IN") || dash,
        row.checkOut ? new Date(row.checkOut).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : dash,
        punchMethodLabel(row, "CHECK_OUT") || dash,
        overtimePunchTime(plannedOvertimeRequest(row)?.otCheckIn),
        overtimePunchTime(plannedOvertimeRequest(row)?.otCheckOut),
        formatHm(workedMinutes(row)),
        formatHm(breakMinutesOf(row)),
        formatHm(lunchMinutesOf(row)),
        row.checkIn ? formatHm(totalAttendanceMinutes(row)) : "",
        Number(row.lateMinutes || 0) > 0 ? formatHm(Number(row.lateMinutes)) : dash,
        overtime.text,
        workModeDisplay(row).label,
        row.checkInLocation || dash,
        row.checkOutLocation || dash,
        shootNames(row) || dash,
        shootHours(row) || dash,
      ].map(csvCell).join(",");
    });
  const csv = [headers.map(csvCell).join(","), ...records].join("\r\n");
  const suffix = from && to && from !== to ? `${from}-to-${to}` : from || localDateKey(new Date());
  const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `Clocked_Attendance_${selectedStatus.toLowerCase()}_${suffix}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return records.length;
};

const downloadAttendanceExcel = async (rows: Attendance[], selectedStatus: string, from?: string, to?: string) => {
  const filtered = sortAttendanceRows(rows).filter((row) => attendanceMatchesFilter(row, selectedStatus));
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Clocked";
  const sheet = workbook.addWorksheet("Attendance Log", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = [
    { header: "Date", key: "date", width: 14 }, { header: "Employee Code", key: "code", width: 16 },
    { header: "Employee", key: "employee", width: 26 }, { header: "Department", key: "department", width: 20 },
    { header: "Designation", key: "designation", width: 20 }, { header: "Status", key: "status", width: 16 },
    { header: "Punch In", key: "punchIn", width: 12 }, { header: "Punch In Method", key: "punchInMethod", width: 18 },
    { header: "Punch Out", key: "punchOut", width: 12 }, { header: "Punch Out Method", key: "punchOutMethod", width: 18 },
    { header: "OT Punch In", key: "otPunchIn", width: 12 }, { header: "OT Punch Out", key: "otPunchOut", width: 12 },
    { header: "Worked", key: "worked", width: 14 }, { header: "Break", key: "break", width: 12 },
    { header: "Lunch", key: "lunch", width: 12 }, { header: "Total Time Taken", key: "total", width: 17 },
    { header: "Late", key: "late", width: 12 }, { header: "Overtime", key: "overtime", width: 12 },
    { header: "Work Mode", key: "mode", width: 16 }, { header: "Punch In Location", key: "inLocation", width: 28 },
    { header: "Punch Out Location", key: "outLocation", width: 28 },
    { header: "Shoot Name", key: "shootName", width: 28 }, { header: "Shoot Hours", key: "shootHours", width: 14 },
  ];
  filtered.forEach((row) => {
    const employee = row.employee;
    sheet.addRow({
      date: recordDateKey(row), code: employee?.employeeCode || "-",
      employee: `${employee?.firstName || ""} ${employee?.lastName || ""}`.trim() || "-",
      department: employee?.department?.name || "General", designation: employee?.designation || "-",
      status: attendanceStatusLabel(row),
      punchIn: row.checkIn ? new Date(row.checkIn).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "-",
      punchInMethod: punchMethodLabel(row, "CHECK_IN") || "-",
      punchOut: row.checkOut ? new Date(row.checkOut).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "-",
      punchOutMethod: punchMethodLabel(row, "CHECK_OUT") || "-",
      otPunchIn: overtimePunchTime(plannedOvertimeRequest(row)?.otCheckIn),
      otPunchOut: overtimePunchTime(plannedOvertimeRequest(row)?.otCheckOut),
      worked: formatHm(workedMinutes(row)), break: formatHm(breakMinutesOf(row)), lunch: formatHm(lunchMinutesOf(row)),
      total: row.checkIn ? formatHm(totalAttendanceMinutes(row)) : "", late: Number(row.lateMinutes || 0) > 0 ? formatHm(Number(row.lateMinutes)) : "-",
      overtime: overtimeDisplay(row).text, mode: workModeDisplay(row).label,
      inLocation: row.checkInLocation || "-", outLocation: row.checkOutLocation || "-",
      shootName: shootNames(row) || "-", shootHours: shootHours(row) || "-",
    });
  });
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4338CA" } };
  header.alignment = { vertical: "middle", wrapText: true };
  header.height = 24;
  sheet.autoFilter = { from: "A1", to: `W${Math.max(1, filtered.length + 1)}` };
  sheet.eachRow((row, rowNumber) => { if (rowNumber > 1) row.alignment = { vertical: "top", wrapText: true }; });
  const suffix = from && to && from !== to ? `${from}-to-${to}` : from || localDateKey(new Date());
  const buffer = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const link = document.createElement("a"); link.href = url; link.download = `Clocked_Attendance_${selectedStatus.toLowerCase()}_${suffix}.xlsx`;
  document.body.appendChild(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filtered.length;
};

const printAttendanceHistoryPdf = (rows: Attendance[], selectedStatus: string, from?: string, to?: string) => {
  const esc = (value: unknown) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\"/g, "&quot;");
  const filtered = sortAttendanceRows(rows).filter((row) => attendanceMatchesFilter(row, selectedStatus));
  const rangeLabel = from && to && from !== to ? `${from} to ${to}` : from || "All dates";
  const body = filtered.map((row, index) => {
    const employee = row.employee;
    const name = `${employee?.firstName || ""} ${employee?.lastName || ""}`.trim() || "-";
    const time = (value?: string) => value ? new Date(value).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "-";
    const otSession = plannedOvertimeRequest(row);
    return `<tr><td>${index + 1}</td><td><strong>${esc(name)}</strong><br><span class="muted">${esc(employee?.employeeCode || "-")}</span></td><td>${esc(recordDateKey(row))}</td><td>${esc(attendanceStatusLabel(row))}</td><td>${esc(time(row.checkIn))}</td><td>${esc(time(row.checkOut))}</td><td>${esc(overtimePunchTime(otSession?.otCheckIn))}</td><td>${esc(overtimePunchTime(otSession?.otCheckOut))}</td><td>${esc(overtimeDisplay(row).text)}</td><td>${esc(formatHm(workedMinutes(row)))}</td><td>${esc(formatHm(breakMinutesOf(row)))}</td><td>${esc(formatHm(lunchMinutesOf(row)))}</td><td>${esc(row.checkIn ? formatHm(totalAttendanceMinutes(row)) : "")}</td><td>${esc(workModeDisplay(row).label)}</td><td>${esc(shootEntries(row).map((shoot) => `${shoot.shootName} (${shoot.hours})`).join("; ") || "-")}</td></tr>`;
  }).join("");
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc || !frame.contentWindow) { frame.remove(); throw new Error("Could not prepare the PDF report."); }
  doc.open();
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>Attendance ${esc(rangeLabel)}</title><style>@page{size:A4 landscape;margin:10mm}*{box-sizing:border-box}body{font-family:Segoe UI,Arial,sans-serif;color:#0f172a;font-size:10px}header{display:flex;justify-content:space-between;border-bottom:2px solid #4f46e5;padding-bottom:10px;margin-bottom:14px}h1{font-size:20px;margin:0 0 3px}.muted{color:#64748b}table{width:100%;border-collapse:collapse}th{background:#eef2ff;color:#3730a3;text-align:left;font-size:9px;text-transform:uppercase;letter-spacing:.06em}th,td{padding:6px;border-bottom:1px solid #e2e8f0;white-space:nowrap}tr{page-break-inside:avoid}</style></head><body><header><div><h1>Attendance history</h1><div class="muted">${esc(rangeLabel)} · ${esc(statusMeta(selectedStatus).label || "All statuses")}</div></div><div class="muted">${filtered.length} record${filtered.length === 1 ? "" : "s"}<br>Generated ${esc(new Date().toLocaleString("en-IN"))}</div></header><table><thead><tr><th>#</th><th>Employee</th><th>Date</th><th>Status</th><th>Punch in</th><th>Punch out</th><th>OT punch in</th><th>OT punch out</th><th>Overtime</th><th>Worked</th><th>Break</th><th>Lunch</th><th>Total time</th><th>Work mode</th><th>Shoot (hours)</th></tr></thead><tbody>${body || '<tr><td colspan="15" style="text-align:center;padding:24px;color:#64748b">No records match the selected filters.</td></tr>'}</tbody></table></body></html>`);
  doc.close();
  const win = frame.contentWindow;
  win.addEventListener("afterprint", () => window.setTimeout(() => frame.remove(), 1000));
  window.setTimeout(() => { win.focus(); win.print(); }, 250);
  return filtered.length;
};

const workModeDisplay = (row: Attendance) => {
  const rawNote = String(row.wfhNote || "").trim();
  const match = rawNote.match(/^(WORK_FROM_HOME|CLIENT_VISIT|TRAVEL|SHOOT)\s*:\s*(.*)$/i);
  const legacyMode = /^(WORK_FROM_HOME|CLIENT_VISIT|TRAVEL|SHOOT)$/i.exec(rawNote)?.[1];
  const mode = String(match?.[1] || legacyMode || (row.status === "WORK_FROM_HOME" || row.isWorkFromHome ? "WORK_FROM_HOME" : "OFFICE")).toUpperCase();
  const note = match ? match[2].trim() : legacyMode ? "" : rawNote;
  const label = mode === "SHOOT" ? "Shoot" : mode === "TRAVEL" ? "Travel" : mode === "CLIENT_VISIT" ? "Client visit" : mode === "WORK_FROM_HOME" ? "WFH" : "Office";
  return {
    mode,
    label,
    note,
  };
};

const attendanceMatchesFilter = (row: Attendance, selectedStatus: string) => {
  if (selectedStatus === "ALL") return true;
  if (selectedStatus === "CLIENT_VISIT" || selectedStatus === "TRAVEL") {
    return workModeDisplay(row).mode === selectedStatus;
  }
  return displayStatus(row) === selectedStatus;
};

/** Completed shoots only: a settlement was submitted, or the day was punched
 * out in Shoot mode. Settlement hours win over punch time. */
const shootEntries = (row: Attendance) => {
  const punchedOut = Boolean(row.checkIn && row.checkOut) && workModeDisplay(row).label === "Shoot";
  return (row.shoots || [])
    .filter((shoot) => shoot.minutes != null || punchedOut)
    .map((shoot) => {
      if (shoot.minutes != null) {
        return { ...shoot, hours: formatHm(shoot.minutes), source: shoot.settlementStatus === "APPROVED" ? "Settlement approved" : "Settlement pending" };
      }
      // One day's punch time cannot be split between several shoots.
      return row.shoots?.length === 1
        ? { ...shoot, hours: formatHm(workedMinutes(row)), source: "Settlement not submitted" }
        : { ...shoot, hours: "—", source: "Settlement not submitted" };
    });
};

const shootNames = (row: Attendance) => shootEntries(row).map((shoot) => shoot.shootName).join("; ");
const shootHours = (row: Attendance) => shootEntries(row).map((shoot) => shoot.hours).join("; ");

function ShootCell({ row }: { row: Attendance }) {
  const entries = shootEntries(row);
  if (!entries.length) return <span className="text-xs text-slate-400">—</span>;
  return (
    <div className="space-y-1.5">
      {entries.map((shoot) => (
        <div key={shoot.id}>
          <p className="max-w-[14rem] truncate text-xs font-semibold text-slate-900" title={`${shoot.shootName} @ ${shoot.location}`}>{shoot.shootName}</p>
          <p className="text-[11px] text-slate-500"><span className="font-semibold tabular-nums text-indigo-700">{shoot.hours}</span> · {shoot.source}</p>
        </div>
      ))}
    </div>
  );
}

const isMissedPunchOut =(row: Attendance) => Boolean(row.checkIn && !row.checkOut);

const displayStatus = (row: Attendance) =>
  isMissedPunchOut(row) ? "PUNCH_OUT" : row.status;

const attendanceStatusLabel = (row: Attendance) => {
  if (displayStatus(row) !== "ON_LEAVE" || !row.leaveType) return statusMeta(displayStatus(row)).label;
  const code = row.leaveType.isPaid === false && row.leaveType.code.toUpperCase() === "LWP"
    ? "LOP"
    : row.leaveType.code;
  return `${code} · ${row.leaveType.isPaid === false ? "Unpaid" : "Paid leave"}`;
};

const pauseSummary = (row: Attendance, kind: "BREAK" | "LUNCH", minutes: number, now = Date.now()) => {
  const starts = row.events?.filter((event) => event.type === `${kind}_START`) || [];
  const start = starts[starts.length - 1];
  if (!start) return minutes > 0 ? `${formatHm(minutes)} · Corrected total` : "—";
  const ends = row.events?.filter((event) => event.type === `${kind}_END` && new Date(event.timestamp) >= new Date(start.timestamp)) || [];
  if (ends.length) return `${formatTime(start.timestamp)} · ${formatHm(minutes)}`;
  return `${formatTime(start.timestamp)} · Active ${formatClock(Math.max(0, now - new Date(start.timestamp).getTime()))}`;
};

/** Only HR-approved overtime is displayed in the attendance table. */
const overtimeDisplay = (row: Attendance) => {
  const request = row.overtimeRequests?.find((item) => item.status === "APPROVED") || row.overtimeRequests?.[0];
  if (request?.status === "APPROVED") {
    let approved = Number(request.approvedMinutes ?? row.overtimeMinutes ?? 0);
    if (request.plannedStartTime) {
      // A planned approval is only a cap. Credit actual minutes after both OT
      // punches are recorded; an open session or a missing punch-out earns 0.
      if (!request.otCheckIn || !request.otCheckOut) return { text: formatHm(0), pending: false };
      const actualMinutes = Math.max(0, Math.floor((new Date(request.otCheckOut).getTime() - new Date(request.otCheckIn).getTime()) / 60000));
      const approvedLimit = Number(request.approvedMinutes ?? request.requestedMinutes ?? actualMinutes);
      approved = Math.min(actualMinutes, approvedLimit);
    }
    return approved > 0 ? { text: formatHm(approved), pending: false } : { text: "—", pending: false };
  }
  return { text: "—", pending: true };
};

/** Metres between two GPS points. */
const metersBetween = (aLat: number, aLng: number, bLat: number, bLng: number) => {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(bLat - aLat) / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(rad(bLng - aLng) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
};

const mapsHref = (lat: unknown, lng: unknown, label?: string | null) => {
  const la = Number(lat);
  const ln = Number(lng);
  if (lat != null && lng != null && Number.isFinite(la) && Number.isFinite(ln)) return `https://www.google.com/maps?q=${la},${ln}`;
  return label ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(label)}` : null;
};

const formatMeters = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);

function PunchPlace({ kind, happened, label, lat, lng, branch }: { kind: "In" | "Out"; happened: boolean; label?: string | null; lat?: unknown; lng?: unknown; branch?: Attendance["branch"] }) {
  const href = mapsHref(lat, lng, label);
  const la = Number(lat);
  const ln = Number(lng);
  const bLat = Number((branch as any)?.latitude);
  const bLng = Number((branch as any)?.longitude);
  const hasBoth = lat != null && lng != null && Number.isFinite(la) && Number.isFinite(ln) && Number.isFinite(bLat) && Number.isFinite(bLng);
  const distance = hasBoth ? metersBetween(la, ln, bLat, bLng) : null;
  const radius = Number(branch?.radiusMeters || 0);
  const outside = distance != null && radius > 0 && distance > radius;
  const text = label || (lat != null && lng != null && Number.isFinite(la) ? `${la.toFixed(4)}, ${ln.toFixed(4)}` : null);

  return (
    <div className="flex items-start gap-2">
      <span className={`mt-0.5 inline-flex h-4 w-8 shrink-0 items-center justify-center rounded text-[10px] font-bold uppercase ${kind === "In" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{kind}</span>
      {!happened ? (
        <span className="text-xs text-slate-400">—</span>
      ) : !text ? (
        <span className="text-xs text-slate-400">Not recorded</span>
      ) : (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <MapPin aria-hidden="true" className="h-3 w-3 shrink-0 text-rose-500" />
            <span className="max-w-[13rem] truncate text-xs font-medium text-slate-800" title={text}>{text}</span>
            {href && (
              <a href={href} target="_blank" rel="noreferrer" aria-label={`Open punch-${kind.toLowerCase()} location in Maps`} title="Open in Maps" className="shrink-0 text-indigo-600 hover:text-indigo-800">
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
          {distance != null && (
            <p className={`mt-0.5 text-[11px] ${outside ? "font-semibold text-amber-700" : "text-slate-500"}`}>
              {outside ? `Outside range · ${formatMeters(distance)} from ${branch?.name || "branch"}` : `${formatMeters(distance)} from ${branch?.name || "branch"}`}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function PunchLocations({ row }: { row: Attendance }) {
  return (
    <div className="space-y-1.5">
      <PunchPlace kind="In" happened={Boolean(row.checkIn)} label={row.checkInLocation} lat={row.checkInLatitude} lng={row.checkInLongitude} branch={row.branch} />
      <PunchPlace kind="Out" happened={Boolean(row.checkOut)} label={row.checkOutLocation} lat={row.checkOutLatitude} lng={row.checkOutLongitude} branch={row.branch} />
    </div>
  );
}

const STATUS_FILTERS = [
  { value: "ALL", label: "All" },
  { value: "PUNCH_OUT", label: "Not punched out" },
  { value: "ON_LEAVE", label: "On leave" },
  { value: "HOLIDAY", label: "Holiday" },
  { value: "WEEK_OFF", label: "Week off" },
  { value: "PRESENT", label: "Present" },
  { value: "LATE", label: "Late" },
  { value: "WORK_FROM_HOME", label: "WFH" },
  { value: "CLIENT_VISIT", label: "Client visit" },
  { value: "TRAVEL", label: "Travel" },
  { value: "HALF_DAY", label: "Half day" },
  { value: "SHORT_HOURS", label: "Short hours" },
  { value: "ABSENT", label: "Absent" },
];

const rangeDates = (
  range: AttendanceRangeValue,
  customFrom: string,
  customTo: string,
  singleDate: string
): { from?: string; to?: string } => {
  const today = new Date();
  const key = localDateKey;
  switch (range) {
    case "today":
      return { from: key(today), to: key(today) };
    case "yesterday": {
      const y = new Date(today);
      y.setDate(y.getDate() - 1);
      return { from: key(y), to: key(y) };
    }
    case "single": {
      const d = singleDate || key(today);
      return { from: d, to: d };
    }
    case "7d": {
      const start = new Date(today);
      start.setDate(start.getDate() - 6);
      return { from: key(start), to: key(today) };
    }
    case "month":
      return { from: key(new Date(today.getFullYear(), today.getMonth(), 1)), to: key(today) };
    case "lastMonth":
      return { from: key(new Date(today.getFullYear(), today.getMonth() - 1, 1)), to: key(new Date(today.getFullYear(), today.getMonth(), 0)) };
    case "custom":
      return { from: customFrom || undefined, to: customTo || undefined };
    case "all":
      // No date bounds: the API returns the complete organization history via
      // normal pagination instead of accidentally limiting the Team log to the
      // current month.
      return {};
    default:
      return {};
  }
};

/**
 * Attendance history has existed behind both the legacy `{ records, total }`
 * response and the canonical `{ data, pagination }` envelope. Keep the table
 * and pager in sync with either shape, including older deployed APIs.
 */
const attendancePageMeta = (res: any, rowCount: number, pageSize: number) => {
  const nested = res?.data && !Array.isArray(res.data) ? res.data : undefined;
  const pagination = res?.pagination || nested?.pagination || res?.meta || nested?.meta;
  const totalValue = res?.total ?? nested?.total ?? pagination?.total;
  const parsedTotal = Number(totalValue);
  const total = Number.isFinite(parsedTotal) && parsedTotal >= 0 ? parsedTotal : rowCount;
  const pagesValue = res?.totalPages ?? nested?.totalPages ?? pagination?.totalPages;
  const parsedPages = Number(pagesValue);
  const totalPages = Number.isFinite(parsedPages) && parsedPages > 0
    ? parsedPages
    : Math.max(1, Math.ceil(total / pageSize));
  return { total, totalPages };
};

/** Container: owns filters (mirrored in the URL so views can be shared) and data loading. */
export default function AttendanceHistoryView() {
  const { role } = useAuth();
  const isTeamView = TEAM_ROLES.includes(String(role));
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const status = (params?.get("status") || "ALL").toUpperCase();
  const range = (ATTENDANCE_RANGES.some((r) => r.value === params?.get("range")) ? params?.get("range") : "month") as AttendanceRangeValue;
  const singleDate = params?.get("date") || params?.get("from") || localDateKey(new Date());
  const customFrom = params?.get("from") || "";
  const customTo = params?.get("to") || "";
  const branchId = params?.get("branchId") || "ALL";
  const departmentId = params?.get("departmentId") || "ALL";
  const employee: EmployeeOption | null = params?.get("employee")
    ? { id: params.get("employee")!, name: params.get("employeeName") || "Selected employee", meta: "" }
    : null;

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [rows, setRows] = useState<Attendance[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<{ label: string; count: number }[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [regularize, setRegularize] = useState<Attendance | null>(null);
  const [markOpen, setMarkOpen] = useState(false);
  const [markInitial, setMarkInitial] = useState<AdminMarkInitial | undefined>();
  const [correctionRequests, setCorrectionRequests] = useState<any[]>([]);
  const [correctionsLoading, setCorrectionsLoading] = useState(false);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [exporting, setExporting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);

  useEffect(() => {
    if (!isTeamView) return;
    Promise.allSettled([branchesApi.list(), departmentsApi.list()]).then(([branchResult, departmentResult]) => {
      setBranches(branchResult.status === "fulfilled" ? unwrapList<Branch>(branchResult.value) : []);
      setDepartments(departmentResult.status === "fulfilled" ? unwrapList<Department>(departmentResult.value) : []);
    });
  }, [isTeamView]);

  const setFilters = useCallback(
    (next: Record<string, string | null>) => {
      const sp = new URLSearchParams(params?.toString());
      Object.entries(next).forEach(([k, v]) => (v ? sp.set(k, v) : sp.delete(k)));
      if (sp.get("status") === "ALL") sp.delete("status");
      setPage(1);
      router.replace(`${pathname}${sp.toString() ? `?${sp}` : ""}`, { scroll: false });
    },
    [params, pathname, router],
  );

  const { from, to } = useMemo(() => rangeDates(range, customFrom, customTo, singleDate), [range, customFrom, customTo, singleDate]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    attendanceApi
      .getHistory({
        from,
        to,
        status: status !== "ALL" ? status : undefined,
        employeeId: isTeamView ? employee?.id : undefined,
        branchId: isTeamView && branchId !== "ALL" ? branchId : undefined,
        departmentId: isTeamView && departmentId !== "ALL" ? departmentId : undefined,
        page,
        limit: pageSize,
      })
      .then((res) => {
        if (!active) return;
        const nextRows = unwrapList<Attendance>(res);
        const nextMeta = attendancePageMeta(res, nextRows.length, pageSize);
        setRows(nextRows);
        setTotal(nextMeta.total);
        setSummary(Array.isArray(res?.summary) ? res.summary : []);
        setTotalPages(nextMeta.totalPages);
        if (page > nextMeta.totalPages) setPage(nextMeta.totalPages);
        setFailed(false);
      })
      .catch(() => active && setFailed(true))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [from, to, status, employee?.id, branchId, departmentId, isTeamView, page, pageSize, reloadKey]);

useEffect(() => {
    let active = true;
    setCorrectionsLoading(true);
    (isTeamView ? correctionsApi.getAllCorrections() : correctionsApi.getMyCorrections())
      .then((res) => {
        if (active) setCorrectionRequests(unwrapList<any>(res));
      })
      .catch(() => {
        if (active) setCorrectionRequests([]);
      })
      .finally(() => active && setCorrectionsLoading(false));
    return () => {
      active = false;
    };
  }, [isTeamView, reloadKey]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Keep same-day operations current without resetting pagination or filters.
  // A completed punch-out must disappear from the exception queue promptly;
  // historical views remain user-refreshed to avoid unnecessary traffic.
  const reload = () => setReloadKey((k) => k + 1);

  useEffect(() => {
    if (!isTeamView || (range !== "today" && status !== "PUNCH_OUT")) return;
    const timer = window.setInterval(reload, 30_000);
    return () => window.clearInterval(timer);
  }, [isTeamView, range, status]);

  const fetchAllAttendanceRows = async () => {
    const allRows: Attendance[] = [];
    let currentPage = 1;
    let totalRecords = 0;
    do {
      const res = await attendanceApi.getHistory({
        from,
        to,
        status: status !== "ALL" ? status : undefined,
        employeeId: employee?.id,
        branchId: branchId !== "ALL" ? branchId : undefined,
        departmentId: departmentId !== "ALL" ? departmentId : undefined,
        page: currentPage,
        limit: 500,
      });
      const pageRows = unwrapList<Attendance>(res);
      allRows.push(...pageRows);
      totalRecords = Number(res?.total ?? res?.pagination?.total ?? allRows.length);
      currentPage += 1;
      if (!pageRows.length) break;
    } while (allRows.length < totalRecords);
    return allRows;
  };

  const exportAttendance = async () => {
    setExporting(true);
    try {
      const allRows = await fetchAllAttendanceRows();
      const count = downloadAttendanceCsvFixed(allRows, status, from, to);
      toast.success(`${count} filtered attendance record${count === 1 ? "" : "s"} downloaded.`);
    } catch (error: any) {
      toast.error(error?.message || "Could not download filtered attendance.");
    } finally {
      setExporting(false);
    }
  };

  const exportAttendanceExcel = async () => {
    setExporting(true);
    try {
      const allRows = await fetchAllAttendanceRows();
      const count = await downloadAttendanceExcel(allRows, status, from, to);
      toast.success(`${count} attendance record${count === 1 ? "" : "s"} exported to Excel.`);
    } catch (error: any) {
      toast.error(error?.message || "Could not create the Excel report.");
    } finally {
      setExporting(false);
    }
  };

  const exportAttendancePdf = async () => {
    setExportingPdf(true);
    try {
      const allRows = await fetchAllAttendanceRows();
      const count = printAttendanceHistoryPdf(allRows, status, from, to);
      toast.success(`PDF report ready for ${count} attendance record${count === 1 ? "" : "s"}. Choose “Save as PDF” in the print dialog.`);
    } catch (error: any) {
      toast.error(error?.message || "Could not prepare the PDF report.");
    } finally {
      setExportingPdf(false);
    }
  };

  const openCorrection = (row: Attendance) => {
    if (!isTeamView) return setRegularize(row);
    const e = row.employee;
    setMarkInitial({
      employee: e ? { id: e.id, name: `${e.firstName} ${e.lastName || ""}`.trim(), meta: e.employeeCode || "", shift: e.shift } : null,
      date: recordDateKey(row),
      status: row.status,
      leaveTypeId: row.leaveType?.id,
      inTime: row.checkIn ? toHHmm(row.checkIn) : undefined,
      outTime: row.checkOut ? toHHmm(row.checkOut) : undefined,
      breakMinutes: Number(row.breakMinutes || 0),
      lunchMinutes: Number(row.lunchMinutes || 0),
    });
    setMarkOpen(true);
  };

  return (
    <section id="attendance-history" className="scroll-mt-24 space-y-4" aria-labelledby="attendance-log-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="attendance-log-title" className="text-lg font-semibold tracking-tight text-slate-950">{isTeamView ? "Team attendance log" : "Your attendance log"}</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {loading ? <span className="skeleton-shimmer inline-block h-3.5 w-28 rounded-md align-middle" aria-label="Loading records" /> : `${total.toLocaleString("en-IN")} record${total === 1 ? "" : "s"}${from ? ` · ${prettyRange(from, to)}` : ""}`}
          </p>
        </div>
        {isTeamView && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button type="button" onClick={() => void exportAttendance()} disabled={exporting} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200 transition hover:bg-indigo-50 disabled:opacity-50">
              <Download className="h-3.5 w-3.5" /> {exporting ? "Preparing…" : `Download ${status === "ALL" ? "all" : STATUS_FILTERS.find((filter) => filter.value === status)?.label || "filtered"}`}
            </button>
            <button type="button" onClick={() => void exportAttendanceExcel()} disabled={exporting} title="Download the attendance log as Excel" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50">
              <Download className="h-3.5 w-3.5" /> Excel
            </button>
            <button type="button" onClick={() => void exportAttendancePdf()} disabled={exportingPdf} title="Open a print-ready PDF report" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-50">
              <Printer className="h-3.5 w-3.5" /> {exportingPdf ? "Preparing…" : "Download PDF"}
            </button>
            <button
              type="button"
              onClick={() => {
                setMarkInitial(undefined);
                setMarkOpen(true);
              }}
              className="keep-white inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-sm font-semibold shadow-sm transition hover:bg-indigo-500 active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" /> Mark attendance
            </button>
          </div>
        )}
      </div>

      <div className="relative z-20 flex w-full flex-col gap-3 overflow-visible rounded-2xl bg-white p-3 ring-1 ring-slate-900/[0.06]">
        <div role="tablist" aria-label="Filter by status" className="flex min-w-0 w-full gap-1 overflow-x-auto px-1 pb-1">
          {STATUS_FILTERS.map((s) => {
            const selected = status === s.value;
            return (
              <button
                key={s.value}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setFilters({ status: s.value })}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  selected ? "bg-slate-900 text-white shadow-sm" : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {s.value !== "ALL" && <span className={`h-1.5 w-1.5 rounded-full ${statusMeta(s.value).dot}`} />}
                {s.label}
              </button>
            );
          })}
        </div>

        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 xl:justify-end">
          <AttendanceDateFilter
            range={range}
            singleDate={singleDate}
            customFrom={customFrom}
            customTo={customTo}
            onChangeRange={(nextRange) => {
              if (nextRange === "single") {
                setFilters({ range: "single", date: singleDate || localDateKey(new Date()), from: null, to: null });
              } else if (nextRange === "custom") {
                setFilters({ range: "custom", date: null });
              } else {
                setFilters({ range: nextRange, date: null, from: null, to: null });
              }
            }}
            onChangeSingleDate={(nextDate) => {
              setFilters({ range: "single", date: nextDate, from: nextDate, to: nextDate });
            }}
            onChangeCustomRange={(nextFrom, nextTo) => {
              setFilters({ range: "custom", from: nextFrom, to: nextTo, date: null });
            }}
          />
          {isTeamView && (
            <>
              <select
                value={branchId}
                onChange={(e) => setFilters({ branchId: e.target.value === "ALL" ? null : e.target.value, employee: null, employeeName: null })}
                aria-label="Filter attendance by branch"
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 outline-none focus:border-indigo-400 sm:w-48"
              >
                <option value="ALL">All branches</option>
                {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </select>
              <select
                value={departmentId}
                onChange={(e) => setFilters({ departmentId: e.target.value === "ALL" ? null : e.target.value, employee: null, employeeName: null })}
                aria-label="Filter attendance by department"
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 outline-none focus:border-indigo-400 sm:w-52"
              >
                <option value="ALL">All departments</option>
                {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
              </select>
              <EmployeeCombobox
                value={employee}
                onChange={(o) => setFilters({ employee: o?.id || null, employeeName: o?.name || null })}
                className="w-full sm:w-56"
              />
            </>
          )}
          <button type="button" onClick={reload} className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 ring-1 ring-slate-200 transition hover:bg-slate-50 hover:text-slate-800" aria-label="Refresh">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {summary.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Day summary for the selected dates">
          {summary.map((item) => (
            <li key={item.label} className="rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 ring-1 ring-slate-900/[0.08]">
              {item.label} <span className="ml-1 text-sm font-bold text-slate-950">{item.count}</span>
            </li>
          ))}
        </ul>
      )}

      <AttendanceLogView
        rows={sortAttendanceRows(rows)}
        loading={loading}
        failed={failed}
        isTeamView={isTeamView}
        filtered={status !== "ALL" || Boolean(employee) || branchId !== "ALL" || departmentId !== "ALL" || range !== "month"}
        onRetry={reload}
        onClearFilters={() => setFilters({ status: null, range: "month", date: null, from: null, to: null, employee: null, employeeName: null, branchId: null, departmentId: null })}
        onCorrect={openCorrection}
        correctionRequests={correctionRequests}
        now={clockNow}
      />

      {total > 0 && (
        <Pagination
          page={page}
          totalPages={totalPages}
          total={total}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          noun="records"
        />
      )}

{!isTeamView && (
        <section className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-900/[0.06] shadow-[0_12px_35px_-24px_rgba(15,23,42,0.35)]" aria-labelledby="correction-requests-title">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div>
              <h3 id="correction-requests-title" className="text-sm font-semibold text-slate-950">My correction requests</h3>
              <p className="mt-0.5 text-xs text-slate-500">Submitted reasons and review status for your attendance changes.</p>
            </div>
            <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">{correctionRequests.length} request{correctionRequests.length === 1 ? "" : "s"}</span>
          </div>
          {correctionsLoading ? (
            <div className="space-y-2 p-5" aria-busy="true" aria-label="Loading correction requests">{[0, 1, 2].map((item) => <div key={item} className="skeleton-shimmer h-12 rounded-xl" />)}</div>
          ) : correctionRequests.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-slate-500">No correction requests submitted yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-[760px] w-full table-fixed text-left text-sm">
                <thead className="bg-slate-50/90 text-[10px] uppercase tracking-[0.14em] text-slate-500">
                  <tr>
                    <th className="w-[16%] px-5 py-3 font-semibold">Date</th>
                    <th className="w-[21%] px-4 py-3 font-semibold">Requested change</th>
                    <th className="w-[39%] px-4 py-3 font-semibold">Reason</th>
                    <th className="w-[24%] px-4 py-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {correctionRequests.map((request) => {
                    const reason = String(request.reason || "No reason provided");
                    const requestStatus = String(request.status || "PENDING");
                    const statusClass = requestStatus === "APPROVED" ? "bg-emerald-50 text-emerald-700 ring-emerald-600/15" : requestStatus === "REJECTED" ? "bg-rose-50 text-rose-700 ring-rose-600/15" : "bg-amber-50 text-amber-700 ring-amber-600/15";
                    return (
                      <tr key={request.id} className="align-middle hover:bg-slate-50/70">
                        <td className="whitespace-nowrap px-5 py-4 text-xs font-medium text-slate-700">{prettyRange(recordDateKey({ date: request.attendance?.date || request.date || request.createdAt }), undefined)}</td>
                        <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-600">{request.requestedCheckIn || request.requestedCheckOut ? <><span className="font-medium text-slate-900">In</span> {formatTime(request.requestedCheckIn)} <span className="mx-1 text-slate-300">/</span> <span className="font-medium text-slate-900">Out</span> {formatTime(request.requestedCheckOut)}</> : null}{request.requestedBreakMinutes != null && <span className="block"><span className="font-medium text-orange-800">Break</span> {request.requestedBreakMinutes} min</span>}{request.requestedLunchMinutes != null && <span className="block"><span className="font-medium text-orange-800">Lunch</span> {request.requestedLunchMinutes} min</span>}</td>
                        <td className="px-4 py-4"><ReasonCell text={reason} maxW="max-w-[320px]" /></td>
                        <td className="px-4 py-4"><span className={`inline-flex rounded-lg px-2.5 py-1 text-[11px] font-semibold ring-1 ${statusClass}`}>{requestStatus.replace(/_/g, " ")}</span>{request.reviewNote && <p className="mt-1 max-w-[180px] truncate text-[11px] text-slate-500" title={request.reviewNote}>Review: {request.reviewNote}</p>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      <CorrectionAuditLog reloadKey={reloadKey} />
      <RegularizationModal isOpen={Boolean(regularize)} attendance={regularize} onClose={() => setRegularize(null)} onSuccess={reload} />
      <AdminMarkDialog open={markOpen} initial={markInitial} onClose={() => setMarkOpen(false)} onSaved={reload} />
    </section>
  );
}

/** Same em dash as the other empty cells (formatTime returns a hyphen). */
const timeOrDash = (value?: string) => (value ? formatTime(value) : "—");

const toHHmm = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

const prettyRange = (from: string, to?: string) => {
  const fmt = (k: string) => {
    const [y, m, d] = k.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    return isNaN(dt.getTime()) ? k : dt.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  };
  return !to || from === to ? `${fmt(from)} (Particular day)` : `${fmt(from)} – ${fmt(to)}`;
};

const dayLabel = (row: Attendance) => {
  const d = new Date(`${recordDateKey(row)}T00:00:00`);
  return { date: d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }), weekday: d.toLocaleDateString("en-IN", { weekday: "short" }) };
};

const employeeName = (row: Attendance) => (row.employee ? `${row.employee.firstName} ${row.employee.lastName || ""}`.trim() : "Unknown employee");

function Avatar({ row }: { row: Attendance }) {
  const e = row.employee;
  const initials = `${e?.firstName?.[0] || "?"}${e?.lastName?.[0] || ""}`.toUpperCase();
  return (
    <AuthenticatedImage
      src={e?.avatarUrl}
      alt=""
      className="h-8 w-8 shrink-0 rounded-lg object-cover"
      fallback={(
        <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-[11px] font-bold text-indigo-700">
          {initials}
        </span>
      )}
    />
  );
}

function StatusBadge({ row }: { row: Attendance }) {
  const status = displayStatus(row);
  const meta = statusMeta(status);
  const isPaidLeave = status === "ON_LEAVE" && Boolean(row.leaveType) && row.leaveType?.isPaid !== false;
  const isUnpaidLeave = status === "ON_LEAVE" && row.leaveType?.isPaid === false;
  const badge = isPaidLeave
    ? "bg-emerald-50 text-emerald-700 ring-emerald-600/15"
    : isUnpaidLeave
      ? "bg-rose-50 text-rose-700 ring-rose-600/15"
      : meta.badge;
  const dot = isPaidLeave ? "bg-emerald-500" : isUnpaidLeave ? "bg-rose-500" : meta.dot;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ${badge}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {attendanceStatusLabel(row)}
    </span>
  );
}

/** Truncated reason text with a premium tooltip on hover. */
function ReasonCell({ text, maxW = "max-w-[16rem]" }: { text: string; maxW?: string }) {
  const needsTooltip = text.length > 28;
  return (
    <div className={`group/reason relative ${maxW}`}>
      <p className="truncate text-xs leading-5 text-slate-700 cursor-default">
        {text}
      </p>
      {needsTooltip && (
        <div
          role="tooltip"
          className="pointer-events-none invisible absolute bottom-full left-1/2 z-30 mb-2.5 w-[min(340px,calc(100vw-2rem))] -translate-x-1/2 rounded-xl border border-white/10 bg-slate-950 px-3.5 py-2.5 text-[11px] leading-[1.6] text-slate-200 opacity-0 shadow-2xl backdrop-blur-sm transition-all duration-200 ease-out group-hover/reason:visible group-hover/reason:opacity-100"
        >
          <p className="whitespace-pre-wrap break-words">{text}</p>
          {/* Arrow */}
          <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 h-2.5 w-2.5 rotate-45 border-b border-r border-white/10 bg-slate-950" />
        </div>
      )}
    </div>
  );
}

const isCalendarOnlyRow = (row: Attendance) =>
  row.id.startsWith("virtual-holiday-") || row.id.startsWith("virtual-weekoff-") || row.id.startsWith("virtual-leave-");

const correctionForRow = (row: Attendance, requests: any[]) => requests.find((request) =>
  request.attendanceId === row.id || (
    !isCalendarOnlyRow(row) &&
    request.employeeId === row.employeeId &&
    String(request.date || request.attendance?.date || "").slice(0, 10) === recordDateKey(row)
  ),
);

export interface AttendanceLogViewProps {
  rows: Attendance[];
  loading: boolean;
  failed: boolean;
  isTeamView: boolean;
  filtered: boolean;
  onRetry: () => void;
  onClearFilters: () => void;
  onCorrect: (row: Attendance) => void;
  correctionRequests: any[];
  now: number;
}

/** Presentational: full table on wide screens, stacked cards on phones/tablets. */
export function AttendanceLogView({ rows, loading, failed, isTeamView, filtered, onRetry, onClearFilters, onCorrect, correctionRequests, now }: AttendanceLogViewProps) {
  const shell = "overflow-hidden rounded-2xl bg-white ring-1 ring-slate-900/[0.06] shadow-[0_1px_2px_rgba(15,23,42,0.04)]";

  if (failed) {
    return (
      <div className={`${shell} px-6 py-14 text-center`}>
        <p className="text-sm font-semibold text-slate-900">Couldn&apos;t load attendance records</p>
        <p className="mt-1 text-sm text-slate-500">Check your connection and try again.</p>
        <button type="button" onClick={onRetry} className="mt-4 inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50">
          <RefreshCw className="h-4 w-4" /> Try again
        </button>
      </div>
    );
  }

  if (!loading && rows.length === 0) {
    return (
      <div className={`${shell} px-6 py-16 text-center`}>
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
          <FileSearch className="h-6 w-6" />
        </span>
        <p className="mt-4 text-sm font-semibold text-slate-900">{filtered ? "No records match these filters" : "No attendance records yet"}</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">
          {filtered ? "Try a wider date range or a different status." : isTeamView ? "Records appear here as your team punches in." : "Your records appear here after your first punch."}
        </p>
        {filtered && (
          <button type="button" onClick={onClearFilters} className="mt-4 rounded-lg px-3.5 py-2 text-sm font-semibold text-indigo-600 hover:bg-indigo-50">
            Clear filters
          </button>
        )}
      </div>
    );
  }

  const skeletonRows = Array.from({ length: 6 });
  // Skeletons are for the very first load only. On a filter change or the
  // periodic refresh we keep the previous rows on screen (dimmed) so the page
  // height never collapses — a collapse makes the browser clamp the scroll
  // position and the view jumps back to the top.
  const showSkeleton = loading && rows.length === 0;
  const refreshing = loading && rows.length > 0;
  const th ="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500";

  return (
    <div className={`${shell} transition-opacity ${refreshing ? "opacity-60" : ""}`} aria-busy={loading}>
      {/* Wide screens: table */}
      <div className="hidden max-w-full overflow-x-auto overscroll-x-contain lg:block" aria-label="Scrollable attendance table">
        <table className={`w-max min-w-full table-auto text-sm ${isTeamView ? "min-w-[1900px]" : "min-w-[980px]"}`}>
          <colgroup>
            {isTeamView && <col className="w-[220px]" />}
            <col className="w-[105px]" />
            <col className="w-[125px]" />
            <col className="w-[125px]" />
            <col className="w-[105px]" />
            <col className="w-[95px]" />
            <col className="w-[95px]" />
            <col className="w-[220px]" />
            {isTeamView && <col className="w-[270px]" />}
            {isTeamView && <col className="w-[220px]" />}
            <col className="w-[110px]" />
            <col className="w-[135px]" />
          </colgroup>
          <thead className="border-b border-slate-100 bg-slate-50/70">
            <tr>
              {isTeamView && <th className={`${th} sticky left-0 z-20 bg-slate-50/95 pl-5`}>Employee</th>}
              <th className={`${th} ${isTeamView ? "sticky left-[220px] z-20 bg-slate-50/95" : ""} ${isTeamView ? "" : "pl-5"}`}>Date</th>
              <th className={th}>Punch in</th>
              <th className={th}>Punch out</th>
              <th className={th}>Worked</th>
              <th className={`${th} hidden xl:table-cell`}>Break</th>
              <th className={`${th} hidden xl:table-cell`}>Lunch</th>
              <th className={`${th} hidden xl:table-cell`}>Total hours taken</th>
              <th className={th}>Shoot</th>
              {isTeamView && <th className={`${th} hidden md:table-cell`}>Punch location</th>}
              {isTeamView && <th className={`${th} hidden lg:table-cell`}>Correction reason</th>}
              <th className={th}>Status</th>
              <th className={`${th} pr-5 text-right`}>Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {showSkeleton
              ? skeletonRows.map((_, i) => (
                  <tr key={i}>
                    <td colSpan={isTeamView ? 13 : 10} className="px-5 py-3.5"><span className="skeleton-shimmer block h-5 rounded-md" /></td>
                  </tr>
                ))
              : rows.map((row) => {
                  const day = dayLabel(row);
                  const mins = workedMinutes(row);
                  const totalMins = totalAttendanceMinutes(row);
                  const late = Number(row.lateMinutes || 0);
                  const correction = correctionForRow(row, correctionRequests);
                  const canCorrect = !isCalendarOnlyRow(row) && !(row.status === "HOLIDAY" && !row.checkIn && !row.checkOut);
                  const workMode = workModeDisplay(row);
                  const otSession = plannedOvertimeRequest(row);
                  return (
                    <tr key={row.id} className="group transition hover:bg-slate-50/70">
                      {isTeamView && (
                        <td className="sticky left-0 z-10 bg-white py-3 pl-5 pr-4 group-hover:bg-slate-50/70">
                          <div className="flex min-w-[18rem] max-w-[24rem] items-start gap-3">
                            <Avatar row={row} />
                            <div className="min-w-0">
                              <p className="font-medium text-slate-900">{employeeName(row)}</p>
                              <p className="truncate text-xs text-slate-500">{[row.employee?.employeeCode, row.employee?.designation || row.employee?.department?.name].filter(Boolean).join(" · ") || "—"}</p>
                              <p className="mt-1 whitespace-normal break-words text-[11px] font-semibold leading-4 text-indigo-600">{workMode.label}{workMode.note ? ` · ${workMode.note}` : ""}</p>
                            </div>
                          </div>
                        </td>
                      )}
                      <td className={`${isTeamView ? "sticky left-[220px] z-10 bg-white group-hover:bg-slate-50/70" : ""} whitespace-nowrap py-3 pr-4 ${isTeamView ? "pl-4" : "pl-5"}`}>
                        <p className="font-medium text-slate-900">{day.date}</p>
                        <p className="text-xs text-slate-500">{day.weekday}</p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-700">
                        {timeOrDash(row.checkIn)}
                        {row.checkIn && <div className="mt-1"><PunchMethodBadge method={row.events?.find((event) => event.type === "CHECK_IN")?.method} /></div>}
                        {otSession && <p className="mt-1 text-xs font-medium text-violet-700">OT in · {overtimePunchTime(otSession.otCheckIn)}</p>}
                        {late > 0 && <p className="text-xs font-medium text-amber-700">{formatHm(late)} late</p>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-700">
                        {row.checkIn && !row.checkOut ? <span className="text-xs font-medium text-emerald-700">Working</span> : timeOrDash(row.checkOut)}
                        {row.checkOut && <div className="mt-1"><PunchMethodBadge method={row.events?.find((event) => event.type === "CHECK_OUT")?.method} /></div>}
                        {otSession && <p className="mt-1 text-xs font-medium text-violet-700">OT out · {overtimePunchTime(otSession.otCheckOut)}</p>}
                        {(() => {
                          const overtime = overtimeDisplay(row);
                          return overtime.text !== "—" ? <p className="mt-1 text-xs font-semibold text-indigo-700">Overtime · {overtime.text}</p> : null;
                        })()}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums text-slate-900">{mins ? formatHm(mins) : "—"}</td>
                      <td className="hidden whitespace-nowrap px-4 py-3 tabular-nums text-slate-500 xl:table-cell">{pauseSummary(row, "BREAK", breakMinutesOf(row), now)}</td>
                      <td className="hidden whitespace-nowrap px-4 py-3 tabular-nums text-slate-500 xl:table-cell">{pauseSummary(row, "LUNCH", lunchMinutesOf(row), now)}</td>
                      <td className="hidden whitespace-nowrap px-4 py-3 font-semibold tabular-nums text-indigo-700 xl:table-cell">{row.checkIn ? (totalMins ? formatHm(totalMins) : "—") : ""}</td>
                      <td className="px-4 py-3"><ShootCell row={row} /></td>
                      {isTeamView && (
                        <td className="hidden min-w-[15rem] px-4 py-3 md:table-cell">
                          <PunchLocations row={row} />
                        </td>
                      )}
                      {isTeamView && (
                        <td className="hidden max-w-[18rem] px-4 py-3 lg:table-cell">
                          {(row.correctionReason || correction?.reason) ? (
                            <ReasonCell text={String(row.correctionReason || correction?.reason)} maxW="max-w-[16rem]" />
                          ) : <span className="text-xs text-slate-400">—</span>}
                        </td>
                      )}

                      <td className="whitespace-nowrap px-4 py-3">
                        <StatusBadge row={row} />
                        {row.holidayName && <p className="mt-1 max-w-[12rem] truncate text-[11px] font-medium text-slate-500" title={row.holidayName}>{row.holidayName}</p>}
                      </td>
                      <td className="py-3 pl-4 pr-5 text-right">
                        {canCorrect && (
                          <button
                            type="button"
                            onClick={() => onCorrect(row)}
                            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 opacity-70 ring-1 ring-slate-200 transition hover:bg-white hover:text-indigo-700 hover:ring-indigo-200 group-hover:opacity-100"
                          >
                            <Pencil className="h-3 w-3" />
                            {isTeamView ? (row.checkIn && !row.checkOut ? "Complete punch-out" : "Correct") : "Request fix"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
          </tbody>
        </table>
      </div>

      {/* Phones: cards */}
      <ul className="divide-y divide-slate-100 lg:hidden">
        {showSkeleton
          ? skeletonRows.slice(0, 4).map((_, i) => <li key={i} className="p-4"><span className="skeleton-shimmer block h-16 rounded-lg" /></li>)
          : rows.map((row) => {
              const day = dayLabel(row);
              const mins = workedMinutes(row);
              const totalMins = totalAttendanceMinutes(row);
              const late = Number(row.lateMinutes || 0);
              const correction = correctionForRow(row, correctionRequests);
              const canCorrect = !isCalendarOnlyRow(row) && !(row.status === "HOLIDAY" && !row.checkIn && !row.checkOut);
              const workMode = workModeDisplay(row);
              const otSession = plannedOvertimeRequest(row);
              return (
                <li key={row.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      {isTeamView && <Avatar row={row} />}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">{isTeamView ? employeeName(row) : `${day.weekday}, ${day.date}`}</p>
                        {isTeamView ? <><p className="truncate text-xs text-slate-500">{row.employee?.employeeCode || row.employee?.designation || "Team member"}</p><p className="mt-0.5 text-[11px] font-medium text-slate-400">{day.weekday}, {day.date}</p></> : <p className="truncate text-xs text-slate-500">{row.branch?.name || "—"}</p>}
                        {isTeamView && <p className="mt-1 whitespace-normal break-words text-[11px] font-semibold leading-4 text-indigo-600">{workMode.label}{workMode.note ? ` · ${workMode.note}` : ""}</p>}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <StatusBadge row={row} />
                    </div>
                  </div>
                  <dl className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-xs">
                    <div><dt className="text-slate-500">In</dt><dd className="mt-0.5 font-semibold tabular-nums text-slate-900">{timeOrDash(row.checkIn)}</dd>{row.checkIn && <dd className="mt-1"><PunchMethodBadge method={row.events?.find((event) => event.type === "CHECK_IN")?.method} compact /></dd>}{otSession && <dd className="mt-1 text-[11px] font-medium text-violet-700">OT in · {overtimePunchTime(otSession.otCheckIn)}</dd>}</div>
                    <div><dt className="text-slate-500">Out</dt><dd className="mt-0.5 font-semibold tabular-nums text-slate-900">{row.checkIn && !row.checkOut ? "Working" : timeOrDash(row.checkOut)}</dd>{row.checkOut && <dd className="mt-1"><PunchMethodBadge method={row.events?.find((event) => event.type === "CHECK_OUT")?.method} compact /></dd>}{otSession && <dd className="mt-1 text-[11px] font-medium text-violet-700">OT out · {overtimePunchTime(otSession.otCheckOut)}</dd>}</div>
                    <div><dt className="text-slate-500">Worked</dt><dd className="mt-0.5 font-semibold tabular-nums text-slate-900">{mins ? formatHm(mins) : "—"}</dd></div>
                  </dl>
                  {(() => {
                    const overtime = overtimeDisplay(row);
                    return overtime.text !== "—" ? <p className="mt-2 rounded-xl bg-violet-50 px-3 py-2 text-xs font-semibold text-violet-800">Overtime · {overtime.text}</p> : null;
                  })()}
                  <dl className="mt-2 grid grid-cols-3 gap-2 rounded-xl bg-indigo-50/60 px-3 py-2.5 text-xs">
                    <div><dt className="text-slate-500">Break</dt><dd className="mt-0.5 font-semibold tabular-nums text-slate-900">{pauseSummary(row, "BREAK", breakMinutesOf(row), now)}</dd></div>
                    <div><dt className="text-slate-500">Lunch</dt><dd className="mt-0.5 font-semibold tabular-nums text-slate-900">{pauseSummary(row, "LUNCH", lunchMinutesOf(row), now)}</dd></div>
                    <div><dt className="text-slate-500">Total time</dt><dd className="mt-0.5 font-semibold tabular-nums text-indigo-700">{row.checkIn ? (totalMins ? formatHm(totalMins) : "—") : ""}</dd></div>
                  </dl>
                  {shootEntries(row).length > 0 && (
                    <div className="mt-2 rounded-xl bg-white px-3 py-2.5 ring-1 ring-slate-200">
                      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">Shoot</p>
                      <ShootCell row={row} />
                    </div>
                  )}
                  {isTeamView && (
                    <div className="mt-2 rounded-xl bg-white px-3 py-2.5 ring-1 ring-slate-200">
                      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">Punch location</p>
                      <PunchLocations row={row} />
                    </div>
                  )}
                  {(row.holidayName || row.correctionReason || correction?.reason) && (
                    <div className="mt-2 rounded-xl bg-indigo-50/70 px-3 py-2 ring-1 ring-indigo-100">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-indigo-600">{row.holidayName ? "Holiday" : "Attendance note"}</p>
                      <p className="mt-1 text-xs leading-5 text-slate-700">{row.holidayName || row.correctionReason || correction?.reason}</p>
                    </div>
                  )}
                  <div className="mt-2.5 flex items-center justify-between">
                    <span className="text-xs font-medium text-amber-700">{late > 0 ? `${formatHm(late)} late` : ""}</span>
                    {canCorrect && (
                      <button type="button" onClick={() => onCorrect(row)} className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600">
                        <Pencil className="h-3 w-3" /> {isTeamView ? (row.checkIn && !row.checkOut ? "Complete punch-out" : "Correct") : "Request fix"}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
      </ul>
    </div>
  );
}
