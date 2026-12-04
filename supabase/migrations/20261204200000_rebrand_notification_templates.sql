-- EventSocial: Rebrand default notification template copy

UPDATE public.notification_templates
SET
  message_template = '{{event_title}} has been selected as a featured event on EventSocial.',
  updated_at = timezone('utc'::text, now())
WHERE type = 'featured_event_visual'
  AND message_template = '{{event_title}} has been selected as a featured event on Attend.';
