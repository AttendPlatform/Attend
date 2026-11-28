export type AttendanceVisibility = "public" | "private";

export type ContactIdentifierType = "phone" | "email";

export interface UserContactIdentifierRecord {
  id: string;
  user_id: string;
  identifier_type: ContactIdentifierType;
  identifier_hash: string;
  created_at: string;
}

export interface SocialPrivacySettings {
  attendance_visibility: AttendanceVisibility;
  allow_social_notifications: boolean;
  allow_social_recommendations: boolean;
  allow_contact_discovery: boolean;
  contact_discovery_consented_at: string | null;
}
