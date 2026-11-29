import { createHmac } from "node:crypto";

export const DEFAULT_CONTACT_COUNTRY_CODE = "+234";
export const MAX_CONTACT_BATCH_SIZE = 500;

const E164_PATTERN = /^\+[1-9]\d{6,14}$/;
const COUNTRY_CODE_PATTERN = /^\+[1-9]\d{0,3}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export interface RawContactInput {
  phone?: string | null;
  email?: string | null;
}

export interface ContactHashBatchResult {
  hashes: string[];
  phoneCount: number;
  emailCount: number;
  skippedCount: number;
}

export function normalizePhoneToE164(
  phone: string | null | undefined,
  defaultCountryCode = DEFAULT_CONTACT_COUNTRY_CODE
): string | null {
  if (typeof phone !== "string") return null;

  const trimmed = phone.trim();
  if (!trimmed || trimmed.length > 32) return null;

  const normalizedCode = COUNTRY_CODE_PATTERN.test(defaultCountryCode.trim())
    ? defaultCountryCode.trim()
    : DEFAULT_CONTACT_COUNTRY_CODE;
  const countryDigits = normalizedCode.slice(1);

  let compact = trimmed.replace(/[\s().-]+/g, "");
  if (compact.startsWith("00")) {
    compact = `+${compact.slice(2)}`;
  }

  if (compact.startsWith("+")) {
    return E164_PATTERN.test(compact) ? compact : null;
  }

  if (!/^\d+$/.test(compact)) {
    return null;
  }

  let candidate: string;
  if (compact.startsWith("0")) {
    const national = compact.replace(/^0+/, "");
    if (national.length < 6) return null;
    candidate = `${normalizedCode}${national}`;
  } else if (
    compact.startsWith(countryDigits) &&
    compact.length >= countryDigits.length + 7 &&
    compact.length <= 15
  ) {
    candidate = `+${compact}`;
  } else if (compact.length >= 7 && compact.length <= 11) {
    candidate = `${normalizedCode}${compact}`;
  } else {
    return null;
  }

  return E164_PATTERN.test(candidate) ? candidate : null;
}

export function normalizeEmail(
  email: string | null | undefined
): string | null {
  if (typeof email !== "string") return null;

  const normalized = email.trim().toLowerCase();
  if (!normalized || normalized.length > 254) return null;
  if (!EMAIL_PATTERN.test(normalized)) return null;

  return normalized;
}

export function computeContactHmac(
  normalizedIdentifier: string,
  pepperOverride?: string
): string {
  const pepper = (pepperOverride ?? process.env.CONTACT_MATCH_PEPPER ?? "").trim();
  if (!pepper) {
    throw new Error("CONTACT_MATCH_PEPPER is not configured.");
  }

  const normalized = normalizedIdentifier.trim();
  if (!normalized) {
    throw new Error("Contact identifier cannot be empty.");
  }

  return createHmac("sha256", pepper).update(normalized, "utf8").digest("hex");
}

export function computePhoneHmac(
  phone: string | null | undefined,
  defaultCountryCode = DEFAULT_CONTACT_COUNTRY_CODE,
  pepperOverride?: string
): string | null {
  const normalized = normalizePhoneToE164(phone, defaultCountryCode);
  if (!normalized) return null;
  return computeContactHmac(`phone:${normalized}`, pepperOverride);
}

export function computeEmailHmac(
  email: string | null | undefined,
  pepperOverride?: string
): string | null {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;
  return computeContactHmac(`email:${normalized}`, pepperOverride);
}

export function hashContactBatch(
  rawContacts: ReadonlyArray<RawContactInput>,
  options: {
    defaultCountryCode?: string;
    pepperOverride?: string;
  } = {}
): ContactHashBatchResult {
  if (rawContacts.length > MAX_CONTACT_BATCH_SIZE) {
    throw new Error(
      `Contact batch cannot exceed ${MAX_CONTACT_BATCH_SIZE} entries.`
    );
  }

  const defaultCountryCode =
    options.defaultCountryCode ?? DEFAULT_CONTACT_COUNTRY_CODE;
  const hashSet = new Set<string>();
  let phoneCount = 0;
  let emailCount = 0;
  let skippedCount = 0;

  for (const item of rawContacts) {
    if (hashSet.size >= MAX_CONTACT_BATCH_SIZE) {
      break;
    }

    let matchedAny = false;

    const phoneHash = computePhoneHmac(
      item.phone,
      defaultCountryCode,
      options.pepperOverride
    );
    if (phoneHash && hashSet.size < MAX_CONTACT_BATCH_SIZE) {
      hashSet.add(phoneHash);
      phoneCount += 1;
      matchedAny = true;
    }

    const emailHash = computeEmailHmac(item.email, options.pepperOverride);
    if (emailHash && hashSet.size < MAX_CONTACT_BATCH_SIZE) {
      hashSet.add(emailHash);
      emailCount += 1;
      matchedAny = true;
    }

    if (!matchedAny) {
      skippedCount += 1;
    }
  }

  return {
    hashes: Array.from(hashSet),
    phoneCount,
    emailCount,
    skippedCount,
  };
}
