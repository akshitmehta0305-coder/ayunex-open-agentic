export function validateCloudTargetUrl(rawUrl: string): { ok: boolean; url?: URL; reason?: string };
export function checkRateLimit(key: string, maxRequests?: number, windowMs?: number): { allowed: boolean; retryAfterSeconds: number };
export function redactSecrets(text: string): { text: string; redacted: boolean };
export function stripDangerousKeys<T>(value: T, depth?: number): T;
export function listConfiguredServerProviders(): string[];
