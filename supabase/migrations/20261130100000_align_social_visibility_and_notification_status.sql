-- Align persisted privacy and notification states with the current application contract.
BEGIN;

-- The notification engine uses "unread" for newly delivered rows and "suppressed"
-- as a returned state in its typed contract. Both must be accepted by the table.
ALTER TABLE public.notifications
  DROP CONSTRAINT IF EXISTS notifications_status_check;

ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_status_check
  CHECK (status IN ('unread', 'read', 'scheduled', 'sent', 'suppressed', 'expired', 'dismissed'));

-- Social discovery introduced a third attendance visibility level.
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS chk_profiles_attendance_visibility;

ALTER TABLE public.profiles
  ADD CONSTRAINT chk_profiles_attendance_visibility
  CHECK (attendance_visibility IN ('public', 'connections', 'private'));

ALTER TABLE public.event_participants
  DROP CONSTRAINT IF EXISTS event_participants_profile_visibility_check;

ALTER TABLE public.event_participants
  ADD CONSTRAINT event_participants_profile_visibility_check
  CHECK (profile_visibility IS NULL OR profile_visibility IN ('public', 'connections', 'private'));

ALTER TABLE public.campaigns
  DROP CONSTRAINT IF EXISTS campaigns_profile_visibility_check;

ALTER TABLE public.campaigns
  ADD CONSTRAINT campaigns_profile_visibility_check
  CHECK (profile_visibility IS NULL OR profile_visibility IN ('public', 'connections', 'private'));

-- Public visitors only see public attendance. Authenticated users also see
-- attendance explicitly shared with their existing one-way user_connections.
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
  AND (
    COALESCE(ep.profile_visibility, p.attendance_visibility, 'public') = 'public'
    OR (
      COALESCE(ep.profile_visibility, p.attendance_visibility, 'public') = 'connections'
      AND auth.uid() IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.user_connections uc
        WHERE uc.user_id = auth.uid()
          AND uc.connected_user_id = ep.user_id
      )
    )
  );

GRANT SELECT ON public.public_event_attendees TO anon, authenticated;

COMMIT;
