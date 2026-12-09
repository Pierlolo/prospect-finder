/** Secret used to seal session cookies. Must be set; there is no insecure default. */
export function sessionSecret(): string {
  const secret = process.env["SESSION_SECRET"];
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must be set to a random string of at least 32 characters.");
  }
  return secret;
}

/** The password gate is off when no site password is configured (open access, e.g. local use). */
export function gateDisabled(): boolean {
  return !process.env["SITE_PASSWORD"] && !process.env["SITE_PASSWORD_ARIAL"];
}
