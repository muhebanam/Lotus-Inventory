import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { config } from '../config.js';
import type { AppDatabase } from '../db/index.js';
import {
  sessions,
  users,
  userWarehouseAccess,
  userCustomerAccess,
  type UserRole,
} from '../db/schema.js';

export interface AuthUser {
  id: number;
  username: string;
  name: string;
  email: string;
  role: UserRole;
  isFullView: boolean;
  isActive: boolean;
  warehouseIds: number[];
  customerIds: number[];
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      sessionId?: string;
    }
  }
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateRawToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function setSessionCookie(res: Response, rawToken: string): void {
  res.cookie(config.sessionCookieName, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(config.sessionCookieName, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd,
    path: '/',
  });
}

export function createAuthMiddleware(db: AppDatabase, getNow: () => Date = () => new Date()) {
  return async function requireAuth(req: Request, res: Response, next: NextFunction) {
    try {
      const rawToken = req.cookies?.[config.sessionCookieName];
      if (!rawToken || typeof rawToken !== 'string') {
        return res.status(401).json({
          error: { code: 'AUTH_REQUIRED', message: 'Authentication required' },
        });
      }

      const sessionHash = hashToken(rawToken);
      const [sessionRow] = await db
        .select()
        .from(sessions)
        .where(eq(sessions.id, sessionHash));

      if (!sessionRow) {
        clearSessionCookie(res);
        return res.status(401).json({
          error: { code: 'INVALID_SESSION', message: 'Session is invalid' },
        });
      }

      const now = getNow();
      if (new Date(sessionRow.expiresAt).getTime() <= now.getTime()) {
        await db.delete(sessions).where(eq(sessions.id, sessionHash));
        clearSessionCookie(res);
        return res.status(401).json({
          error: { code: 'SESSION_EXPIRED', message: 'Session expired due to inactivity' },
        });
      }

      const [userRow] = await db
        .select()
        .from(users)
        .where(eq(users.id, sessionRow.userId));

      if (!userRow || !userRow.isActive) {
        await db.delete(sessions).where(eq(sessions.id, sessionHash));
        clearSessionCookie(res);
        return res.status(401).json({
          error: { code: 'ACCOUNT_DISABLED', message: 'User account is inactive' },
        });
      }

      // Slide inactivity expiry window by 30 minutes
      const newExpiresAt = new Date(now.getTime() + config.sessionTimeoutMs).toISOString();
      await db
        .update(sessions)
        .set({
          lastActivityAt: now.toISOString(),
          expiresAt: newExpiresAt,
        })
        .where(eq(sessions.id, sessionHash));

      const [whRows, custRows] = await Promise.all([
        db
          .select({ warehouseId: userWarehouseAccess.warehouseId })
          .from(userWarehouseAccess)
          .where(eq(userWarehouseAccess.userId, userRow.id)),
        db
          .select({ customerId: userCustomerAccess.customerId })
          .from(userCustomerAccess)
          .where(eq(userCustomerAccess.userId, userRow.id)),
      ]);

      req.sessionId = sessionHash;
      req.user = {
        id: userRow.id,
        username: userRow.username,
        name: userRow.name,
        email: userRow.email,
        role: userRow.role,
        isFullView: userRow.role === 'manager' && Boolean(userRow.isFullView),
        isActive: Boolean(userRow.isActive),
        warehouseIds: whRows.map((r) => r.warehouseId),
        customerIds: custRows.map((r) => r.customerId),
      };

      return next();
    } catch (err) {
      return next(err);
    }
  };
}
