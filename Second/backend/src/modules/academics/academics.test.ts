import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../../app.js';
import { prisma } from '../../common/prisma.js';

describe('Academics Management Module', () => {
  let adminToken: string;
  let facultyToken: string;
  let deptId: string;
  let programId: string;
  let semId: string;
  let courseId: string;
  let facultyId: string;

  beforeAll(async () => {
    // Setup test admin & faculty
    const pass = await bcrypt.hash('Password@123', 10);

    const admin = await prisma.user.create({
      data: {
        email: 'acad.admin@evalportal.edu',
        passwordHash: pass,
        fullName: 'Academic Admin',
        role: 'ADMIN',
      },
    });

    const faculty = await prisma.user.create({
      data: {
        email: 'acad.faculty@evalportal.edu',
        passwordHash: pass,
        fullName: 'Academic Faculty',
        role: 'FACULTY',
      },
    });
    facultyId = faculty.id;

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'acad.admin@evalportal.edu', password: 'Password@123' });
    adminToken = adminLogin.body.data.token;

    const facultyLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'acad.faculty@evalportal.edu', password: 'Password@123' });
    facultyToken = facultyLogin.body.data.token;
  });

  afterAll(async () => {
    await prisma.courseFacultyAssignment.deleteMany({
      where: { faculty: { email: 'acad.faculty@evalportal.edu' } },
    });
    await prisma.course.deleteMany({
      where: { code: 'TEST101' },
    });
    await prisma.program.deleteMany({
      where: { code: 'TEST-PROG' },
    });
    await prisma.semester.deleteMany({
      where: { academicYear: '2029-2030' },
    });
    await prisma.department.deleteMany({
      where: { code: 'TEST-DEPT' },
    });
    await prisma.user.deleteMany({
      where: { email: { in: ['acad.admin@evalportal.edu', 'acad.faculty@evalportal.edu'] } },
    });
  });

  it('should allow Admin to create a department', async () => {
    const res = await request(app)
      .post('/api/academics/departments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Test Engineering Department',
        code: 'TEST-DEPT',
      });

    expect(res.status).toBe(201);
    expect(res.body.data.code).toBe('TEST-DEPT');
    deptId = res.body.data.id;
  });

  it('should allow Admin to create a program', async () => {
    const res = await request(app)
      .post('/api/academics/programs')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Test B.Tech Program',
        code: 'TEST-PROG',
        degreeLevel: 'UG',
        departmentId: deptId,
      });

    expect(res.status).toBe(201);
    programId = res.body.data.id;
  });

  it('should allow Admin to create a semester', async () => {
    const res = await request(app)
      .post('/api/academics/semesters')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        academicYear: '2029-2030',
        semesterNumber: 1,
        term: 'ODD',
        isActive: true,
      });

    expect(res.status).toBe(201);
    semId = res.body.data.id;
  });

  it('should allow Admin to create a course', async () => {
    const res = await request(app)
      .post('/api/academics/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'TEST101',
        title: 'Introduction to Testing Systems',
        departmentId: deptId,
        programId: programId,
        semesterNumber: 1,
        courseType: 'CORE',
        lectureHours: 3,
        tutorialHours: 0,
        practicalHours: 0,
        credits: 3,
        totalTeachingHours: 40,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.code).toBe('TEST101');
    courseId = res.body.data.id;
  });

  it('should block non-admin from creating courses (403)', async () => {
    const res = await request(app)
      .post('/api/academics/courses')
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({
        code: 'TEST102',
        title: 'Unauthorized Course',
        departmentId: deptId,
        programId: programId,
        semesterNumber: 1,
        courseType: 'CORE',
      });

    expect(res.status).toBe(403);
  });

  it('should allow Admin to assign course to faculty', async () => {
    const res = await request(app)
      .post('/api/academics/assign-course')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        courseId,
        facultyId,
        semesterId: semId,
        academicYear: '2029-2030',
      });

    expect(res.status).toBe(201);
  });

  it('should return the course department for a faculty assignment', async () => {
    const res = await request(app)
      .get('/api/v1/faculty/assignments')
      .set('Authorization', `Bearer ${facultyToken}`);

    expect(res.status).toBe(200);
    expect(res.body.items).toContainEqual(expect.objectContaining({
      code: 'TEST101',
      department: { code: 'TEST-DEPT', name: 'Test Engineering Department' },
    }));
  });

  it('should allow faculty to retrieve their assigned courses', async () => {
    const res = await request(app)
      .get('/api/academics/my-courses')
      .set('Authorization', `Bearer ${facultyToken}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.some((a: any) => a.course.code === 'TEST101')).toBe(true);
  });
});
