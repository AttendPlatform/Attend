"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  disconnectContactDiscovery,
  getSocialAttendanceForEvents,
  getSocialPrivacySettings,
  getUserConnections,
  optInAndRegisterOwnContactIdentifiers,
  syncUserContacts,
  updateSocialPrivacySettings,
} from "@/services/social-discovery.service";
import type {
  ContactInputItem,
  ContactSyncResult,
  FriendAttendingSummary,
  SocialAttendanceMap,
  SocialPrivacySettings,
  SocialPrivacyUpdateInput,
} from "@/types/social";

function extractErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    if (error.message.includes("CONTACT_MATCH_PEPPER")) {
      return "Contact matching is not configured on this server yet.";
    }
    return error.message;
  }
  return fallback;
}

export async function getSocialPrivacySettingsAction(): Promise<{
  ok: boolean;
  settings: SocialPrivacySettings | null;
  error?: string;
}> {
  try {
    const settings = await getSocialPrivacySettings();
    return { ok: true, settings };
  } catch (error) {
    return {
      ok: false,
      settings: null,
      error: extractErrorMessage(
        error,
        "Unable to load social privacy settings."
      ),
    };
  }
}

export async function updateSocialPrivacySettingsAction(
  input: SocialPrivacyUpdateInput
): Promise<{
  ok: boolean;
  settings?: SocialPrivacySettings;
  error?: string;
}> {
  try {
    const settings = await updateSocialPrivacySettings(input);
    revalidatePath("/settings/notifications");
    revalidatePath("/discover");
    revalidatePath("/");
    return { ok: true, settings };
  } catch (error) {
    return {
      ok: false,
      error: extractErrorMessage(
        error,
        "Unable to update social privacy settings."
      ),
    };
  }
}

export async function optInAndRegisterOwnContactIdentifiersAction(input: {
  phone?: string | null;
  email?: string | null;
  defaultCountryCode?: string;
}): Promise<{
  ok: boolean;
  registeredTypes?: Array<"phone" | "email">;
  settings?: SocialPrivacySettings;
  error?: string;
}> {
  try {
    const result = await optInAndRegisterOwnContactIdentifiers(input);
    revalidatePath("/settings/notifications");
    return {
      ok: true,
      registeredTypes: result.registeredTypes,
      settings: result.settings,
    };
  } catch (error) {
    return {
      ok: false,
      error: extractErrorMessage(
        error,
        "Unable to opt in to contact discovery."
      ),
    };
  }
}

export async function syncUserContactsAction(
  rawContacts: ContactInputItem[],
  defaultCountryCode?: string
): Promise<{
  ok: boolean;
  result?: ContactSyncResult;
  error?: string;
}> {
  try {
    const result = await syncUserContacts(rawContacts, defaultCountryCode);
    revalidatePath("/settings/notifications");
    revalidatePath("/discover");
    revalidatePath("/");
    return { ok: true, result };
  } catch (error) {
    return {
      ok: false,
      error: extractErrorMessage(error, "Unable to sync contacts."),
    };
  }
}

export async function disconnectContactDiscoveryAction(): Promise<{
  ok: boolean;
  error?: string;
}> {
  try {
    await disconnectContactDiscovery();
    revalidatePath("/settings/notifications");
    revalidatePath("/discover");
    revalidatePath("/");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: extractErrorMessage(
        error,
        "Unable to disconnect contact discovery."
      ),
    };
  }
}

export async function getUserConnectionsAction(limit = 50): Promise<{
  ok: boolean;
  connections: FriendAttendingSummary[];
  error?: string;
}> {
  try {
    const connections = await getUserConnections(limit);
    return { ok: true, connections };
  } catch (error) {
    return {
      ok: false,
      connections: [],
      error: extractErrorMessage(error, "Unable to load connections."),
    };
  }
}

export async function getSocialAttendanceForEventsAction(
  eventIds: string[]
): Promise<{
  ok: boolean;
  attendance: SocialAttendanceMap;
}> {
  if (!Array.isArray(eventIds) || eventIds.length === 0) {
    return { ok: true, attendance: {} };
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { ok: true, attendance: {} };
    }

    const attendance = await getSocialAttendanceForEvents(user.id, eventIds);
    return { ok: true, attendance };
  } catch {
    return { ok: false, attendance: {} };
  }
}
