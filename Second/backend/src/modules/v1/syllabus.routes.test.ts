import Fastify from 'fastify';
import type { FastifyRequest } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../../common/prisma.js';
import { registerSyllabusRoutes, persistSyllabusExtraction, type SyllabusAssignment } from './syllabus.routes.js';

vi.mock('pdf-parse', () => ({ default: async () => ({ text: '' }) }));
vi.mock('mammoth', () => ({ default: { extractRawText: async () => ({ value: '' }) } }));
vi.mock('./errors.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./errors.js')>();
  return {
    ...actual,
    authenticate: async (request: FastifyRequest) => {
      Object.assign(request, {
        authUser: { id: 'faculty-a', email: 'faculty@example.test', fullName: 'Faculty A', role: 'FACULTY', departmentId: 'dept-a' },
        authTokenId: 'test-token',
        authTokenExpiresAt: new Date(Date.now() + 60_000),
      });
    },
    requireRoles: () => async () => {},
    requireAuthenticated: () => {},
  };
});

const assignment: SyllabusAssignment = {
  id: '11111111-1111-4111-8111-111111111111',
  courseId: '22222222-2222-4222-8222-222222222222',
  academicYear: '2026-2027',
  semesterId: '33333333-3333-4333-8333-333333333333',
  semester: { semesterNumber: 5 },
  course: {
    id: '22222222-2222-4222-8222-222222222222',
    code: 'CS501',
    title: 'Distributed Systems',
    programId: '44444444-4444-4444-8444-444444444444',
    semesterNumber: 5,
  },
};

const parsedSyllabus = {
  subjectCode: 'CS501',
  subjectTitle: 'Distributed Systems',
  objectives: ['Design resilient distributed applications'],
  courseOutcomes: [{
    code: 'CO1',
    description: 'Build scalable applications',
    source: 'DOCUMENT' as const,
    official: false as const,
  }],
  units: [{
    number: 1,
    title: 'Distributed architecture',
    topics: [{ title: 'Consensus', subtopics: ['Leader election'] }],
  }],
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('syllabus persistence and subject lookup', () => {
  it('stores extraction JSON against the exact subject, semester, and academic year', async () => {
    const update = vi.spyOn(prisma.academicDocument, 'updateMany').mockResolvedValue({ count: 1 });

    await persistSyllabusExtraction('55555555-5555-4555-8555-555555555555', assignment, parsedSyllabus);

    expect(update).toHaveBeenCalledWith({
      where: {
        id: '55555555-5555-4555-8555-555555555555',
        courseId: assignment.courseId,
        semesterId: assignment.semesterId,
        academicYear: assignment.academicYear,
        documentType: 'SYLLABUS',
      },
      data: { extractedSyllabus: JSON.stringify(parsedSyllabus) },
    });
  });

  it('returns persisted syllabus, live PO definitions, and approved mappings for only the assigned course', async () => {
    vi.spyOn(prisma.courseFacultyAssignment, 'findFirst').mockResolvedValue(assignment as never);
    vi.spyOn(prisma.academicDocument, 'findMany').mockResolvedValue([{
      id: '55555555-5555-4555-8555-555555555555',
      semesterId: assignment.semesterId,
      originalName: 'cs501-syllabus.docx',
      storageName: 'stored-file',
      mediaType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      extractedSyllabus: JSON.stringify(parsedSyllabus),
    }] as never);
    vi.spyOn(prisma.programOutcome, 'findMany').mockResolvedValue([{
      id: '66666666-6666-4666-8666-666666666666',
      code: 'PO1',
      description: 'Design scalable systems',
      outcomeType: 'PO',
    }] as never);
    vi.spyOn(prisma.teachingScheme, 'findFirst').mockResolvedValue({
      coPoMappings: [{
        correlation: 3,
        courseOutcome: { code: 'CO1' },
        programOutcome: { id: '66666666-6666-4666-8666-666666666666', code: 'PO1' },
      }],
    } as never);
    const update = vi.spyOn(prisma.academicDocument, 'updateMany');

    const app = Fastify();
    await app.register(registerSyllabusRoutes);
    await app.ready();
    try {
      const response = await app.inject({
        method: 'GET',
        url: `/syllabus/latest?assignmentId=${assignment.id}`,
      });
      const body = JSON.parse(response.body) as { syllabus: Record<string, unknown> };
      expect(response.statusCode).toBe(200);
      expect(body.syllabus).toMatchObject({
        syllabusDocumentId: '55555555-5555-4555-8555-555555555555',
        course: { id: assignment.courseId, code: 'CS501' },
        courseCodeMatchesAssignment: true,
        programOutcomes: [{ code: 'PO1', description: 'Design scalable systems' }],
        approvedMappings: [{ courseOutcomeCode: 'CO1', programOutcomeCode: 'PO1', correlation: 3, source: 'APPROVED_SCHEME' }],
        suggestedMappings: [{ courseOutcomeCode: 'CO1', programOutcomeCode: 'PO1' }],
      });
      expect(prisma.academicDocument.findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({
          courseId: assignment.courseId,
          academicYear: assignment.academicYear,
          OR: [{ semesterId: assignment.semesterId }, { semesterId: null }],
        }),
      }));
      expect(update).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });

  it('does not return another subject syllabus when the selected course has no document', async () => {
    const subjectBAssignment: SyllabusAssignment = {
      ...assignment,
      id: '77777777-7777-4777-8777-777777777777',
      courseId: '88888888-8888-4888-8888-888888888888',
      course: {
        ...assignment.course,
        id: '88888888-8888-4888-8888-888888888888',
        code: 'CS502',
        title: 'Operating Systems',
      },
    };
    vi.spyOn(prisma.courseFacultyAssignment, 'findFirst').mockResolvedValue(subjectBAssignment as never);
    vi.spyOn(prisma.academicDocument, 'findMany').mockResolvedValue([]);

    const app = Fastify();
    await app.register(registerSyllabusRoutes);
    await app.ready();
    try {
      const response = await app.inject({
        method: 'GET',
        url: `/syllabus/latest?assignmentId=${subjectBAssignment.id}`,
      });
      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body)).toEqual({ syllabus: null });
      expect(prisma.academicDocument.findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({ courseId: subjectBAssignment.courseId }),
      }));
    } finally {
      await app.close();
    }
  });
});
