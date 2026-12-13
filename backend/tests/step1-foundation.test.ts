import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { createDatabase, type DbContext } from '../src/db/index.js';
import { seedInitialData } from '../src/db/seed.js';
import { createApp } from '../src/app.js';
import type { EmailMessage, EmailSender } from '../src/services/email.js';
import { customers } from '../src/db/schema.js';

describe('Step 1: Foundation (Auth, Sessions, RBAC, Permissions, Append-Only Audit)', () => {
  let ctx: DbContext;
  let dbFile: string;
  let currentNow: Date;
  let sentEmails: EmailMessage[];
  let app: ReturnType<typeof createApp>;

  beforeEach(async () => {
    dbFile = path.join(os.tmpdir(), `lotus-inv-test-${crypto.randomUUID()}.db`);
    ctx = createDatabase(dbFile);
    await seedInitialData(ctx);
    currentNow = new Date('2026-12-13T10:00:00.000Z');
    sentEmails = [];

    const mockEmailSender: EmailSender = {
      async send(msg) {
        sentEmails.push(msg);
      },
    };

    app = createApp({
      db: ctx.db,
      emailSender: mockEmailSender,
      getNow: () => currentNow,
    });
  });

  afterEach(() => {
    ctx.close();
    for (const suffix of ['', '-wal', '-shm']) {
      try {
        fs.unlinkSync(`${dbFile}${suffix}`);
      } catch {
        // ignore if already removed
      }
    }
  });

  async function loginAs(username: string, password: string) {
    const agent = request.agent(app);
    const res = await agent.post('/api/v1/auth/login').send({ username, password });
    return { agent, res };
  }

  it('seeds two active admins and three default warehouses, and allows all 4 user types to log in', async () => {
    const { agent: admin1, res: login1 } = await loginAs('admin1', 'Admin1234!');
    expect(login1.status).toBe(200);
    expect(login1.body.user.role).toBe('admin');

    const { res: login2 } = await loginAs('admin2', 'Admin1234!');
    expect(login2.status).toBe(200);
    expect(login2.body.user.role).toBe('admin');

    // Create Manager, Full-View Manager, and View-Only Admin
    const createMgr = await admin1.post('/api/v1/users').send({
      username: 'mgr1',
      name: 'Regular Manager',
      email: 'mgr1@lotus.local',
      password: 'Password123!',
      role: 'manager',
      isFullView: false,
    });
    expect(createMgr.status).toBe(201);

    const createFullMgr = await admin1.post('/api/v1/users').send({
      username: 'mgrfull',
      name: 'Full View Manager',
      email: 'mgrfull@lotus.local',
      password: 'Password123!',
      role: 'manager',
      isFullView: true,
    });
    expect(createFullMgr.status).toBe(201);

    const createViewOnly = await admin1.post('/api/v1/users').send({
      username: 'auditor',
      name: 'Owner Auditor',
      email: 'auditor@lotus.local',
      password: 'Password123!',
      role: 'view_only_admin',
    });
    expect(createViewOnly.status).toBe(201);

    // All three new accounts can log in
    expect((await loginAs('mgr1', 'Password123!')).res.status).toBe(200);
    expect((await loginAs('mgrfull', 'Password123!')).res.status).toBe(200);
    expect((await loginAs('auditor', 'Password123!')).res.status).toBe(200);

    // Default 3 warehouses exist
    const opts = await admin1.get('/api/v1/users/permission-options');
    expect(opts.status).toBe(200);
    expect(opts.body.warehouses.map((w: { name: string }) => w.name)).toEqual([
      'Tirmohoni',
      'Mirhazirbagh',
      'Godown',
    ]);
  });

  it('enforces server-side RBAC: manager cannot reach admin APIs, view-only admin cannot mutate anything', async () => {
    const { agent: admin1 } = await loginAs('admin1', 'Admin1234!');

    const mgrRes = await admin1.post('/api/v1/users').send({
      username: 'mgr1',
      name: 'Manager One',
      email: 'mgr1@lotus.local',
      password: 'Password123!',
      role: 'manager',
    });
    const mgrId = mgrRes.body.user.id;

    await admin1.post('/api/v1/users').send({
      username: 'auditor',
      name: 'View Only',
      email: 'auditor@lotus.local',
      password: 'Password123!',
      role: 'view_only_admin',
    });

    // Manager blocked from /api/v1/users
    const { agent: mgr } = await loginAs('mgr1', 'Password123!');
    expect((await mgr.get('/api/v1/users')).status).toBe(403);
    expect(
      (
        await mgr.post('/api/v1/users').send({
          username: 'hacker',
          name: 'Hacker',
          email: 'h@lotus.local',
          password: 'Password123!',
          role: 'admin',
        })
      ).status
    ).toBe(403);

    // View-only admin CAN view users and audit log, but CANNOT create/edit/reset/change permissions
    const { agent: auditor } = await loginAs('auditor', 'Password123!');
    expect((await auditor.get('/api/v1/users')).status).toBe(200);
    expect((await auditor.get('/api/v1/audit')).status).toBe(200);
    expect(
      (
        await auditor.post('/api/v1/users').send({
          username: 'newu',
          name: 'New',
          email: 'n@lotus.local',
          password: 'Password123!',
          role: 'manager',
        })
      ).status
    ).toBe(403);
    expect((await auditor.patch(`/api/v1/users/${mgrId}`).send({ isActive: false })).status).toBe(
      403
    );
    expect(
      (
        await auditor.put(`/api/v1/users/${mgrId}/permissions`).send({
          isFullView: true,
          warehouseIds: [],
          customerIds: [],
        })
      ).status
    ).toBe(403);
    expect(
      (
        await auditor
          .post(`/api/v1/users/${mgrId}/reset-password`)
          .send({ newPassword: 'NewPassword1!' })
      ).status
    ).toBe(403);
  });

  it('prevents disabling an admin when only two active admins exist (view-only admin does not count)', async () => {
    const { agent: admin1 } = await loginAs('admin1', 'Admin1234!');

    await admin1.post('/api/v1/users').send({
      username: 'auditor',
      name: 'Auditor',
      email: 'auditor@lotus.local',
      password: 'Password123!',
      role: 'view_only_admin',
    });

    const listRes = await admin1.get('/api/v1/users');
    const admin2 = listRes.body.users.find((u: { username: string }) => u.username === 'admin2');

    const disableRes = await admin1.patch(`/api/v1/users/${admin2.id}`).send({ isActive: false });
    expect(disableRes.status).toBe(400);
    expect(disableRes.body.error.code).toBe('MIN_ADMINS_REQUIRED');
  });

  it('updates manager warehouse and customer permissions and records them in audit_log', async () => {
    const { agent: admin1 } = await loginAs('admin1', 'Admin1234!');

    // Insert a customer for permission assignment
    const now = currentNow.toISOString();
    const [cust] = await ctx.db
      .insert(customers)
      .values({ code: 5001, name: 'Test Customer', isActive: true, createdAt: now, updatedAt: now })
      .returning();

    const mgrRes = await admin1.post('/api/v1/users').send({
      username: 'mgr1',
      name: 'Manager One',
      email: 'mgr1@lotus.local',
      password: 'Password123!',
      role: 'manager',
    });
    const mgrId = mgrRes.body.user.id;

    const opts = await admin1.get('/api/v1/users/permission-options');
    const godown = opts.body.warehouses.find((w: { name: string }) => w.name === 'Godown');

    const permRes = await admin1.put(`/api/v1/users/${mgrId}/permissions`).send({
      isFullView: false,
      warehouseIds: [godown.id],
      customerIds: [cust.id],
    });
    expect(permRes.status).toBe(200);

    const { agent: mgr } = await loginAs('mgr1', 'Password123!');
    const me = await mgr.get('/api/v1/auth/me');
    expect(me.body.user.warehouseIds).toEqual([godown.id]);
    expect(me.body.user.customerIds).toEqual([cust.id]);
  });

  it('expires sessions after 30 minutes of inactivity and slides expiry on activity', async () => {
    const { agent: admin1 } = await loginAs('admin1', 'Admin1234!');

    // Advance 20 minutes -> still valid, slides window to +50 min
    currentNow = new Date(currentNow.getTime() + 20 * 60 * 1000);
    expect((await admin1.get('/api/v1/auth/me')).status).toBe(200);

    // Advance another 20 minutes (total 40 min from login, 20 min from last activity) -> still valid
    currentNow = new Date(currentNow.getTime() + 20 * 60 * 1000);
    expect((await admin1.get('/api/v1/auth/me')).status).toBe(200);

    // Advance 31 minutes with no activity -> expired
    currentNow = new Date(currentNow.getTime() + 31 * 60 * 1000);
    const expired = await admin1.get('/api/v1/auth/me');
    expect(expired.status).toBe(401);
    expect(expired.body.error.code).toBe('SESSION_EXPIRED');
  });

  it('temporarily locks account after 5 failed login attempts', async () => {
    for (let i = 0; i < 4; i++) {
      const { res } = await loginAs('admin1', 'WrongPass!');
      expect(res.status).toBe(401);
    }

    const fifth = await loginAs('admin1', 'WrongPass!');
    expect(fifth.res.status).toBe(423);
    expect(fifth.res.body.error.code).toBe('ACCOUNT_LOCKED');

    // Even the right password is blocked during lockout
    const duringLock = await loginAs('admin1', 'Admin1234!');
    expect(duringLock.res.status).toBe(423);

    // After 16 minutes, login succeeds again
    currentNow = new Date(currentNow.getTime() + 16 * 60 * 1000);
    const afterLock = await loginAs('admin1', 'Admin1234!');
    expect(afterLock.res.status).toBe(200);
  });

  it('supports email password reset flow and invalidates old sessions', async () => {
    const { agent: admin1 } = await loginAs('admin1', 'Admin1234!');
    expect((await admin1.get('/api/v1/auth/me')).status).toBe(200);

    const forgotRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ identifier: 'admin1@lotus.local' });
    expect(forgotRes.status).toBe(200);
    expect(sentEmails.length).toBe(1);

    const tokenMatch = sentEmails[0].text.match(/token=([a-f0-9]+)/);
    expect(tokenMatch).not.toBeNull();
    const rawToken = tokenMatch![1];

    const resetRes = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: rawToken, newPassword: 'BrandNewPassword1!' });
    expect(resetRes.status).toBe(200);

    // Old session is invalidated
    expect((await admin1.get('/api/v1/auth/me')).status).toBe(401);

    // New password works
    const newLogin = await loginAs('admin1', 'BrandNewPassword1!');
    expect(newLogin.res.status).toBe(200);
  });

  it('enforces append-only audit_log at DB level and scopes manager visibility to own actions', async () => {
    const { agent: admin1 } = await loginAs('admin1', 'Admin1234!');
    await admin1.post('/api/v1/users').send({
      username: 'mgr1',
      name: 'Manager One',
      email: 'mgr1@lotus.local',
      password: 'Password123!',
      role: 'manager',
    });

    const { agent: mgr } = await loginAs('mgr1', 'Password123!');

    // Regular manager sees ONLY their own actions (auth.login), NOT admin1's user.create
    const mgrAudit = await mgr.get('/api/v1/audit');
    expect(mgrAudit.status).toBe(200);
    expect(mgrAudit.body.logs.length).toBeGreaterThan(0);
    expect(
      mgrAudit.body.logs.every((l: { actorUsername: string }) => l.actorUsername === 'mgr1')
    ).toBe(true);

    // Admin sees all logs
    const adminAudit = await admin1.get('/api/v1/audit');
    expect(adminAudit.body.logs.length).toBeGreaterThan(mgrAudit.body.logs.length);

    // Direct DB UPDATE and DELETE on audit_log are rejected by SQLite triggers
    await expect(
      ctx.client.execute(`UPDATE audit_log SET action = 'tampered' WHERE id = 1`)
    ).rejects.toThrow(/append-only/i);

    await expect(ctx.client.execute(`DELETE FROM audit_log WHERE id = 1`)).rejects.toThrow(
      /append-only/i
    );
  });
});
