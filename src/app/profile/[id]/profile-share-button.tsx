"use client";

import { useState } from "react";
import { Check, Share2 } from "lucide-react";

export function ProfileShareButton({ name }: { name: string }) {
  const [copied, setCopied] = useState(false);

  async function shareProfile() {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${name} on Attend`, url });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      window.prompt("Copy this profile link", url);
    }
  }

  return (
    <button type="button" onClick={shareProfile} className="inline-flex h-11 items-center gap-2 rounded-xl bg-violet-700 px-[18px] text-sm font-semibold text-white transition hover:bg-violet-800">
      {copied ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
      {copied ? "Link copied" : "Share profile"}
    </button>
  );
}
