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

ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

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
  WITH CHECK (
    subscriber_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.profiles profile
      WHERE profile.id = profile_notification_subscriptions.profile_id
        AND COALESCE(profile.allow_social_notifications, true) = true
    )
  );
DROP POLICY IF EXISTS "Users can unsubscribe from profiles" ON public.profile_notification_subscriptions;
CREATE POLICY "Users can unsubscribe from profiles"
  ON public.profile_notification_subscriptions FOR DELETE TO authenticated
  USING (subscriber_id = (SELECT auth.uid()));

-- Notify subscribers when a followed profile publishes an event or campaign.
CREATE OR REPLACE FUNCTION public.notify_profile_subscribers_of_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  IF NEW.status = 'published' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    PERFORM public.create_notification_for_user(
      p_user_id := subscription.subscriber_id,
      p_type := 'profile_new_event',
      p_category := 'social',
      p_title := 'New event from a profile you follow updates from',
      p_message := COALESCE(NEW.title, 'A new event') || ' has been published.',
      p_action_label := 'View event',
      p_action_url := '/events/' || NEW.id::text,
      p_event_id := NEW.id,
      p_dedupe_key := 'profile-event:' || NEW.id::text || ':' || subscription.subscriber_id::text,
      p_priority := 'normal',
      p_metadata := jsonb_build_object('profile_id', NEW.creator_id)
    )
    FROM public.profile_notification_subscriptions subscription
    WHERE subscription.profile_id = NEW.creator_id
      AND subscription.subscriber_id <> NEW.creator_id
      AND EXISTS (
        SELECT 1 FROM public.profiles profile
        WHERE profile.id = NEW.creator_id
          AND COALESCE(profile.allow_social_notifications, true) = true
      );
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_notify_profile_subscribers_event ON public.events;
CREATE TRIGGER trg_notify_profile_subscribers_event
AFTER INSERT OR UPDATE OF status ON public.events
FOR EACH ROW EXECUTE FUNCTION public.notify_profile_subscribers_of_event();

CREATE OR REPLACE FUNCTION public.notify_profile_subscribers_of_campaign()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  IF NEW.status = 'published' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    PERFORM public.create_notification_for_user(
      p_user_id := subscription.subscriber_id,
      p_type := 'profile_new_campaign',
      p_category := 'social',
      p_title := 'New campaign from a profile you follow updates from',
      p_message := COALESCE(NEW.title, 'A new campaign') || ' has been published.',
      p_action_label := 'View campaign',
      p_action_url := '/campaign/' || NEW.slug,
      p_campaign_id := NEW.id,
      p_dedupe_key := 'profile-campaign:' || NEW.id::text || ':' || subscription.subscriber_id::text,
      p_priority := 'normal',
      p_metadata := jsonb_build_object('profile_id', NEW.creator_id)
    )
    FROM public.profile_notification_subscriptions subscription
    WHERE subscription.profile_id = NEW.creator_id
      AND subscription.subscriber_id <> NEW.creator_id
      AND EXISTS (
        SELECT 1 FROM public.profiles profile
        WHERE profile.id = NEW.creator_id
          AND COALESCE(profile.allow_social_notifications, true) = true
      );
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_notify_profile_subscribers_campaign ON public.campaigns;
CREATE TRIGGER trg_notify_profile_subscribers_campaign
AFTER INSERT OR UPDATE OF status ON public.campaigns
FOR EACH ROW EXECUTE FUNCTION public.notify_profile_subscribers_of_campaign();

COMMIT;
