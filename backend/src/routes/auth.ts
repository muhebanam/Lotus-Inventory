import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { eq, and, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { config } from '../config.js';
import type { AppDatabase } from '../db/index.js';
import {
  users,
  sessions,
  passwordResetTokens,
  userWarehouseAccess,
  userCustomerAccess,
} from '../db/schema.js';
import {
  generateRawToken,
  hashToken,
  setSessionCookie,
  clearSessionCookie,
} from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { logAudit } from '../services/audit.js';
import type { EmailSender } from '../services/email.js';

const loginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
});

const forgotSchema = z.object({
  identifier: z.string().trim().min(1), // email or username
});

const resetSchema = z.object({
  token: z.string().min(16),
  newPassword: z.string().min(config.passwordMinLength, `Password must be at least ${config.passwordMinLength} characters`),
});

export function createAuthRouter(
  db: AppDatabase,
  emailSender: EmailSender,
  requireAuth: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>,
  getNow: () => Date = () => new Date()
) {
  const router = Router();

  const loginRateLimit = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 30,
    now: () => getNow().getTime(),
  });

  const resetRateLimit = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 10,
    now: () => getNow().getTime(),
  });

  router.post('/login', loginRateLimit, async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: { code: 'VALIDATION_ERROR', message: 'Username and password are required' },
        });
      }

      const username = parsed.data.username.toLowerCase();
      const now = getNow();
      const nowIso = now.toISOString();

      const [userRow] = await db.select().from(users).where(eq(users.username, username));

      if (!userRow) {
        return res.status(401).json({
          error: { code: 'INVALID_CREDENTIALS', message: 'Invalid username or password' },
        });
      }

      if (!userRow.isActive) {
        return res.status(403).json({
          error: { code: 'ACCOUNT_DISABLED', message: 'This account has been disabled' },
        });
      }

      if (userRow.lockedUntil && new Date(userRow.lockedUntil).getTime() > now.getTime()) {
        return res.status(423).json({
          error: {
            code: 'ACCOUNT_LOCKED',
            message: 'Account is temporarily locked due to too many failed login attempts',
            lockedUntil: userRow.lockedUntil,
          },
        });
      }

      const validPassword = await bcrypt.compare(parsed.data.password, userRow.passwordHash);
      if (!validPassword) {
        const nextAttempts = userRow.failedLoginAttempts + 1;
        const shouldLock = nextAttempts >= config.maxFailedLogins;
        const lockedUntil = shouldLock
          ? new Date(now.getTime() + config.lockoutDurationMs).toISOString()
          : null;

        await db
          .update(users)
          .set({
            failedLoginAttempts: nextAttempts,
            lockedUntil,
            updatedAt: nowIso,
          })
          .where(eq(users.id, userRow.id));

        await logAudit(db, {
          actorUserId: userRow.id,
          actorUsername: userRow.username,
          action: shouldLock ? 'auth.lockout' : 'auth.login_failed',
          entityType: 'user',
          entityId: userRow.id,
          metadata: { attempts: nextAttempts, ip: req.ip },
        });

        if (shouldLock) {
          return res.status(423).json({
            error: {
              code: 'ACCOUNT_LOCKED',
              message: 'Too many failed attempts. Account temporarily locked for 15 minutes.',
              lockedUntil,
            },
          });
        }

        return res.status(401).json({
          error: { code: 'INVALID_CREDENTIALS', message: 'Invalid username or password' },
        });
      }

      // Successful login: reset lockout counters & create server-side session
      const rawToken = generateRawToken();
      const sessionHash = hashToken(rawToken);
      const expiresAt = new Date(now.getTime() + config.sessionTimeoutMs).toISOString();

      await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({
            failedLoginAttempts: 0,
            lockedUntil: null,
            lastLoginAt: nowIso,
            updatedAt: nowIso,
          })
          .where(eq(users.id, userRow.id));

        await tx.insert(sessions).values({
          id: sessionHash,
          userId: userRow.id,
          createdAt: nowIso,
          lastActivityAt: nowIso,
          expiresAt,
          ipAddress: req.ip ?? null,
          userAgent: req.get('user-agent') ?? null,
        });
      });

      await logAudit(db, {
        actorUserId: userRow.id,
        actorUsername: userRow.username,
        action: 'auth.login',
        entityType: 'session',
        entityId: userRow.id,
        metadata: { ip: req.ip },
      });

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

      setSessionCookie(res, rawToken);
      return res.json({
        user: {
          id: userRow.id,
          username: userRow.username,
          name: userRow.name,
          email: userRow.email,
          role: userRow.role,
          isFullView: userRow.role === 'manager' && Boolean(userRow.isFullView),
          isActive: Boolean(userRow.isActive),
          warehouseIds: whRows.map((r) => r.warehouseId),
          customerIds: custRows.map((r) => r.customerId),
        },
      });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/logout', requireAuth, async (req, res, next) => {
    try {
      if (req.sessionId) {
        await db.delete(sessions).where(eq(sessions.id, req.sessionId));
      }
      if (req.user) {
        await logAudit(db, {
          actorUserId: req.user.id,
          actorUsername: req.user.username,
          action: 'auth.logout',
          entityType: 'session',
          entityId: req.user.id,
        });
      }
      clearSessionCookie(res);
      return res.json({ ok: true });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/me', requireAuth, (req, res) => {
    return res.json({ user: req.user });
  });

  router.post('/forgot-password', resetRateLimit, async (req, res, next) => {
    try {
      const parsed = forgotSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: { code: 'VALIDATION_ERROR', message: 'Email or username is required' },
        });
      }

      const ident = parsed.data.identifier.toLowerCase();
      const [userRow] = ident.includes('@')
        ? await db.select().from(users).where(eq(users.email, ident))
        : await db.select().from(users).where(eq(users.username, ident));

      if (userRow && userRow.isActive) {
        const rawToken = generateRawToken();
        const tokenHash = hashToken(rawToken);
        const now = getNow();
        const expiresAt = new Date(now.getTime() + config.resetTokenTtlMs).toISOString();

        await db.insert(passwordResetTokens).values({
          userId: userRow.id,
          tokenHash,
          expiresAt,
          createdAt: now.toISOString(),
        });

        const resetUrl = `${config.appOrigin}/reset-password?token=${rawToken}`;
        await emailSender.send({
          to: userRow.email,
          subject: 'Lotus Inventory — Password Reset',
          text: `Hello ${userRow.name},\n\nUse the link below to reset your password (valid for 1 hour):\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
        });

        await logAudit(db, {
          actorUserId: userRow.id,
          actorUsername: userRow.username,
          action: 'auth.password_reset_requested',
          entityType: 'user',
          entityId: userRow.id,
        });
      }

      // Always return 200 to prevent leaking whether an account exists
      return res.json({
        ok: true,
        message: 'If an active account matches, a password reset link has been sent by email.',
      });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/reset-password', resetRateLimit, async (req, res, next) => {
    try {
      const parsed = resetSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message ?? 'Invalid input',
          },
        });
      }

      const tokenHash = hashToken(parsed.data.token);
      const now = getNow();
      const nowIso = now.toISOString();

      const [tokenRow] = await db
        .select()
        .from(passwordResetTokens)
        .where(and(eq(passwordResetTokens.tokenHash, tokenHash), isNull(passwordResetTokens.usedAt)));

      if (!tokenRow || new Date(tokenRow.expiresAt).getTime() <= now.getTime()) {
        return res.status(400).json({
          error: { code: 'INVALID_RESET_TOKEN', message: 'Reset link is invalid or has expired' },
        });
      }

      const [userRow] = await db.select().from(users).where(eq(users.id, tokenRow.userId));
      if (!userRow || !userRow.isActive) {
        return res.status(400).json({
          error: { code: 'INVALID_RESET_TOKEN', message: 'Account is not active' },
        });
      }

      const newHash = await bcrypt.hash(parsed.data.newPassword, 10);

      await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({
            passwordHash: newHash,
            failedLoginAttempts: 0,
            lockedUntil: null,
            updatedAt: nowIso,
          })
          .where(eq(users.id, userRow.id));

        await tx
          .update(passwordResetTokens)
          .set({ usedAt: nowIso })
          .where(eq(passwordResetTokens.id, tokenRow.id));

        // Invalidate existing sessions on password reset
        await tx.delete(sessions).where(eq(sessions.userId, userRow.id));
      });

      await logAudit(db, {
        actorUserId: userRow.id,
        actorUsername: userRow.username,
        action: 'auth.password_reset_completed',
        entityType: 'user',
        entityId: userRow.id,
      });

      return res.json({ ok: true });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
