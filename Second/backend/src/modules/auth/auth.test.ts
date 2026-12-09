import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../../app.js';
import { prisma } from '../../common/prisma.js';

describe('Auth & Role Guards Module', () => {
  let adminToken: string;
  let facultyToken: string;

  beforeAll(async () => {
    // Clear test users
    await prisma.user.deleteMany({
      where: { email: { in: ['test.admin@evalportal.edu', 'test.faculty@evalportal.edu'] } },
    });

    const hashAdmin = await bcrypt.hash('Password@123', 10);
    const hashFaculty = await bcrypt.hash('Password@123', 10);

    await prisma.user.create({
      data: {
        email: 'test.admin@evalportal.edu',
        passwordHash: hashAdmin,
        fullName: 'Test Admin',
        role: 'ADMIN',
      },
    });

    await prisma.user.create({
      data: {
        email: 'test.faculty@evalportal.edu',
        passwordHash: hashFaculty,
        fullName: 'Test Faculty',
        role: 'FACULTY',
      },
    });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: ['test.admin@evalportal.edu', 'test.faculty@evalportal.edu'] } },
    });
  });

  it('should successfully log in with correct credentials', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'test.admin@evalportal.edu', password: 'Password@123' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('token');
    expect(res.body.data.user.role).toBe('ADMIN');

    adminToken = res.body.data.token;
  });

  it('should reject login with wrong password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'test.admin@evalportal.edu', password: 'WrongPassword' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.message).toContain('Invalid email or password');
  });

  it('should reject login with non-existent email', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nonexistent@evalportal.edu', password: 'Password@123' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('should fetch own profile using valid bearer token', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe('test.admin@evalportal.edu');
    expect(res.body.data.role).toBe('ADMIN');
  });

  it('should block unauthenticated access to protected routes', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  it('should allow Admin to list users', async () => {
    const res = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
  });

  it('should block Faculty from accessing Admin-only users list (Role Guard 403)', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'test.faculty@evalportal.edu', password: 'Password@123' });

    facultyToken = loginRes.body.data.token;

    const res = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${facultyToken}`);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.message).toContain('Access denied');
  });
});
