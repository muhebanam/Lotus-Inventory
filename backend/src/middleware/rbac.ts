import type { Request, Response, NextFunction } from 'express';

/**
 * Only full Admin users (never Manager, never Full-view Manager, never View-only Admin).
 */
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Authentication required' } });
  }
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Admin access required' } });
  }
  return next();
}

/**
 * Admin or View-only Admin (e.g. viewing the user list with permissions).
 */
export function requireAdminOrViewOnly(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Authentication required' } });
  }
  if (req.user.role !== 'admin' && req.user.role !== 'view_only_admin') {
    return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Admin or view-only admin access required' } });
  }
  return next();
}

/**
 * Blocks view-only admins from any mutating action.
 */
export function requireWriteAccess(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Authentication required' } });
  }
  if (req.user.role === 'view_only_admin') {
    return res.status(403).json({ error: { code: 'READ_ONLY', message: 'View-only admin cannot modify data' } });
  }
  return next();
}
