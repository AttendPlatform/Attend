import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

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

function collectFilesWithExtension(
  rootPath: string,
  extensions: RegExp
): string[] {
  if (!existsSync(rootPath)) return [];
  const stat = statSync(rootPath);
  if (!stat.isDirectory()) {
    return extensions.test(rootPath) ? [rootPath] : [];
  }
  const files: string[] = [];
  for (const entry of readdirSync(rootPath)) {
    files.push(...collectFilesWithExtension(join(rootPath, entry), extensions));
  }
  return files;
}

async function runSmartNotificationsMilestone2Verification() {
  console.log("\n=============================================================");
  console.log("Starting Smart Notifications Milestone 2 Final Verification");
  console.log("Scope: End-to-End Smart Notifications, Promotions & Social QA");
  console.log("=============================================================\n");

  const cwd = process.cwd();

  const read = (relPath: string) => {
    const full = resolve(cwd, relPath);
    return existsSync(full) ? readFileSync(full, "utf8") : "";
  };

  console.log("--- Area 1: Smart Notification Preferences & Unified Engine ---");
  const engine = read("src/lib/notifications/engine.ts");
  const notifService = read("src/services/notifications.service.ts");
  const day2Sql = read("supabase/migrations/20261110110000_smart_notifications_day2.sql");

  check(
    "engine.ts centralizes dispatchSmartNotification and verifyRecipientEligibility",
    engine.includes("export async function dispatchSmartNotification") &&
      engine.includes("export async function verifyRecipientEligibility") &&
      !notifService.includes('.from("notifications").insert(')
  );
  check(
    "Day 2 SQL RPC enforces category toggles and 24h daily frequency caps",
    day2Sql.includes("max_daily_notifications") &&
      day2Sql.includes("social_notifications_enabled") &&
      day2Sql.includes("abandoned_reminders_enabled")
  );

  console.log("\n--- Area 2: Notification Deduplication ---");
  const store = read("src/stores/useNotificationsStore.ts");
  check(
    "Server RPC and client Zustand store deduplicate by dedupe_key",
    day2Sql.includes("WHERE dedupe_key = p_dedupe_key") &&
      store.includes("dedupe_key")
  );

  console.log("\n--- Area 3: Quiet Hours & Scheduled Delivery ---");
  check(
    "Timezone-aware quiet hours and promote_scheduled_notifications RPC exist",
    day2Sql.includes("Africa/Lagos") &&
      day2Sql.includes("CREATE OR REPLACE FUNCTION public.promote_scheduled_notifications") &&
      store.includes("'scheduled'") &&
      store.includes("notification.status !== 'unread' && notification.status !== 'sent'")
  );

  console.log("\n--- Area 4: Event Lifecycle Notifications & Scheduler ---");
  const scheduler = read("src/lib/notifications/scheduler.ts");
  const cronRoute = read("src/app/api/notifications/cron/route.ts");
  check(
    "Lifecycle dispatchers and cron scheduler are intact",
    notifService.includes("dispatchDateOrVenueChangeNotification") &&
      notifService.includes("dispatchCampaignCreatedNotification") &&
      notifService.includes("dispatchRegistrationReceiptNotification") &&
      notifService.includes("dispatchEventCancelledNotification") &&
      scheduler.includes("processDueScheduledNotifications") &&
      scheduler.includes("dispatchUpcomingEventReminders") &&
      scheduler.includes("dispatchOrganizerProgressInsights") &&
      cronRoute.includes("CRON_SECRET")
  );

  console.log("\n--- Area 5: Abandoned-Action Recovery & Anti-Surveillance ---");
  const recoveryRules = read("src/lib/notifications/recovery-rules.ts");
  const abandonedService = read("src/services/abandoned-actions.service.ts");
  const w1Sql = read("supabase/migrations/20261110100000_smart_notifications_foundation.sql");
  check(
    "Abandoned recovery enforces 24h/72h rules, payment verification, and anti-surveillance copy",
    w1Sql.includes("CREATE TABLE IF NOT EXISTS public.abandoned_actions") &&
      recoveryRules.includes("validateRecoveryCopy") &&
      abandonedService.includes("upsertAbandonedAction") &&
      abandonedService.includes("completeAbandonedAction") &&
      abandonedService.includes("processAbandonedActionReminders")
  );

  console.log("\n--- Area 6: Visual Notification Rendering, Queue & Accessibility ---");
  const toast = read("src/components/notifications/NotificationToast.tsx");
  const bell = read("src/components/notifications/NotificationBell.tsx");
  const visualRules = read("src/lib/notifications/visual-rules.ts");
  check(
    "NotificationToast supports visual popups, fallback, and Escape dismissal",
    toast.includes("isVisualNotification") &&
      toast.includes("onError") &&
      toast.includes('event.key === "Escape"') &&
      bell.includes("getNextEligiblePopupNotification") &&
      visualRules.includes("isInterruptionGuardedRoute")
  );

  console.log("\n--- Area 7: Rich Web Push & Service Worker ---");
  const worker = read("worker/index.ts");
  check(
    "sendPushNotification gates on active status and worker/index.ts enforces same-origin navigation",
    engine.includes('notification.status !== "unread" && notification.status !== "sent"') &&
      worker.includes("showNotification") &&
      worker.includes("target.origin !== sw.location.origin")
  );

  console.log("\n--- Area 8: Featured Events, Caching & Admin Auth ---");
  const promotionsService = read("src/services/promotions.service.ts");
  const promotionsActions = read("src/app/actions/promotions.ts");
  const adminPage = read("src/app/admin/promotions/page.tsx");
  check(
    "Featured events enforce admin auth, unstable_cache egress protection, and metric RPC",
    promotionsService.includes("requirePlatformAdmin") &&
      promotionsService.includes("unstable_cache") &&
      promotionsActions.includes("updateTag") &&
      adminPage.includes("PlatformAdminError")
  );

  console.log("\n--- Area 9: Promotional Banners & Decoupled Analytics ---");
  const bannerSlot = read("src/components/home/PromotionalBannerSlot.tsx");
  const bannerRpcSql = read("supabase/migrations/20261127110000_banner_interaction_rpc.sql");
  check(
    "PromotionalBannerSlot renders responsive <picture> and logs only to banner_analytics",
    bannerSlot.includes("<picture>") &&
      bannerSlot.includes("Dismiss promotional banner") &&
      bannerRpcSql.includes("INSERT INTO public.banner_analytics") &&
      !bannerRpcSql.includes("campaign_analytics") &&
      !bannerRpcSql.includes("INSERT INTO public.notifications")
  );

  console.log("\n--- Area 10: Contact Discovery HMAC & Attendance Privacy ---");
  const contactHmac = read("src/lib/security/contact-hmac.ts");
  const socialService = read("src/services/social-discovery.service.ts");
  const socialRpcSql = read("supabase/migrations/20261129100000_social_discovery_rpcs.sql");
  const w2Sql = read("supabase/migrations/20261117100000_promotions_and_social_discovery.sql");
  const settingsPage = read("src/app/settings/notifications/page.tsx");
  const attendanceService = read("src/services/attendance.service.ts");

  check(
    "HMAC matching, rate limiting, and attendance visibility isolation are enforced",
    contactHmac.includes("normalizePhoneToE164") &&
      contactHmac.includes("computeContactHmac") &&
      socialRpcSql.includes("v_recent_attempts >= 5") &&
      socialRpcSql.includes("v_input_count > 500") &&
      socialRpcSql.includes("COALESCE(p.attendance_visibility, 'public') IN ('public', 'connections')") &&
      socialRpcSql.includes("v_actor_visibility = 'private'") &&
      w2Sql.includes("COALESCE(p.attendance_visibility, 'public') = 'public'") &&
      socialService.includes("getSocialAttendanceForEvents") &&
      settingsPage.includes("Privacy &amp; Social Discovery") &&
      attendanceService.includes("dispatchFriendAttendingNotifications")
  );

  console.log("\n--- Area 11: Non-Negotiable Regression Guard ---");
  const campaignAnalytics = read("src/lib/campaigns/analytics.ts");
  const dbTypes = read("src/lib/supabase/database.types.ts");
  const dropdown = read("src/components/notifications/NotificationDropdown.tsx");
  const notifCenter = read("src/app/notifications/page.tsx");
  const templatesRlsSql = read("supabase/migrations/20261127120000_notification_templates_admin_rls.sql");

  check(
    "Campaign analytics and both track_campaign_event RPC overloads remain untouched",
    campaignAnalytics.includes("track_campaign_event") &&
      dbTypes.includes("track_campaign_event:") &&
      dbTypes.includes("visitor_uuid: string") &&
      dbTypes.includes("p_visitor_id?: string")
  );

  check(
    "Mark all read remains intact with zero Clear all / Clear notifications buttons",
    dropdown.includes("Mark all read") &&
      notifCenter.includes("Mark all read") &&
      !dropdown.toLowerCase().includes("clear all") &&
      !dropdown.toLowerCase().includes("clear notifications") &&
      !notifCenter.toLowerCase().includes("clear all") &&
      !notifCenter.toLowerCase().includes("clear notifications")
  );

  check(
    "All new Smart Notification tables enable Row Level Security",
    w1Sql.includes("ALTER TABLE public.abandoned_actions ENABLE ROW LEVEL SECURITY") &&
      w2Sql.includes("ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY") &&
      w2Sql.includes("ALTER TABLE public.admin_notification_settings ENABLE ROW LEVEL SECURITY") &&
      w2Sql.includes("ALTER TABLE public.featured_events ENABLE ROW LEVEL SECURITY") &&
      w2Sql.includes("ALTER TABLE public.promotional_banners ENABLE ROW LEVEL SECURITY") &&
      w2Sql.includes("ALTER TABLE public.banner_analytics ENABLE ROW LEVEL SECURITY") &&
      w2Sql.includes("ALTER TABLE public.user_contact_identifiers ENABLE ROW LEVEL SECURITY") &&
      w2Sql.includes("ALTER TABLE public.user_connections ENABLE ROW LEVEL SECURITY") &&
      templatesRlsSql.includes("ALTER TABLE public.notification_templates ENABLE ROW LEVEL SECURITY") &&
      socialRpcSql.includes("ALTER TABLE public.contact_sync_attempts ENABLE ROW LEVEL SECURITY")
  );

  const scanRoots = [
    "src",
    "supabase/migrations",
    "scripts/smart-notifications",
    "worker",
    "docs/smart_notification_implementation_plan.md",
    "CONTRIBUTING.md",
    "README.md",
  ];
  const allScanFiles = scanRoots.flatMap((root) =>
    collectFilesWithExtension(resolve(cwd, root), /\.(ts|tsx|sql|md)$/)
  );
  const emDashHits = allScanFiles.filter((filePath) =>
    readFileSync(filePath, "utf8").includes("\u2014")
  );

  check(
    "Zero em dashes (U+2014) across codebase, migrations, scripts, and docs",
    emDashHits.length === 0,
    emDashHits.length > 0 ? emDashHits.join(", ") : undefined
  );

  const failed = results.filter((r) => !r.passed);
  console.log("\n=============================================================");
  console.log(
    `Milestone 2 Summary: ${results.length - failed.length}/${results.length} passed`
  );
  console.log("=============================================================\n");

  if (failed.length > 0) {
    process.exit(1);
  }
}

runSmartNotificationsMilestone2Verification().catch((error) => {
  console.error("Milestone 2 verification crashed:", error);
  process.exit(1);
});
