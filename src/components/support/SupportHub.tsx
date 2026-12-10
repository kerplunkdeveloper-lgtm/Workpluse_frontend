"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { LifeBuoy, PackagePlus } from "lucide-react";
import SupportCenter from "./SupportCenter";
import CompanyRequestsView from "@/components/requests/CompanyRequestsView";

type HubTab = "help" | "requests";

/** Support page: report problems, or request equipment and track it from approval to delivery. */
export default function SupportHub() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  // The address bar is the single source of truth, so links, back/forward and tab clicks always agree.
  const tab: HubTab = params.get("tab") === "requests" ? "requests" : "help";

  const choose = useCallback((next: HubTab) => {
    router.replace(next === "requests" ? `${pathname}?tab=requests` : pathname, { scroll: false });
  }, [router, pathname]);

  const tabs: { id: HubTab; label: string; icon: React.ReactNode }[] = [
    { id: "help", label: "Help & issues", icon: <LifeBuoy className="h-4 w-4" /> },
    { id: "requests", label: "Equipment & purchase requests", icon: <PackagePlus className="h-4 w-4" /> },
  ];

  return (
    <div className="space-y-5">
      <div role="tablist" aria-label="Support sections" className="flex flex-wrap gap-1 rounded-2xl bg-slate-100 p-1">
        {tabs.map((item) => (
          <button
            key={item.id}
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => choose(item.id)}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition ${tab === item.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>
      {tab === "requests" ? <CompanyRequestsView /> : <SupportCenter />}
    </div>
  );
}
