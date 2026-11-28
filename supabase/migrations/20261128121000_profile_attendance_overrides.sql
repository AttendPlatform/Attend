-- Per-event attendance visibility for profile owners.
BEGIN;

ALTER TABLE public.event_participants
  ADD COLUMN IF NOT EXISTS profile_visibility TEXT
  CHECK (profile_visibility IS NULL OR profile_visibility IN ('public', 'private'));

ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS profile_visibility TEXT
  CHECK (profile_visibility IS NULL OR profile_visibility IN ('public', 'private'));

DROP POLICY IF EXISTS "Campaign creators can update their profile visibility" ON public.campaigns;
CREATE POLICY "Campaign creators can update their profile visibility"
  ON public.campaigns
  FOR UPDATE TO authenticated
  USING (creator_id = (SELECT auth.uid()))
  WITH CHECK (creator_id = (SELECT auth.uid()));

COMMENT ON COLUMN public.campaigns.profile_visibility IS
  'Per-campaign profile visibility override for participant-created campaigns. NULL inherits profiles.attendance_visibility.';

COMMENT ON COLUMN public.event_participants.profile_visibility IS
  'Per-event profile visibility override. NULL inherits profiles.attendance_visibility.';

DROP VIEW IF EXISTS public.public_event_attendees CASCADE;
CREATE OR REPLACE VIEW public.public_event_attendees AS
SELECT
  ep.id,
  ep.event_id,
  ep.user_id,
  ep.name,
  ep.status,
  ep.participation_type,
  ep.created_at,
  p.id AS profile_id,
  p.display_name AS profile_display_name,
  p.avatar_url AS profile_avatar_url,
  p.username AS profile_username
FROM public.event_participants ep
JOIN public.events e ON e.id = ep.event_id
LEFT JOIN public.profiles p ON p.id = ep.user_id
WHERE e.status = 'published'
  AND ep.status IN ('attending', 'registered', 'ticketed', 'attended')
  AND COALESCE(ep.profile_visibility, p.attendance_visibility, 'public') = 'public';

GRANT SELECT ON public.public_event_attendees TO anon, authenticated;


-- Notify subscribers when a member RSVPs to a public event.
CREATE OR REPLACE FUNCTION public.notify_profile_subscribers_of_attendance()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_profile_name TEXT;
  v_default_visibility TEXT;
  v_event_title TEXT;
BEGIN
  IF NEW.user_id IS NULL
    OR NEW.status NOT IN ('attending', 'registered', 'ticketed', 'attended')
    OR (TG_OP = 'UPDATE' AND OLD.status IS NOT DISTINCT FROM NEW.status AND OLD.profile_visibility IS NOT DISTINCT FROM NEW.profile_visibility) THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(display_name, full_name, name, 'A profile member'), attendance_visibility
    INTO v_profile_name, v_default_visibility
    FROM public.profiles
    WHERE id = NEW.user_id
      AND COALESCE(allow_social_notifications, true) = true;

  SELECT title INTO v_event_title
    FROM public.events
    WHERE id = NEW.event_id AND status = 'published';

  IF v_profile_name IS NOT NULL
    AND v_event_title IS NOT NULL
    AND COALESCE(NEW.profile_visibility, v_default_visibility, 'public') = 'public' THEN
    PERFORM public.dispatch_profile_update_notification(
      subscription.subscriber_id,
      NEW.user_id,
      v_profile_name,
      'profile_event_attended',
      'A profile you are subscribed to is attending an event',
      v_profile_name || ' is attending ' || v_event_title || '.',
      '/events/' || NEW.event_id::text,
      NEW.event_id,
      NULL,
      'profile-attendance:' || NEW.id::text || ':' || subscription.subscriber_id::text,
      subscription.delivery_mode,
      jsonb_build_object('profile_id', NEW.user_id, 'event_id', NEW.event_id)
    )
    FROM public.profile_notification_subscriptions subscription
    WHERE subscription.profile_id = NEW.user_id
      AND subscription.subscriber_id <> NEW.user_id
      AND subscription.is_enabled = true
      AND subscription.events_attended = true;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_notify_profile_subscribers_attendance ON public.event_participants;
CREATE TRIGGER trg_notify_profile_subscribers_attendance
AFTER INSERT OR UPDATE OF status, profile_visibility ON public.event_participants
FOR EACH ROW EXECUTE FUNCTION public.notify_profile_subscribers_of_attendance();

COMMIT;
