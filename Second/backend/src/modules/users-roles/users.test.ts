import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../../app.js';
import { prisma } from '../../common/prisma.js';

describe('Users & Roles Management Module', () => {
  let adminToken: string;
  let testUserId: string;

  beforeAll(async () => {
    // Setup admin user
    await prisma.user.deleteMany({
      where: { email: { in: ['admin.manage@evalportal.edu', 'created.faculty@evalportal.edu'] } },
    });

    const hash = await bcrypt.hash('Password@123', 10);
    const admin = await prisma.user.create({
      data: {
        email: 'admin.manage@evalportal.edu',
        passwordHash: hash,
        fullName: 'Admin Manage',
        role: 'ADMIN',
      },
    });

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin.manage@evalportal.edu', password: 'Password@123' });

    adminToken = loginRes.body.data.token;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: ['admin.manage@evalportal.edu', 'created.faculty@evalportal.edu'] } },
    });
  });

  it('should allow admin to create a new faculty user', async () => {
    const res = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: 'created.faculty@evalportal.edu',
        password: 'Password@123',
        fullName: 'Prof. Created Faculty',
        role: 'FACULTY',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.email).toBe('created.faculty@evalportal.edu');
    expect(res.body.data.role).toBe('FACULTY');

    testUserId = res.body.data.id;
  });

  it('should prevent creating duplicate email', async () => {
    const res = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: 'created.faculty@evalportal.edu',
        password: 'Password@123',
        fullName: 'Duplicate',
        role: 'FACULTY',
      });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
  });

  it('should update user information', async () => {
    const res = await request(app)
      .put(`/api/users/${testUserId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Prof. Updated Faculty',
      });

    expect(res.status).toBe(200);
    expect(res.body.data.fullName).toBe('Prof. Updated Faculty');
  });

  it('should list faculty members via /api/users/faculty', async () => {
    const res = await request(app)
      .get('/api/users/faculty')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.some((f: any) => f.email === 'created.faculty@evalportal.edu')).toBe(true);
  });

  it('should soft delete user', async () => {
    const res = await request(app)
      .delete(`/api/users/${testUserId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);

    // Verify user cannot log in anymore
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'created.faculty@evalportal.edu', password: 'Password@123' });

    expect(loginRes.status).toBe(401);
  });
});
