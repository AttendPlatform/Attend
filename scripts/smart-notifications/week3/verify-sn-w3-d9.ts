import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type * as ContactHmacModule from "../../../src/lib/security/contact-hmac";

interface CheckResult {
  name: string;
  passed: boolean;
  details?: string;
}

const results: CheckResult[] = [];

function check(name: string, condition: boolean, details?: string) {
  results.push({ name, passed: condition, details });
  const symbol = condition ? "PASS" : "FAIL";
  console.log(`[${symbol}] ${name}${details ? ` (${details})` : ""}`);
}

async function runWeek3Day9Verification() {
  console.log("\n=============================================================");
  console.log("Starting Smart Notifications Week 3 Days 9-10 Verification");
  console.log("Scope: HMAC Contact Matching, Privacy Controls & Friend Badges");
  console.log("=============================================================\n");

  const cwd = process.cwd();

  const files = {
    migration: resolve(
      cwd,
      "supabase/migrations/20261129100000_social_discovery_rpcs.sql"
    ),
    w2Migration: resolve(
      cwd,
      "supabase/migrations/20261117100000_promotions_and_social_discovery.sql"
    ),
    dbTypes: resolve(cwd, "src/lib/supabase/database.types.ts"),
    envExample: resolve(cwd, ".env.example"),
    contactHmac: resolve(cwd, "src/lib/security/contact-hmac.ts"),
    socialTypes: resolve(cwd, "src/types/social.ts"),
    engine: resolve(cwd, "src/lib/notifications/engine.ts"),
    socialService: resolve(cwd, "src/services/social-discovery.service.ts"),
    socialActions: resolve(cwd, "src/app/actions/social.ts"),
    attendanceService: resolve(cwd, "src/services/attendance.service.ts"),
    contactModal: resolve(
      cwd,
      "src/components/social/ContactDiscoveryModal.tsx"
    ),
    friendsBadge: resolve(
      cwd,
      "src/components/social/FriendsAttendingBadge.tsx"
    ),
    socialIndex: resolve(cwd, "src/components/social/index.ts"),
    settingsPage: resolve(cwd, "src/app/settings/notifications/page.tsx"),
    eventCard: resolve(cwd, "src/components/home/EventCard.tsx"),
    homeEventsSection: resolve(
      cwd,
      "src/components/home/HomeEventsSection.tsx"
    ),
    homeDiscover: resolve(cwd, "src/components/HomeDiscover.tsx"),
    discoverHub: resolve(cwd, "src/components/discover/DiscoverHub.tsx"),
    eventDetailPage: resolve(cwd, "src/app/events/[id]/page.tsx"),
    notificationToast: resolve(
      cwd,
      "src/components/notifications/NotificationToast.tsx"
    ),
  };

  console.log("--- 1. Target Files & Contracts ---");
  for (const [label, filePath] of Object.entries(files)) {
    check(`File exists (${label})`, existsSync(filePath));
  }

  console.log("\n--- 2. SQL Migrations, Rate Limiting & Privacy Boundaries ---");
  const migrationSql = readFileSync(files.migration, "utf8");
  const w2Sql = readFileSync(files.w2Migration, "utf8");
  const dbTypesContent = readFileSync(files.dbTypes, "utf8");
  const envExampleContent = readFileSync(files.envExample, "utf8");

  check(
    "public_event_attendees enforces attendance_visibility = 'public'",
    w2Sql.includes("CREATE OR REPLACE VIEW public.public_event_attendees AS") &&
      w2Sql.includes("COALESCE(p.attendance_visibility, 'public') = 'public'")
  );

  check(
    "match_user_contacts RPC enforces opt-in consent, 500 batch cap, and 5/hr rate limit",
    migrationSql.includes("CREATE OR REPLACE FUNCTION public.match_user_contacts") &&
      migrationSql.includes("allow_contact_discovery") &&
      migrationSql.includes("v_input_count > 500") &&
      migrationSql.includes("v_recent_attempts >= 5") &&
      migrationSql.includes("interval '1 hour'") &&
      migrationSql.includes("SECURITY DEFINER")
  );

  check(
    "disconnect_contact_discovery RPC revokes consent and purges hashes and contact matches",
    migrationSql.includes("CREATE OR REPLACE FUNCTION public.disconnect_contact_discovery") &&
      migrationSql.includes("allow_contact_discovery = false") &&
      migrationSql.includes("DELETE FROM public.user_contact_identifiers") &&
      migrationSql.includes("DELETE FROM public.user_connections")
  );

  check(
    "get_social_attendance_for_events allows public/connections and excludes private",
    migrationSql.includes("CREATE OR REPLACE FUNCTION public.get_social_attendance_for_events") &&
      migrationSql.includes("COALESCE(p.attendance_visibility, 'public') IN ('public', 'connections')") &&
      migrationSql.includes("p_event_ids[1:100]") &&
      migrationSql.includes("allow_social_recommendations")
  );

  check(
    "get_friend_attending_notification_recipients excludes private actors and respects social toggles",
    migrationSql.includes("CREATE OR REPLACE FUNCTION public.get_friend_attending_notification_recipients") &&
      migrationSql.includes("v_actor_visibility = 'private'") &&
      migrationSql.includes("allow_social_notifications") &&
      migrationSql.includes("social_notifications_enabled") &&
      migrationSql.includes("LIMIT 100")
  );

  check(
    "database.types.ts defines contact_sync_attempts and all Week 3 RPCs",
    dbTypesContent.includes("contact_sync_attempts:") &&
      dbTypesContent.includes("match_user_contacts:") &&
      dbTypesContent.includes("disconnect_contact_discovery:") &&
      dbTypesContent.includes("get_social_attendance_for_events:") &&
      dbTypesContent.includes("get_friend_attending_notification_recipients:")
  );

  check(
    ".env.example documents CONTACT_MATCH_PEPPER",
    envExampleContent.includes("CONTACT_MATCH_PEPPER=")
  );

  console.log("\n--- 3. HMAC Normalization & Security Unit Tests ---");
  const hmacModule = (await import(
    pathToFileURL(files.contactHmac).href
  )) as typeof ContactHmacModule;

  check(
    "normalizePhoneToE164 normalizes Nigerian local, international 00, and E.164 formats",
    hmacModule.normalizePhoneToE164("0801 234 5678") === "+2348012345678" &&
      hmacModule.normalizePhoneToE164("2348012345678") === "+2348012345678" &&
      hmacModule.normalizePhoneToE164("+234-801-234-5678") === "+2348012345678" &&
      hmacModule.normalizePhoneToE164("0044 7700 900077") === "+447700900077" &&
      hmacModule.normalizePhoneToE164("not-a-phone") === null &&
      hmacModule.normalizePhoneToE164("123") === null
  );

  check(
    "normalizeEmail trims, lowercases, and rejects invalid addresses",
    hmacModule.normalizeEmail("  Amina.Bello@Example.COM ") ===
      "amina.bello@example.com" &&
      hmacModule.normalizeEmail("invalid-email") === null &&
      hmacModule.normalizeEmail("") === null
  );

  const hashA1 = hmacModule.computePhoneHmac(
    "08012345678",
    "+234",
    "test-pepper-1"
  );
  const hashA2 = hmacModule.computePhoneHmac(
    "+234 801 234 5678",
    "+234",
    "test-pepper-1"
  );
  const hashOtherPepper = hmacModule.computePhoneHmac(
    "+2348012345678",
    "+234",
    "test-pepper-2"
  );
  check(
    "computeContactHmac produces deterministic 64-hex SHA-256 HMACs isolated by pepper",
    Boolean(hashA1) &&
      hashA1 === hashA2 &&
      hashA1 !== hashOtherPepper &&
      /^[0-9a-f]{64}$/.test(hashA1!)
  );

  let threwOnMissingPepper = false;
  const previousPepper = process.env.CONTACT_MATCH_PEPPER;
  delete process.env.CONTACT_MATCH_PEPPER;
  try {
    hmacModule.computeContactHmac("email:user@example.com");
  } catch {
    threwOnMissingPepper = true;
  } finally {
    if (previousPepper !== undefined) {
      process.env.CONTACT_MATCH_PEPPER = previousPepper;
    }
  }
  check(
    "computeContactHmac fails closed when CONTACT_MATCH_PEPPER is missing",
    threwOnMissingPepper
  );

  const batchResult = hmacModule.hashContactBatch(
    [
      { phone: "08012345678" },
      { phone: "+2348012345678" },
      { email: "Friend@Example.com" },
      { phone: "bad" },
    ],
    { pepperOverride: "test-pepper-1" }
  );
  check(
    "hashContactBatch deduplicates equivalent normalized identifiers and counts skipped entries",
    batchResult.hashes.length === 2 && batchResult.skippedCount === 1
  );

  let threwOverBatchCap = false;
  try {
    const oversized = Array.from({ length: 501 }, (_, idx) => ({
      email: `user${idx}@example.com`,
    }));
    hmacModule.hashContactBatch(oversized, { pepperOverride: "test-pepper-1" });
  } catch {
    threwOverBatchCap = true;
  }
  check("hashContactBatch enforces 500-contact batch cap", threwOverBatchCap);

  console.log("\n--- 4. Service, Engine, Quota Guards & UI Integration ---");
  const serviceContent = readFileSync(files.socialService, "utf8");
  const actionsContent = readFileSync(files.socialActions, "utf8");
  const engineContent = readFileSync(files.engine, "utf8");
  const attendanceContent = readFileSync(files.attendanceService, "utf8");
  const settingsContent = readFileSync(files.settingsPage, "utf8");
  const modalContent = readFileSync(files.contactModal, "utf8");
  const badgeContent = readFileSync(files.friendsBadge, "utf8");
  const eventCardContent = readFileSync(files.eventCard, "utf8");
  const homeDiscoverContent = readFileSync(files.homeDiscover, "utf8");
  const discoverHubContent = readFileSync(files.discoverHub, "utf8");
  const eventDetailContent = readFileSync(files.eventDetailPage, "utf8");
  const toastContent = readFileSync(files.notificationToast, "utf8");

  check(
    "social-discovery.service exports required functions with explicit column projection (no select(*))",
    serviceContent.includes("optInAndRegisterOwnContactIdentifiers") &&
      serviceContent.includes("syncUserContacts") &&
      serviceContent.includes("disconnectContactDiscovery") &&
      serviceContent.includes("getSocialAttendanceForEvents") &&
      serviceContent.includes("dispatchFriendAttendingNotifications") &&
      !serviceContent.includes('.select("*")')
  );

  check(
    "social-discovery.service short-circuits for anonymous viewers and deduplicates friend-attending dispatches",
    serviceContent.includes("if (!viewerId || eventIds.length === 0)") &&
      serviceContent.includes("MAX_SOCIAL_EVENT_BATCH = 100") &&
      serviceContent.includes("friend-attending-${params.eventId}-${params.actorUserId}")
  );

  check(
    "engine.ts exempts social category/format from recipient attendee-role check",
    engineContent.includes('category === "social"') &&
      engineContent.includes('params.presentationFormat === "social"')
  );

  check(
    "attendance.service rsvpEvent dispatches friend-attending notifications only on new active attendance",
    attendanceContent.includes("dispatchFriendAttendingNotifications") &&
      attendanceContent.includes("wasAlreadyActive")
  );

  check(
    "social server actions export all required handlers",
    [
      "getSocialPrivacySettingsAction",
      "updateSocialPrivacySettingsAction",
      "optInAndRegisterOwnContactIdentifiersAction",
      "syncUserContactsAction",
      "disconnectContactDiscoveryAction",
      "getSocialAttendanceForEventsAction",
    ].every((fn) => actionsContent.includes(`export async function ${fn}`))
  );

  check(
    "Notification settings page includes Privacy & Social Discovery controls and disconnect button",
    settingsContent.includes("Privacy &amp; Social Discovery") &&
      settingsContent.includes("attendance_visibility") &&
      settingsContent.includes("allow_social_notifications") &&
      settingsContent.includes("allow_social_recommendations") &&
      settingsContent.includes("ContactDiscoveryModal") &&
      settingsContent.includes("Disconnect Contact Discovery")
  );

  check(
    "ContactDiscoveryModal provides explicit consent, Contact Picker API, CSV/VCF fallback, and Escape handling",
    modalContent.includes('role="dialog"') &&
      modalContent.includes("HMAC-SHA256") &&
      modalContent.includes("nav.contacts?.select") &&
      modalContent.includes(".csv,.txt,.vcf") &&
      modalContent.includes('event.key === "Escape"')
  );

  check(
    "FriendsAttendingBadge renders preloaded summaries without N+1 Supabase queries",
    !badgeContent.includes("createClient") &&
      !badgeContent.includes("supabase") &&
      badgeContent.includes("is attending") &&
      badgeContent.includes("connections attending")
  );

  check(
    "HomeDiscover, DiscoverHub, EventCard, and /events/[id] integrate batched social attendance",
    eventCardContent.includes("FriendsAttendingBadge") &&
      homeDiscoverContent.includes("getSocialAttendanceForEventsAction") &&
      discoverHubContent.includes("getSocialAttendanceForEventsAction") &&
      eventDetailContent.includes("getSocialAttendanceForEvents") &&
      eventDetailContent.includes("FriendsAttendingBadge")
  );

  check(
    "NotificationToast supports Escape key dismissal and accessible ARIA attributes",
    toastContent.includes('event.key === "Escape"') &&
      toastContent.includes("getVisualPopupAccessibilityProps")
  );

  console.log("\n--- 5. Zero Em Dashes Guardrail ---");
  const week3Files = [
    ...Object.values(files),
    resolve(cwd, "scripts/smart-notifications/week3/verify-sn-w3-d9.ts"),
  ];
  const filesWithEmDash = week3Files.filter((filePath) =>
    readFileSync(filePath, "utf8").includes("\u2014")
  );
  check(
    "Zero em dashes (U+2014) across all Week 3 deliverables",
    filesWithEmDash.length === 0,
    filesWithEmDash.length > 0 ? filesWithEmDash.join(", ") : undefined
  );

  const failed = results.filter((r) => !r.passed);
  console.log("\n=============================================================");
  console.log(
    `Verification Summary: ${results.length - failed.length}/${results.length} passed`
  );
  console.log("=============================================================\n");

  if (failed.length > 0) {
    process.exit(1);
  }
}

runWeek3Day9Verification().catch((error) => {
  console.error("Week 3 Day 9 verification crashed:", error);
  process.exit(1);
});
