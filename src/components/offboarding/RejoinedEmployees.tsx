"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { offboardingApi } from "@/lib/api";

type Rehire = {
  candidateId: string;
  exitId: string | null;
  name: string;
  email: string;
  designation: string;
  status: string;
  previousEmployeeCode: string | null;
  lastWorkingDate: string | null;
  newEmployeeCode: string | null;
  joiningDate: string | null;
};

const day = (value: string | null) =>
  value ? new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }) : "-";

const statusLabel = (row: Rehire) =>
  row.newEmployeeCode ? "Rejoined" : row.status.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

export default function RejoinedEmployees() {
  const [rows, setRows] = useState<Rehire[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    offboardingApi.rehires()
      .then((res) => { setRows(res?.data || []); setState("ready"); })
      .catch(() => setState("error"));
  }, []);

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5">
      <h2 className="text-base font-semibold text-slate-900">Rejoined employees</h2>
      <p className="text-xs text-slate-500">Former employees invited back, with their old and new employee IDs.</p>
      {state !== "ready" || rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">
          {state === "loading" ? "Loading..." : state === "error" ? "Could not load rejoined employees." : "No one has been rehired yet."}
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500">
              <tr>{["Employee", "Old ID", "Last working day", "New ID", "Joining date", "Status", ""].map((h, i) => <th key={i} className="whitespace-nowrap px-3 py-2 font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {rows.map((row) => (
                <tr key={row.candidateId}>
                  <td className="px-3 py-2"><p className="font-semibold text-slate-900">{row.name}</p><p className="text-slate-500">{row.email || row.designation}</p></td>
                  <td className="px-3 py-2">{row.previousEmployeeCode || "-"}</td>
                  <td className="whitespace-nowrap px-3 py-2">{day(row.lastWorkingDate)}</td>
                  <td className="px-3 py-2">{row.newEmployeeCode || "-"}</td>
                  <td className="whitespace-nowrap px-3 py-2">{day(row.joiningDate)}</td>
                  <td className="whitespace-nowrap px-3 py-2">{statusLabel(row)}</td>
                  <td className="px-3 py-2">{row.exitId && <Link href={`/offboarding/${row.exitId}`} className="font-semibold text-indigo-600 hover:underline">Exit case</Link>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
