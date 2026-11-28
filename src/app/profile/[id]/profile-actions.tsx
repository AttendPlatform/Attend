"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, BellOff, ChevronDown, Copy, Flag, MoreHorizontal, QrCode, ShieldBan, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { toast } from "@/hooks/use-toast";

type Props = { profileId: string; profileName: string; isOwner: boolean; attendanceVisibility: string; attendanceEvents: Array<{ id: string; title: string; visibility: string }> };

export function ProfileActions({ profileId, profileName, isOwner, attendanceVisibility, attendanceEvents }: Props) {
  const router = useRouter();
  const supabase = createClient();
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialog, setDialog] = useState<"report" | "qr" | "block" | null>(null);
  const [reason, setReason] = useState("Inappropriate content");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [loadingSubscriptions, setLoadingSubscriptions] = useState(true);
  const [visibility, setVisibility] = useState(attendanceVisibility === "private" ? "private" : "public");
  const [savingVisibility, setSavingVisibility] = useState(false);
  const [eventVisibility, setEventVisibility] = useState<Record<string, string>>(() => Object.fromEntries(attendanceEvents.map((event) => [event.id, event.visibility])));

  useEffect(() => {
    let active = true;
    const loadSubscription = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { if (active) setLoadingSubscriptions(false); return; }
      const db = supabase as unknown as { from: (table: string) => any };
      const { data } = await db.from("profile_notification_subscriptions").select("id").eq("subscriber_id", user.id).eq("profile_id", profileId).maybeSingle();
      if (active) { setSubscribed(Boolean(data)); setLoadingSubscriptions(false); }
    };
    loadSubscription();
    return () => { active = false; };
  }, [profileId, supabase]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Profile link copied");
      setMenuOpen(false);
    } catch {
      toast.error("Could not copy the profile link");
    }
  };

  const saveEventVisibility = async (eventId: string, next: string) => {
    setEventVisibility((current) => ({ ...current, [eventId]: next }));
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const db = supabase as unknown as { from: (table: string) => any };
    const { error } = await db.from("event_participants").update({ profile_visibility: next === "default" ? null : next }).eq("user_id", user.id).eq("event_id", eventId);
    if (error) { toast.error("Could not update this event visibility"); return; }
    toast.success("Event visibility saved");
    router.refresh();
  };

  const saveVisibility = async (next: string) => {
    setVisibility(next);
    setSavingVisibility(true);
    const { error } = await supabase.from("profiles").update({ attendance_visibility: next }).eq("id", profileId);
    setSavingVisibility(false);
    if (error) {
      setVisibility(attendanceVisibility === "private" ? "private" : "public");
      toast.error("Could not update profile visibility");
      return;
    }
    toast.success("Privacy setting saved");
    router.refresh();
  };

  const toggleNotify = async () => {
    setBusy(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      toast.error("Sign in to receive profile updates");
      setBusy(false);
      return;
    }
    const db = supabase as unknown as { from: (table: string) => any };
    if (subscribed) {
      const { error } = await db.from("profile_notification_subscriptions").delete().eq("subscriber_id", user.id).eq("profile_id", profileId);
      if (error) toast.error("Could not update notification settings");
      else { setSubscribed(false); toast.success("Profile notifications turned off"); }
    } else {
      const { error } = await db.from("profile_notification_subscriptions").upsert({ subscriber_id: user.id, profile_id: profileId }, { onConflict: "subscriber_id,profile_id" });
      if (error) toast.error("Could not turn on profile notifications");
      else { setSubscribed(true); toast.success("You'll be notified about public updates"); }
    }
    setBusy(false);
  };

  const submitReport = async () => {
    setBusy(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { toast.error("Sign in to report this profile"); setBusy(false); return; }
    const db = supabase as unknown as { from: (table: string) => any };
    const { error } = await db.from("reports").insert({ reporter_id: user.id, profile_id: profileId, reason, description: details.trim() || null });
    setBusy(false);
    if (error) { toast.error("Could not submit your report"); return; }
    toast.success("Report submitted. Thank you for helping keep Attend safe.");
    setDialog(null);
    setDetails("");
  };

  const blockProfile = async () => {
    setBusy(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { toast.error("Sign in to block this profile"); setBusy(false); return; }
    const db = supabase as unknown as { from: (table: string) => any };
    const { error } = await db.from("profile_blocks").upsert({ blocker_id: user.id, blocked_profile_id: profileId }, { onConflict: "blocker_id,blocked_profile_id" });
    setBusy(false);
    if (error) { toast.error("Could not block this profile"); return; }
    await db.from("profile_notification_subscriptions").delete().eq("subscriber_id", user.id).eq("profile_id", profileId);
    toast.success("Profile blocked");
    setDialog(null);
    router.push("/discover");
  };

  if (isOwner) {
    return (
      <div className="rounded-2xl border border-neutral-200 bg-white p-5">
        <div className="flex items-start justify-between gap-3">
          <div><h3 className="font-semibold text-neutral-950">Your privacy</h3><p className="mt-1 text-sm leading-5 text-neutral-500">Choose who can see the events you attend.</p></div>
          <span className="rounded-full bg-violet-50 px-2.5 py-1 text-xs font-medium text-violet-700">You control this</span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" disabled={savingVisibility} onClick={() => saveVisibility("public")} className={`rounded-xl border px-3 py-3 text-left text-sm transition ${visibility === "public" ? "border-violet-300 bg-violet-50 text-violet-800" : "border-neutral-200 text-neutral-600 hover:bg-neutral-50"}`}>
            <span className="block font-semibold">Public</span><span className="mt-1 block text-xs opacity-75">Anyone can see</span>
          </button>
          <button type="button" disabled={savingVisibility} onClick={() => saveVisibility("private")} className={`rounded-xl border px-3 py-3 text-left text-sm transition ${visibility === "private" ? "border-violet-300 bg-violet-50 text-violet-800" : "border-neutral-200 text-neutral-600 hover:bg-neutral-50"}`}>
            <span className="block font-semibold">Only me</span><span className="mt-1 block text-xs opacity-75">Keep attendance private</span>
          </button>
        </div>
        {savingVisibility && <p className="mt-2 text-xs text-neutral-400">Saving…</p>}
        <div className="mt-6 border-t border-neutral-100 pt-5">
          <h4 className="text-sm font-semibold text-neutral-900">Attended events</h4>
          <p className="mt-1 text-xs leading-5 text-neutral-500">Choose a different visibility for individual events, or let the default apply.</p>
          {attendanceEvents.length ? <div className="mt-3 divide-y divide-neutral-100">{attendanceEvents.map((event) => <div key={event.id} className="flex items-center justify-between gap-3 py-3"><span className="min-w-0 truncate text-sm text-neutral-700">{event.title}</span><select aria-label={"Visibility for " + event.title} value={eventVisibility[event.id] ?? "default"} onChange={(e) => saveEventVisibility(event.id, e.target.value)} className="max-w-[130px] rounded-lg border border-neutral-200 bg-white px-2 py-1.5 text-xs"><option value="default">Use default</option><option value="public">Public</option><option value="private">Only me</option></select></div>)}</div> : <p className="mt-3 text-sm text-neutral-500">Your attended events will appear here when available.</p>}
        </div>
        <a href="/settings/notifications" className="mt-4 inline-flex text-sm font-semibold text-violet-700 hover:text-violet-900">Notification settings</a>
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-col gap-2">
        <button type="button" onClick={toggleNotify} disabled={busy || loadingSubscriptions} className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-violet-700 px-5 text-sm font-semibold text-white transition hover:bg-violet-800 disabled:opacity-60">
          {subscribed ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}{loadingSubscriptions ? "Loading…" : subscribed ? "Notifications on" : "Notify me"}
        </button>
        <div className="relative">
          <button type="button" onClick={() => setMenuOpen(!menuOpen)} aria-expanded={menuOpen} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full border border-neutral-200 bg-white px-4 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
            <MoreHorizontal className="h-4 w-4" /> More <ChevronDown className="h-3.5 w-3.5" />
          </button>
          {menuOpen && <div className="absolute right-0 z-20 mt-2 w-56 overflow-hidden rounded-2xl border border-neutral-200 bg-white p-1.5 shadow-xl">
            <button onClick={copyLink} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-neutral-700 hover:bg-neutral-50"><Copy className="h-4 w-4 text-neutral-400" />Copy profile link</button>
            <button onClick={() => { setDialog("qr"); setMenuOpen(false); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-neutral-700 hover:bg-neutral-50"><QrCode className="h-4 w-4 text-neutral-400" />Show QR code</button>
            <a href="/settings/notifications" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-neutral-700 hover:bg-neutral-50"><Bell className="h-4 w-4 text-neutral-400" />Notification settings</a>
            <div className="my-1 border-t border-neutral-100" />
            <button onClick={() => { setDialog("block"); setMenuOpen(false); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-neutral-700 hover:bg-neutral-50"><ShieldBan className="h-4 w-4 text-neutral-400" />Block profile</button>
            <button onClick={() => { setDialog("report"); setMenuOpen(false); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-red-600 hover:bg-red-50"><Flag className="h-4 w-4" />Report profile</button>
          </div>}
        </div>
      </div>
      {dialog && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialog(null); }}>
        <div role="dialog" aria-modal="true" aria-labelledby="profile-action-title" className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
          <div className="flex items-start justify-between"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-600">Attend community</p><h2 id="profile-action-title" className="mt-2 text-xl font-semibold text-neutral-950">{dialog === "report" ? "Report this profile" : dialog === "block" ? "Block this profile?" : "Share profile QR"}</h2></div><button onClick={() => setDialog(null)} aria-label="Close" className="rounded-full p-2 text-neutral-400 hover:bg-neutral-100"><X className="h-5 w-5" /></button></div>
          {dialog === "report" && <div className="mt-5 space-y-3"><label className="block text-sm font-medium text-neutral-700">What's the issue?<select value={reason} onChange={e => setReason(e.target.value)} className="mt-2 h-11 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm"><option>Inappropriate content</option><option>Impersonation</option><option>Harassment or bullying</option><option>Spam</option><option>Other</option></select></label><label className="block text-sm font-medium text-neutral-700">Additional details (optional)<textarea value={details} onChange={e => setDetails(e.target.value)} rows={3} maxLength={1000} className="mt-2 w-full rounded-xl border border-neutral-200 p-3 text-sm" placeholder="Tell us a little more…" /></label><button onClick={submitReport} disabled={busy} className="h-11 w-full rounded-full bg-violet-700 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Submitting…" : "Submit report"}</button></div>}
          {dialog === "block" && <div className="mt-5"><p className="text-sm leading-6 text-neutral-600">You won't see {profileName}'s profile or updates in your Attend experience. They won't be notified that you blocked them.</p><button onClick={blockProfile} disabled={busy} className="mt-5 h-11 w-full rounded-full bg-neutral-950 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Blocking…" : "Block profile"}</button></div>}
          {dialog === "qr" && <div className="mt-5 flex flex-col items-center"><div className="rounded-2xl border border-neutral-200 bg-white p-3"><img alt={`QR code for ${profileName}'s profile`} width="220" height="220" src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(typeof window !== "undefined" ? window.location.href : "")}`} /></div><p className="mt-3 text-sm text-neutral-500">Scan to open this profile on Attend.</p><button onClick={copyLink} className="mt-4 text-sm font-semibold text-violet-700">Copy profile link</button></div>}
        </div>
      </div>}
    </>
  );
}
