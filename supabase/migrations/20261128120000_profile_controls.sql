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
  new_events BOOLEAN NOT NULL DEFAULT true,
  campaigns_joined BOOLEAN NOT NULL DEFAULT true,
  events_attended BOOLEAN NOT NULL DEFAULT false,
  delivery_mode TEXT NOT NULL DEFAULT 'prioritized' CHECK (delivery_mode IN ('highlights', 'prioritized')),
  is_enabled BOOLEAN NOT NULL DEFAULT true,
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
DROP POLICY IF EXISTS "Users can update their profile subscriptions" ON public.profile_notification_subscriptions;
CREATE POLICY "Users can update their profile subscriptions"
  ON public.profile_notification_subscriptions FOR UPDATE TO authenticated
  USING (subscriber_id = (SELECT auth.uid()))
  WITH CHECK (subscriber_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Users can unsubscribe from profiles" ON public.profile_notification_subscriptions;
CREATE POLICY "Users can unsubscribe from profiles"
  ON public.profile_notification_subscriptions FOR DELETE TO authenticated
  USING (subscriber_id = (SELECT auth.uid()));

-- Dispatch profile updates either immediately or as one daily highlight per profile.
CREATE OR REPLACE FUNCTION public.dispatch_profile_update_notification(
  p_user_id UUID,
  p_profile_id UUID,
  p_profile_name TEXT,
  p_type TEXT,
  p_title TEXT,
  p_message TEXT,
  p_action_url TEXT,
  p_event_id UUID DEFAULT NULL,
  p_campaign_id UUID DEFAULT NULL,
  p_dedupe_key TEXT DEFAULT NULL,
  p_delivery_mode TEXT DEFAULT 'prioritized',
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_dedupe_key TEXT;
BEGIN
  IF p_delivery_mode = 'highlights' THEN
    v_dedupe_key := 'profile-digest:' || p_profile_id::text || ':' || p_user_id::text || ':' || to_char(now(), 'YYYY-MM-DD');
    INSERT INTO public.notifications (
      user_id, type, category, title, message, action_label, action_url,
      event_id, campaign_id, dedupe_key, priority, status, scheduled_for,
      delivery_channel, presentation_format, metadata
    ) VALUES (
      p_user_id, 'profile_activity_digest', 'social', 'Daily profile highlights',
      p_profile_name || ' shared new activity. Visit their profile to catch up.',
      'View profile', '/profile/' || p_profile_id::text,
      NULL, NULL, v_dedupe_key, 'low', 'scheduled', now() + interval '1 day',
      'in_app', 'social', jsonb_build_object('profile_id', p_profile_id, 'source_type', p_type)
    )
    ON CONFLICT (user_id, dedupe_key) DO NOTHING;
  ELSE
    PERFORM public.create_notification_for_user(
      p_user_id := p_user_id,
      p_type := p_type,
      p_category := 'social',
      p_title := p_title,
      p_message := p_message,
      p_action_label := 'View profile',
      p_action_url := p_action_url,
      p_event_id := p_event_id,
      p_campaign_id := p_campaign_id,
      p_dedupe_key := p_dedupe_key,
      p_priority := 'normal',
      p_metadata := p_metadata
    );
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_profile_subscribers_of_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_profile_name TEXT;
  v_notification_type TEXT;
  v_notification_title TEXT;
  v_notification_message TEXT;
  v_dedupe_key TEXT;
BEGIN
  IF NEW.status <> 'published' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE'
    AND OLD.status IS NOT DISTINCT FROM NEW.status
    AND OLD.title IS NOT DISTINCT FROM NEW.title
    AND OLD.online_url IS NOT DISTINCT FROM NEW.online_url
    AND OLD.start_at IS NOT DISTINCT FROM NEW.start_at
    AND OLD.end_at IS NOT DISTINCT FROM NEW.end_at
    AND OLD.city IS NOT DISTINCT FROM NEW.city
    AND OLD.state IS NOT DISTINCT FROM NEW.state
    AND OLD.venue_name IS NOT DISTINCT FROM NEW.venue_name
    AND OLD.participation_config IS NOT DISTINCT FROM NEW.participation_config
    AND OLD.participation_model IS NOT DISTINCT FROM NEW.participation_model THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(display_name, full_name, name, 'A profile member')
    INTO v_profile_name
    FROM public.profiles
    WHERE id = NEW.creator_id AND COALESCE(allow_social_notifications, true) = true;

  IF v_profile_name IS NOT NULL THEN
    IF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status THEN
      v_notification_type := 'profile_new_event';
      v_notification_title := 'New event from a profile you are subscribed to';
      v_notification_message := COALESCE(NEW.title, 'A new event') || ' has been published.';
      v_dedupe_key := 'profile-event:' || NEW.id::text;
    ELSE
      v_notification_type := 'profile_event_updated';
      v_notification_title := 'Event details updated';
      v_notification_message := COALESCE(NEW.title, 'An event') || ' has updated event details.';
      v_dedupe_key := 'profile-event-update:' || NEW.id::text || ':' || COALESCE(NEW.updated_at::text, now()::text);
    END IF;

    PERFORM public.dispatch_profile_update_notification(
      subscription.subscriber_id,
      NEW.creator_id,
      v_profile_name,
      v_notification_type,
      v_notification_title,
      v_notification_message,
      '/events/' || NEW.id::text,
      NEW.id,
      NULL,
      v_dedupe_key || ':' || subscription.subscriber_id::text,
      subscription.delivery_mode,
      jsonb_build_object('profile_id', NEW.creator_id)
    )
    FROM public.profile_notification_subscriptions subscription
    WHERE subscription.profile_id = NEW.creator_id
      AND subscription.subscriber_id <> NEW.creator_id
      AND subscription.is_enabled = true
      AND subscription.new_events = true;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_notify_profile_subscribers_event ON public.events;
CREATE TRIGGER trg_notify_profile_subscribers_event
AFTER INSERT OR UPDATE OF status, title, start_at, end_at, city, state, venue_name, online_url, participation_config, participation_model ON public.events
FOR EACH ROW EXECUTE FUNCTION public.notify_profile_subscribers_of_event();

CREATE OR REPLACE FUNCTION public.notify_profile_subscribers_of_campaign()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_profile_name TEXT;
  v_event_creator UUID;
  v_default_visibility TEXT;
BEGIN
  IF NEW.status = 'published' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) AND NEW.event_id IS NOT NULL THEN
    SELECT creator_id INTO v_event_creator FROM public.events WHERE id = NEW.event_id;
    SELECT COALESCE(display_name, full_name, name, 'A profile member'), attendance_visibility
      INTO v_profile_name, v_default_visibility
      FROM public.profiles
      WHERE id = NEW.creator_id AND COALESCE(allow_social_notifications, true) = true;

    IF v_profile_name IS NOT NULL
      AND v_event_creator IS DISTINCT FROM NEW.creator_id
      AND COALESCE(NEW.profile_visibility, v_default_visibility, 'public') = 'public' THEN
      PERFORM public.dispatch_profile_update_notification(
        subscription.subscriber_id,
        NEW.creator_id,
        v_profile_name,
        'profile_campaign_joined',
        'A new campaign participation',
        v_profile_name || ' created a flyer for ' || COALESCE((SELECT title FROM public.events WHERE id = NEW.event_id), 'an event') || '.',
        '/campaign/' || NEW.slug,
        NULL,
        NEW.id,
        'profile-campaign:' || NEW.id::text || ':' || subscription.subscriber_id::text,
        subscription.delivery_mode,
        jsonb_build_object('profile_id', NEW.creator_id, 'campaign_id', NEW.id)
      )
      FROM public.profile_notification_subscriptions subscription
      WHERE subscription.profile_id = NEW.creator_id
        AND subscription.subscriber_id <> NEW.creator_id
        AND subscription.is_enabled = true
        AND subscription.campaigns_joined = true;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_notify_profile_subscribers_campaign ON public.campaigns;
CREATE TRIGGER trg_notify_profile_subscribers_campaign
AFTER INSERT OR UPDATE OF status ON public.campaigns
FOR EACH ROW EXECUTE FUNCTION public.notify_profile_subscribers_of_campaign();

COMMIT;
