-- Profile controls: report, block, profile update subscriptions, and two-state attendance privacy.
BEGIN;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS chk_profiles_attendance_visibility;

ALTER TABLE public.profiles
  ADD CONSTRAINT chk_profiles_attendance_visibility
  CHECK (attendance_visibility IN ('public', 'private'));

UPDATE public.profiles
SET attendance_visibility = 'private'
WHERE attendance_visibility = 'connections';

ALTER TABLE public.reports
  ADD COLUMN IF NOT EXISTS profile_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_reports_profile_id
  ON public.reports(profile_id)
  WHERE profile_id IS NOT NULL;

DROP POLICY IF EXISTS "Users can submit profile reports" ON public.reports;
CREATE POLICY "Users can submit profile reports"
  ON public.reports
  FOR INSERT
  TO authenticated
  WITH CHECK (
    reporter_id = (SELECT auth.uid())
    AND profile_id IS NOT NULL
    AND profile_id <> (SELECT auth.uid())
    AND event_id IS NULL
    AND campaign_id IS NULL
  );

CREATE TABLE IF NOT EXISTS public.profile_blocks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  blocker_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT profile_blocks_unique UNIQUE (blocker_id, blocked_profile_id),
  CONSTRAINT profile_blocks_not_self CHECK (blocker_id <> blocked_profile_id)
);

ALTER TABLE public.profile_blocks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view their own profile blocks" ON public.profile_blocks;
CREATE POLICY "Users can view their own profile blocks"
  ON public.profile_blocks FOR SELECT TO authenticated
  USING (blocker_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Users can block profiles" ON public.profile_blocks;
CREATE POLICY "Users can block profiles"
  ON public.profile_blocks FOR INSERT TO authenticated
  WITH CHECK (blocker_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Users can unblock profiles" ON public.profile_blocks;
CREATE POLICY "Users can unblock profiles"
  ON public.profile_blocks FOR DELETE TO authenticated
  USING (blocker_id = (SELECT auth.uid()));

CREATE TABLE IF NOT EXISTS public.profile_notification_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subscriber_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT profile_notification_subscriptions_unique UNIQUE (subscriber_id, profile_id),
  CONSTRAINT profile_notification_subscriptions_not_self CHECK (subscriber_id <> profile_id)
);

ALTER TABLE public.profile_notification_subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view their own profile subscriptions" ON public.profile_notification_subscriptions;
CREATE POLICY "Users can view their own profile subscriptions"
  ON public.profile_notification_subscriptions FOR SELECT TO authenticated
  USING (subscriber_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Users can subscribe to profiles" ON public.profile_notification_subscriptions;
CREATE POLICY "Users can subscribe to profiles"
  ON public.profile_notification_subscriptions FOR INSERT TO authenticated
  WITH CHECK (subscriber_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Users can unsubscribe from profiles" ON public.profile_notification_subscriptions;
CREATE POLICY "Users can unsubscribe from profiles"
  ON public.profile_notification_subscriptions FOR DELETE TO authenticated
  USING (subscriber_id = (SELECT auth.uid()));

COMMIT;
