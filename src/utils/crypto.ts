import crypto from "node:crypto";

export function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function generateRandomTokenHex(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("hex");
}

export function generateOtp6(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function normalizeComparisonText(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

export function isAllowedEmailDomain(email: string, allowedDomains: string[]): boolean {
  const atIndex = email.lastIndexOf("@");
  if (atIndex === -1) return false;
  const domain = email.slice(atIndex + 1).toLowerCase().trim();
  if (!domain) return false;

  return allowedDomains.some((rule) => {
    const normalizedRule = rule.toLowerCase().trim();
    if (!normalizedRule) return false;
    if (normalizedRule.startsWith(".")) {
      return domain.endsWith(normalizedRule) && domain.length > normalizedRule.length;
    }
    return domain === normalizedRule || domain.endsWith(`.${normalizedRule}`);
  });
}
