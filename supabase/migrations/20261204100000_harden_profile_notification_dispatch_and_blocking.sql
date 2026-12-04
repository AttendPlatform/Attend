-- Harden profile notification dispatch and make attendee blocking bidirectional.
-- The dispatch function is intended to be called only by SECURITY DEFINER trigger
-- functions owned by postgres, not directly through the Supabase Data API.
BEGIN;

REVOKE ALL
  ON FUNCTION public.dispatch_profile_update_notification(
    UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID, TEXT, TEXT, JSONB
  )
  FROM PUBLIC, anon, authenticated, service_role;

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
  )
  AND (
    auth.uid() IS NULL
    OR ep.user_id IS NULL
    OR NOT EXISTS (
      SELECT 1
      FROM public.profile_blocks pb
      WHERE (pb.blocker_id = auth.uid() AND pb.blocked_profile_id = ep.user_id)
         OR (pb.blocker_id = ep.user_id AND pb.blocked_profile_id = auth.uid())
    )
  );

GRANT SELECT ON public.public_event_attendees TO anon, authenticated;

-- Fail the migration if the privileged dispatcher remains callable by API roles.
DO $$
BEGIN
  IF has_function_privilege(
    'anon',
    'public.dispatch_profile_update_notification(uuid,uuid,text,text,text,text,text,uuid,uuid,text,text,jsonb)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'anon still has EXECUTE on dispatch_profile_update_notification';
  END IF;

  IF has_function_privilege(
    'authenticated',
    'public.dispatch_profile_update_notification(uuid,uuid,text,text,text,text,text,uuid,uuid,text,text,jsonb)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'authenticated still has EXECUTE on dispatch_profile_update_notification';
  END IF;

  IF has_function_privilege(
    'service_role',
    'public.dispatch_profile_update_notification(uuid,uuid,text,text,text,text,text,uuid,uuid,text,text,jsonb)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'service_role still has EXECUTE on dispatch_profile_update_notification';
  END IF;
END;
$$;

COMMIT;
