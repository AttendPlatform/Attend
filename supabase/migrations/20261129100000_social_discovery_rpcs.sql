-- Attend: Week 3 Social Discovery, HMAC Contact Matching & Privacy RPCs
-- Migration: 20261129100000_social_discovery_rpcs.sql

BEGIN;

-- 1. Reverse lookup index on user_connections for friend-attending notifications
CREATE INDEX IF NOT EXISTS idx_user_connections_connected_user
  ON public.user_connections(connected_user_id, user_id);

-- 2. Server-managed rate-limit tracking for contact sync calls (max 5/hour)
CREATE TABLE IF NOT EXISTS public.contact_sync_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  hash_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_contact_sync_attempts_user_created
  ON public.contact_sync_attempts(user_id, created_at DESC);

ALTER TABLE public.contact_sync_attempts ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.contact_sync_attempts FROM PUBLIC, anon, authenticated;

-- 3. match_user_contacts: consent-gated, batch-capped, rate-limited HMAC matching
CREATE OR REPLACE FUNCTION public.match_user_contacts(
  p_hmac_hashes TEXT[]
)
RETURNS TABLE (
  connected_user_id UUID,
  display_name TEXT,
  username TEXT,
  avatar_url TEXT,
  source TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_allow_discovery BOOLEAN := false;
  v_input_count INT := COALESCE(cardinality(p_hmac_hashes), 0);
  v_recent_attempts INT := 0;
  v_valid_hashes TEXT[];
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT COALESCE(p.allow_contact_discovery, false)
  INTO v_allow_discovery
  FROM public.profiles p
  WHERE p.id = v_user_id;

  IF NOT COALESCE(v_allow_discovery, false) THEN
    RAISE EXCEPTION 'Contact discovery opt-in is required before syncing contacts';
  END IF;

  IF v_input_count = 0 THEN
    RETURN;
  END IF;

  IF v_input_count > 500 THEN
    RAISE EXCEPTION 'Contact batch exceeds maximum limit of 500 identifiers';
  END IF;

  DELETE FROM public.contact_sync_attempts csa
  WHERE csa.user_id = v_user_id
    AND csa.created_at < (timezone('utc'::text, now()) - interval '24 hours');

  SELECT COUNT(*)
  INTO v_recent_attempts
  FROM public.contact_sync_attempts csa
  WHERE csa.user_id = v_user_id
    AND csa.created_at >= (timezone('utc'::text, now()) - interval '1 hour');

  IF v_recent_attempts >= 5 THEN
    RAISE EXCEPTION 'Contact sync rate limit exceeded. Please try again later.';
  END IF;

  SELECT COALESCE(array_agg(DISTINCT lower(trim(h))), ARRAY[]::TEXT[])
  INTO v_valid_hashes
  FROM unnest(p_hmac_hashes) AS h
  WHERE h IS NOT NULL
    AND trim(h) ~ '^[0-9a-fA-F]{64}$';

  INSERT INTO public.contact_sync_attempts (user_id, hash_count)
  VALUES (v_user_id, COALESCE(array_length(v_valid_hashes, 1), 0));

  IF COALESCE(array_length(v_valid_hashes, 1), 0) = 0 THEN
    RETURN;
  END IF;

  WITH matched_users AS (
    SELECT DISTINCT uci.user_id AS target_user_id
    FROM public.user_contact_identifiers uci
    JOIN public.profiles p ON p.id = uci.user_id
    WHERE uci.identifier_hash = ANY(v_valid_hashes)
      AND uci.user_id <> v_user_id
      AND COALESCE(p.allow_contact_discovery, false) = true
  )
  INSERT INTO public.user_connections (user_id, connected_user_id, source)
  SELECT v_user_id, m.target_user_id, 'contact_match'
  FROM matched_users m
  ON CONFLICT (user_id, connected_user_id) DO NOTHING;

  RETURN QUERY
  SELECT DISTINCT
    p.id AS connected_user_id,
    p.display_name,
    p.username,
    p.avatar_url,
    uc.source
  FROM public.user_contact_identifiers uci
  JOIN public.profiles p ON p.id = uci.user_id
  JOIN public.user_connections uc
    ON uc.user_id = v_user_id
   AND uc.connected_user_id = p.id
  WHERE uci.identifier_hash = ANY(v_valid_hashes)
    AND uci.user_id <> v_user_id
    AND COALESCE(p.allow_contact_discovery, false) = true;
END;
$$;

REVOKE ALL ON FUNCTION public.match_user_contacts(TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.match_user_contacts(TEXT[]) TO authenticated;

-- 4. disconnect_contact_discovery: revokes opt-in and purges hashes and contact matches
CREATE OR REPLACE FUNCTION public.disconnect_contact_discovery()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  UPDATE public.profiles
  SET
    allow_contact_discovery = false,
    contact_discovery_consented_at = NULL,
    updated_at = timezone('utc'::text, now())
  WHERE id = v_user_id;

  DELETE FROM public.user_contact_identifiers
  WHERE user_id = v_user_id;

  DELETE FROM public.user_connections
  WHERE (user_id = v_user_id OR connected_user_id = v_user_id)
    AND source = 'contact_match';

  DELETE FROM public.contact_sync_attempts
  WHERE user_id = v_user_id;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.disconnect_contact_discovery() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.disconnect_contact_discovery() TO authenticated;

-- 5. get_social_attendance_for_events: batched friend-attending lookup enforcing visibility
CREATE OR REPLACE FUNCTION public.get_social_attendance_for_events(
  p_event_ids UUID[]
)
RETURNS TABLE (
  event_id UUID,
  user_id UUID,
  display_name TEXT,
  username TEXT,
  avatar_url TEXT,
  source TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_allow_recs BOOLEAN := true;
  v_capped_ids UUID[];
BEGIN
  IF v_user_id IS NULL OR p_event_ids IS NULL OR COALESCE(array_length(p_event_ids, 1), 0) = 0 THEN
    RETURN;
  END IF;

  SELECT COALESCE(p.allow_social_recommendations, true)
  INTO v_allow_recs
  FROM public.profiles p
  WHERE p.id = v_user_id;

  IF NOT COALESCE(v_allow_recs, true) THEN
    RETURN;
  END IF;

  v_capped_ids := p_event_ids[1:100];

  RETURN QUERY
  SELECT DISTINCT
    ep.event_id,
    uc.connected_user_id AS user_id,
    p.display_name,
    p.username,
    p.avatar_url,
    uc.source
  FROM public.user_connections uc
  JOIN public.profiles p ON p.id = uc.connected_user_id
  JOIN public.event_participants ep ON ep.user_id = uc.connected_user_id
  JOIN public.events e ON e.id = ep.event_id
  WHERE uc.user_id = v_user_id
    AND ep.event_id = ANY(v_capped_ids)
    AND e.status = 'published'
    AND ep.status IN ('attending', 'registered', 'ticketed', 'attended')
    AND COALESCE(p.attendance_visibility, 'public') IN ('public', 'connections');
END;
$$;

REVOKE ALL ON FUNCTION public.get_social_attendance_for_events(UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_social_attendance_for_events(UUID[]) TO authenticated;

-- 6. get_friend_attending_notification_recipients: single-query fan-out filter
CREATE OR REPLACE FUNCTION public.get_friend_attending_notification_recipients(
  p_event_id UUID
)
RETURNS TABLE (
  recipient_user_id UUID,
  actor_display_name TEXT,
  event_title TEXT,
  event_cover_image TEXT,
  event_start_at TIMESTAMPTZ,
  event_city TEXT,
  event_venue_name TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := auth.uid();
  v_actor_visibility TEXT;
  v_actor_name TEXT;
  v_trigger_value JSONB;
  v_social_enabled BOOLEAN := true;
  v_friend_enabled BOOLEAN := true;
  v_min_threshold INT := 1;
  v_event RECORD;
BEGIN
  IF v_actor_id IS NULL OR p_event_id IS NULL THEN
    RETURN;
  END IF;

  SELECT
    COALESCE(p.attendance_visibility, 'public'),
    COALESCE(NULLIF(trim(p.display_name), ''), NULLIF(trim(p.username), ''), 'Someone you know')
  INTO v_actor_visibility, v_actor_name
  FROM public.profiles p
  WHERE p.id = v_actor_id;

  IF v_actor_visibility IS NULL OR v_actor_visibility = 'private' THEN
    RETURN;
  END IF;

  SELECT ans.value
  INTO v_trigger_value
  FROM public.admin_notification_settings ans
  WHERE ans.key = 'social_triggers'
  LIMIT 1;

  IF v_trigger_value IS NOT NULL THEN
    v_social_enabled := COALESCE((v_trigger_value->>'enabled')::boolean, true);
    v_friend_enabled := COALESCE((v_trigger_value->>'friend_attending_enabled')::boolean, true);
    IF COALESCE(v_trigger_value->>'min_mutual_threshold', '') ~ '^\d+$' THEN
      v_min_threshold := GREATEST((v_trigger_value->>'min_mutual_threshold')::int, 1);
    END IF;
  END IF;

  IF NOT v_social_enabled OR NOT v_friend_enabled THEN
    RETURN;
  END IF;

  SELECT e.id, e.title, e.cover_image, e.start_at, e.city, e.venue_name, e.status
  INTO v_event
  FROM public.events e
  WHERE e.id = p_event_id
    AND e.status = 'published'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    uc.user_id AS recipient_user_id,
    v_actor_name AS actor_display_name,
    v_event.title AS event_title,
    v_event.cover_image AS event_cover_image,
    v_event.start_at AS event_start_at,
    v_event.city AS event_city,
    v_event.venue_name AS event_venue_name
  FROM public.user_connections uc
  JOIN public.profiles rp ON rp.id = uc.user_id
  LEFT JOIN public.notification_preferences np ON np.user_id = uc.user_id
  WHERE uc.connected_user_id = v_actor_id
    AND uc.user_id <> v_actor_id
    AND COALESCE(rp.allow_social_notifications, true) = true
    AND COALESCE(np.social_notifications_enabled, true) = true
    AND NOT EXISTS (
      SELECT 1
      FROM public.event_participants ep_self
      WHERE ep_self.event_id = p_event_id
        AND ep_self.user_id = uc.user_id
        AND ep_self.status IN ('attending', 'registered', 'ticketed', 'attended')
    )
    AND (
      v_min_threshold <= 1
      OR (
        SELECT COUNT(DISTINCT uc2.connected_user_id)
        FROM public.user_connections uc2
        JOIN public.event_participants ep2 ON ep2.user_id = uc2.connected_user_id
        JOIN public.profiles fp2 ON fp2.id = uc2.connected_user_id
        WHERE uc2.user_id = uc.user_id
          AND ep2.event_id = p_event_id
          AND ep2.status IN ('attending', 'registered', 'ticketed', 'attended')
          AND COALESCE(fp2.attendance_visibility, 'public') IN ('public', 'connections')
      ) >= v_min_threshold
    )
  ORDER BY uc.created_at DESC
  LIMIT 100;
END;
$$;

REVOKE ALL ON FUNCTION public.get_friend_attending_notification_recipients(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_friend_attending_notification_recipients(UUID) TO authenticated;

COMMIT;
