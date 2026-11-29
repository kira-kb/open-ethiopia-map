import crypto from "crypto";
import { config } from "../../infrastructure/config";

export interface AdminTokenPayload {
  email: string;
  role: "admin";
  iat: number;
  exp: number;
}

export interface AdminCredentials {
  email: string;
  passwordHash: string;
  salt: string;
}

export function hashAdminPassword(password: string, salt: string): string {
  return crypto.pbkdf2Sync(password, salt, 10000, 64, "sha512").toString("hex");
}

export class AdminAuthService {
  private readonly secret: string;
  private readonly credentials: AdminCredentials;

  constructor(credentials?: AdminCredentials, secret?: string) {
    const authConfig = config.auth;
    this.credentials = credentials || {
      email: authConfig.adminEmail,
      passwordHash: authConfig.adminPasswordHash,
      salt: authConfig.adminPasswordSalt,
    };

    const resolvedSecret = secret || authConfig.adminJwtSecret;
    if (!resolvedSecret) {
      if (config.server.nodeEnv === "production") {
        throw new Error("ADMIN_JWT_SECRET is required in production.");
      }
      this.secret = crypto.randomBytes(32).toString("hex");
      return;
    }
    this.secret = resolvedSecret;
  }

  public verifyAdminCredentials(email: string, password: string): boolean {
    if (!this.credentials.email || !this.credentials.passwordHash || !this.credentials.salt) {
      return false;
    }
    if (email.trim().toLowerCase() !== this.credentials.email.trim().toLowerCase()) {
      return false;
    }

    const computedHash = hashAdminPassword(password, this.credentials.salt);
    const bufA = Buffer.from(computedHash, "hex");
    const bufB = Buffer.from(this.credentials.passwordHash, "hex");
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  }

  public login(email: string, pass: string): { token: string; user: { email: string; role: string } } | null {
    if (!this.verifyAdminCredentials(email, pass)) {
      return null;
    }

    const payload: AdminTokenPayload = {
      email: email.trim().toLowerCase(),
      role: "admin",
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 7 * 24 * 3600,
    };

    const payloadStr = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const signature = crypto
      .createHmac("sha256", this.secret)
      .update(payloadStr)
      .digest("base64url");

    return {
      token: `${payloadStr}.${signature}`,
      user: {
        email: payload.email,
        role: "admin",
      },
    };
  }

  public verifyToken(token: string): AdminTokenPayload | null {
    if (!token || typeof token !== "string") return null;
    const parts = token.split(".");
    if (parts.length !== 2) return null;

    const [payloadStr, signature] = parts;
    const expectedSignature = crypto
      .createHmac("sha256", this.secret)
      .update(payloadStr)
      .digest("base64url");

    const sigBuf = Buffer.from(signature);
    const expectedBuf = Buffer.from(expectedSignature);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    try {
      const payload: AdminTokenPayload = JSON.parse(
        Buffer.from(payloadStr, "base64url").toString("utf-8")
      );
      if (!payload.email || payload.role !== "admin") return null;
      if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
      return payload;
    } catch {
      return null;
    }
  }
}
