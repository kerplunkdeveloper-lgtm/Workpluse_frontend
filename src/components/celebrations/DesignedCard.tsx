"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { resolveImageForCanvas } from "@/components/ui/AuthenticatedImage";
import { renderCardPng, type CardInput } from "@/lib/celebrationCard";

/** Preview of a drawn design: shows exactly the image that "Download card" produces. */
export default function DesignedCard({ input, natural, banner }: { input: CardInput; natural?: boolean; banner?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const key = JSON.stringify(input);

  useEffect(() => {
    let cancelled = false;
    let created: string | null = null;
    const draw = async () => {
      const card = JSON.parse(key) as CardInput;
      const [logoUrl, photoUrl] = await Promise.all([resolveImageForCanvas(card.logoUrl), resolveImageForCanvas(card.photoUrl)]);
      const { blob } = await renderCardPng({ ...card, logoUrl, photoUrl });
      if (cancelled) return;
      created = URL.createObjectURL(blob);
      setUrl(created);
    };
    void draw().catch(() => undefined);
    return () => {
      cancelled = true;
      if (created) {
        const old = created;
        // Keep the previous picture on screen until its replacement is ready.
        setTimeout(() => URL.revokeObjectURL(old), 2000);
      }
    };
  }, [key]);

  if (!url) return <div className={natural ? "grid h-64 place-items-center" : "absolute inset-0 grid place-items-center"}><Loader2 className="h-6 w-6 animate-spin text-indigo-300" aria-label="Drawing card" /></div>;
  // Notice-board shape: the whole card is shown, and a blurred copy fills any space left beside it.
  if (banner) {
    return (
      <div className="relative aspect-[13/3] w-full overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full scale-110 object-cover blur-2xl" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={`${input.kindLabel} card for ${input.name}`} className="absolute inset-0 h-full w-full object-contain" />
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={`${input.kindLabel} card for ${input.name}`} className={natural ? "block h-auto w-full" : "absolute inset-0 h-full w-full"} />;
}
