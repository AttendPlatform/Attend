import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";

export type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];

export async function getProfileById(userId: string): Promise<ProfileRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
  if (error || !data) return null;
  return data;
}

export async function getCurrentUserProfile() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { user: null, profile: null };
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
  return { user, profile: profile ?? null };
}

export async function getPublicProfileActivity(userId: string, includePrivateAttendance = false) {
  const supabase = await createClient();

  const [eventsResult, campaignsResult, attendanceResult] = await Promise.all([
    supabase.from("events")
      .select("id, title, slug, cover_image, start_at, city, state, is_online, status")
      .eq("creator_id", userId).eq("status", "published")
      .order("start_at", { ascending: true, nullsFirst: false }),
    supabase.from("campaigns")
      .select("id, title, slug, description, status, generations, created_at, event_id")
      .eq("creator_id", userId).eq("status", "published")
      .order("created_at", { ascending: false }),
    includePrivateAttendance
      ? supabase.from("event_participants")
          .select("id, event_id, created_at, status, profile_visibility")
          .eq("user_id", userId)
          .in("status", ["attending", "registered", "ticketed", "attended"])
          .order("created_at", { ascending: false })
      : supabase.from("public_event_attendees")
          .select("id, event_id, created_at, status")
          .eq("user_id", userId)
          .order("created_at", { ascending: false }),
  ]);

  if (eventsResult.error) throw eventsResult.error;
  if (campaignsResult.error) throw campaignsResult.error;
  if (attendanceResult.error) throw attendanceResult.error;

  const attendanceRows = attendanceResult.data ?? [];
  const attendedEventIds = Array.from(new Set(
    attendanceRows
      .map((row) => row.event_id)
      .filter((eventId): eventId is string => eventId !== null),
  ));

  let attendedEvents: Array<{
    id: string; title: string; slug: string | null; cover_image: string | null;
    start_at: string | null; city: string | null; state: string | null; is_online: boolean | null;
  }> = [];

  if (attendedEventIds.length) {
    const { data, error } = await supabase.from("events")
      .select("id, title, slug, cover_image, start_at, city, state, is_online")
      .in("id", attendedEventIds).eq("status", "published")
      .order("start_at", { ascending: false, nullsFirst: false });
    if (error) throw error;
    attendedEvents = data ?? [];
  }

  return {
    createdEvents: eventsResult.data ?? [],
    createdCampaigns: campaignsResult.data ?? [],
    attendedEvents,
    attendanceRecords: attendanceRows,
  };
}

export async function isProfileBlockedByCurrentUser(profileId: string): Promise<boolean> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return false;
  const db = supabase as unknown as { from: (table: string) => any };
  const { data, error } = await db.from("profile_blocks")
    .select("id")
    .eq("blocker_id", user.id)
    .eq("blocked_profile_id", profileId)
    .maybeSingle();
  if (error) return false;
  return Boolean(data);
}
