export function signJwt(payload: Record<string, unknown>, secret: string, ttlSeconds?: number): string;
export function verifyJwt(token: string, secret: string): { valid: boolean; claims?: Record<string, unknown>; error?: string };
export function generateCsrfToken(): string;
export function verifyCsrfMatch(cookieToken: string, headerToken: string): boolean;
export function parseCookies(cookieHeader: string): Record<string, string>;
export function createOtpRecord(email: string, secret: string, ttlSeconds?: number): { code: string; salt: string; hash: string; expiresAt: number };
export function verifyOtpHash(email: string, code: string, salt: string, expectedHash: string, secret: string): boolean;
export function buildGoogleOAuthUrl(params: { clientId: string; redirectUri: string; state: string }): string;
export function detectPromptInjection(text: string): { flagged: boolean; score: number };
