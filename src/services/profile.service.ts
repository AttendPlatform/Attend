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

export async function getPublicProfileActivity(
  userId: string,
  includePrivateAttendance = false,
  defaultVisibility: string = "public"
) {
  const supabase = await createClient();

  const [eventsResult, campaignsResult, attendanceResult] = await Promise.all([
    supabase.from("events")
      .select("id, title, slug, cover_image, start_at, city, state, is_online, participant_count, participation_model, status")
      .eq("creator_id", userId).eq("status", "published")
      .order("start_at", { ascending: true, nullsFirst: false }),
    supabase.from("campaigns")
      .select("id, title, slug, description, status, generations, created_at, event_id, profile_visibility")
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
    start_at: string | null; city: string | null; state: string | null;
    is_online: boolean | null; participant_count: number | null; participation_model: string;
  }> = [];

  if (attendedEventIds.length) {
    const { data, error } = await supabase.from("events")
      .select("id, title, slug, cover_image, start_at, city, state, is_online, participant_count, participation_model")
      .in("id", attendedEventIds).eq("status", "published")
      .order("start_at", { ascending: false, nullsFirst: false });
    if (error) throw error;
    attendedEvents = data ?? [];
  }

  const campaignRows = campaignsResult.data ?? [];
  const campaignEventIds = Array.from(new Set(
    campaignRows.map((campaign) => campaign.event_id).filter((eventId): eventId is string => Boolean(eventId)),
  ));
  const parentEventsResult = campaignEventIds.length
    ? await supabase.from("events").select("id, creator_id, title").in("id", campaignEventIds)
    : { data: [], error: null };
  if (parentEventsResult.error) throw parentEventsResult.error;

  const parentEvents = new Map((parentEventsResult.data ?? []).map((event) => [event.id, event] as const));
  const campaignIds = campaignRows.map((campaign) => campaign.id);
  const templatesResult = campaignIds.length
    ? await supabase.from("campaign_templates").select("campaign_id, asset_url").in("campaign_id", campaignIds).eq("is_active", true)
    : { data: [], error: null };
  if (templatesResult.error) throw templatesResult.error;

  const templateByCampaign = new Map<string, string>();
  for (const template of templatesResult.data ?? []) {
    if (!templateByCampaign.has(template.campaign_id)) templateByCampaign.set(template.campaign_id, template.asset_url);
  }

  const campaignsWithContext = campaignRows.map((campaign) => ({
    ...campaign,
    event_title: campaign.event_id ? parentEvents.get(campaign.event_id)?.title ?? null : null,
    template_url: templateByCampaign.get(campaign.id) ?? null,
  }));

  const createdCampaigns = campaignsWithContext.filter((campaign) => {
    const parent = campaign.event_id ? parentEvents.get(campaign.event_id) : null;
    return campaign.event_id ? parent?.creator_id === userId : true;
  });

  const allJoinedCampaigns = campaignsWithContext.filter((campaign) => {
    const parent = campaign.event_id ? parentEvents.get(campaign.event_id) : null;
    return Boolean(parent && parent.creator_id !== userId);
  });

  let viewerCanSeeConnections = false;
  if (!includePrivateAttendance) {
    const { data: { user: viewer } } = await supabase.auth.getUser();
    if (viewer && viewer.id !== userId) {
      const { data: connection } = await supabase
        .from("user_connections")
        .select("id")
        .eq("user_id", viewer.id)
        .eq("connected_user_id", userId)
        .maybeSingle();
      viewerCanSeeConnections = Boolean(connection);
    }
  }

  const joinedCampaigns = includePrivateAttendance
    ? allJoinedCampaigns
    : allJoinedCampaigns.filter((campaign) => {
        const visibility = campaign.profile_visibility ?? defaultVisibility;
        return visibility === "public" || (visibility === "connections" && viewerCanSeeConnections);
      });

  return {
    createdEvents: eventsResult.data ?? [],
    createdCampaigns,
    joinedCampaigns,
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
