import { Cpu, CreditCard, Fingerprint, Globe2, ShieldCheck } from "lucide-react";

const METHODS: Record<string, { label: string; className: string; Icon: typeof CreditCard }> = {
  CARD_SCAN: { label: "Card scan", className: "border-violet-200 bg-violet-50 text-violet-700", Icon: CreditCard },
  BIOMETRIC: { label: "Biometric", className: "border-cyan-200 bg-cyan-50 text-cyan-800", Icon: Fingerprint },
  WEB: { label: "Web punch", className: "border-slate-200 bg-slate-50 text-slate-600", Icon: Globe2 },
  ADMIN: { label: "Admin entry", className: "border-amber-200 bg-amber-50 text-amber-800", Icon: ShieldCheck },
  DEVICE: { label: "Device punch", className: "border-indigo-200 bg-indigo-50 text-indigo-700", Icon: Cpu },
};

export const punchMethodName = (method?: string | null) => method ? METHODS[method]?.label || null : null;

export default function PunchMethodBadge({ method, compact = false }: { method?: string | null; compact?: boolean }) {
  if (!method) return null;
  const item = METHODS[method];
  if (!item) return null;
  const { Icon } = item;

  return (
    <span className={`inline-flex w-fit items-center gap-1 rounded-full border font-semibold leading-none ${compact ? "px-1.5 py-1 text-[9px]" : "px-2 py-1 text-[10px]"} ${item.className}`}>
      <Icon aria-hidden="true" className={compact ? "h-2.5 w-2.5" : "h-3 w-3"} />
      {item.label}
    </span>
  );
}
