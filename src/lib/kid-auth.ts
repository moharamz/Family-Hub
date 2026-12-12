/**
 * Kid accounts sign in with a username + PIN. Supabase needs an email and a
 * password, so we derive both: the email is a placeholder that never receives
 * mail, and the password is the PIN wrapped to meet the minimum length.
 */
export const USERNAME_RULE = /^[a-z0-9_]{3,20}$/;
export const PIN_RULE = /^\d{4,6}$/;

export function normalizeUsername(input: string): string {
  return input.trim().toLowerCase();
}

export function kidEmail(username: string): string {
  // ".invalid" is a reserved domain that can never receive email, so nobody
  // could ever get a password-reset link for a kid account.
  return `${normalizeUsername(username)}@kids.family-hub.invalid`;
}

export function pinPassword(pin: string): string {
  return `fh-kid-${pin}`;
}

export function validateKidLogin(username: string, pin: string): string | null {
  if (!USERNAME_RULE.test(normalizeUsername(username))) {
    return "Username must be 3–20 characters: letters, numbers or _";
  }
  if (!PIN_RULE.test(pin)) return "PIN must be 4–6 digits";
  return null;
}
