"use client";

import { useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";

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
    <button type="button" onClick={shareProfile} className="inline-flex h-10 items-center gap-2 rounded-full bg-violet-700 px-4 text-sm font-semibold text-white transition hover:bg-violet-800">
      {copied ? <Check className="h-4 w-4" /> : navigatorShareIcon}
      {copied ? "Link copied" : "Share profile"}
    </button>
  );
}

function navigatorShareIcon() {
  return <Share2 className="h-4 w-4" />;
}
