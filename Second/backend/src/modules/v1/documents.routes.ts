import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { prisma } from '../../common/prisma.js';
import { ENV } from '../../config/env.js';
import { ApiError, authenticate, parse, requireAuthenticated, requireHodOrAdmin, requireRoles } from './errors.js';
import { writeAudit } from './scheme.js';
import type { AuthenticatedRequest } from './types.js';

const uuid = z.string().uuid();
const documentType = z.enum(['SYLLABUS', 'REPORT', 'OTHER']);
const pageSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  documentType: documentType.optional(),
  academicYear: z.string().regex(/^\d{4}-\d{4}$/).optional(),
  courseId: uuid.optional(),
  programId: uuid.optional(),
});
const uploadSchema = z.object({
  departmentId: uuid.optional(),
  programId: uuid.optional(),
  courseId: uuid.optional(),
  semesterId: uuid.optional(),
  academicYear: z.string().regex(/^\d{4}-\d{4}$/),
  documentType,
  title: z.string().trim().min(1).max(300),
}).strict();
const updateSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  documentType: documentType.optional(),
  isPublished: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0);

function safeFilename(filename: string): string {
  const cleaned = filename.replace(/[\\/]/g, '_').replace(/[\u0000-\u001f\u007f]/g, '').replace(/[^a-zA-Z0-9._ -]/g, '_').trim().replace(/^\.+/, '');
  return cleaned.slice(0, 180) || 'document';
}

async function canReadDocument(request: AuthenticatedRequest, documentId: string) {
  const document = await prisma.academicDocument.findUnique({ where: { id: documentId } });
  if (!document) throw new ApiError(404, 'NOT_FOUND', 'Document not found');
  if (request.authUser.role === 'ADMIN') return document;
  if (request.authUser.role === 'FACULTY' && request.authUser.isHod) {
    if (document.departmentId !== request.authUser.departmentId) throw new ApiError(404, 'NOT_FOUND', 'Document not found');
    return document;
  }
  if (request.authUser.role === 'FACULTY') {
    const assigned = document.courseId
      ? await prisma.courseFacultyAssignment.findFirst({ where: { facultyId: request.authUser.id, courseId: document.courseId }, select: { id: true } })
      : null;
    if (document.uploadedById !== request.authUser.id && !assigned) throw new ApiError(404, 'NOT_FOUND', 'Document not found');
    return document;
  }
  if (!document.isPublished) throw new ApiError(404, 'NOT_FOUND', 'Document not found');
  const enrollments = await prisma.studentCourseEnrollment.findMany({
    where: { studentId: request.authUser.id, academicYear: document.academicYear, ...(document.semesterId ? { semesterId: document.semesterId } : {}) },
    include: { course: { select: { departmentId: true, programId: true } } },
  });
  const visible = enrollments.some((enrollment) =>
    (!document.courseId || enrollment.courseId === document.courseId)
    && (!document.programId || enrollment.course.programId === document.programId)
    && (!document.semesterId || enrollment.semesterId === document.semesterId)
    && enrollment.course.departmentId === document.departmentId);
  if (!visible) throw new ApiError(404, 'NOT_FOUND', 'Document not found');
  return document;
}

export async function registerDocumentRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate);

  app.get('/documents', async (request) => {
    requireAuthenticated(request);
    const query = parse(pageSchema, request.query);
    const baseWhere = {
      ...(query.documentType ? { documentType: query.documentType } : {}),
      ...(query.academicYear ? { academicYear: query.academicYear } : {}),
      ...(query.courseId ? { courseId: query.courseId } : {}),
      ...(query.programId ? { programId: query.programId } : {}),
    };
    let where: import('@prisma/client').Prisma.AcademicDocumentWhereInput = baseWhere;
    if (request.authUser.role === 'FACULTY' && request.authUser.isHod) {
      if (!request.authUser.departmentId) throw new ApiError(403, 'DEPARTMENT_REQUIRED', 'The assigned HOD account is not assigned to a department');
      where = { ...baseWhere, departmentId: request.authUser.departmentId };
    } else if (request.authUser.role === 'FACULTY') {
      where = {
        ...baseWhere,
        OR: [
          { uploadedById: request.authUser.id },
          { course: { assignments: { some: { facultyId: request.authUser.id } } } },
        ],
      };
    } else if (request.authUser.role === 'STUDENT') {
      const enrollments = await prisma.studentCourseEnrollment.findMany({
        where: { studentId: request.authUser.id },
        include: { course: { select: { departmentId: true, programId: true } } },
      });
      where = {
        ...baseWhere,
        isPublished: true,
        OR: enrollments.flatMap((enrollment) => {
          const shared = { academicYear: enrollment.academicYear, departmentId: enrollment.course.departmentId };
          return [
            { ...shared, courseId: enrollment.courseId, semesterId: enrollment.semesterId },
            { ...shared, courseId: enrollment.courseId, semesterId: null },
            { ...shared, courseId: null, programId: enrollment.course.programId, semesterId: enrollment.semesterId },
            { ...shared, courseId: null, programId: enrollment.course.programId, semesterId: null },
            { ...shared, courseId: null, programId: null, semesterId: enrollment.semesterId },
            { ...shared, courseId: null, programId: null, semesterId: null },
          ];
        }),
      };
      if (!enrollments.length) return { items: [], pagination: { page: query.page, pageSize: query.pageSize, totalItems: 0, totalPages: 0 } };
    }
    const [totalItems, items] = await Promise.all([
      prisma.academicDocument.count({ where }),
      prisma.academicDocument.findMany({
        where,
        select: {
          id: true, departmentId: true, programId: true, courseId: true, semesterId: true, academicYear: true,
          documentType: true, title: true, originalName: true, mediaType: true, sizeBytes: true,
          isPublished: true, publishedAt: true, createdAt: true,
          department: { select: { code: true, name: true } },
          program: { select: { code: true, name: true } },
          course: { select: { code: true, title: true } },
          semester: { select: { semesterNumber: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return { items, pagination: { page: query.page, pageSize: query.pageSize, totalItems, totalPages: Math.ceil(totalItems / query.pageSize) } };
  });

  app.post('/documents', { preHandler: requireRoles('ADMIN', 'FACULTY') }, async (request, reply) => {
    requireAuthenticated(request);
    const input = parse(uploadSchema, request.query);
    const upload = await request.file();
    if (!upload) throw new ApiError(400, 'FILE_REQUIRED', 'A document file is required');
    const originalName = safeFilename(upload.filename);
    const extension = path.extname(originalName).toLowerCase();
    const supportedTypes: Record<string, string> = {
      '.pdf': 'application/pdf',
      '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
    if (!supportedTypes[extension] || supportedTypes[extension] !== upload.mimetype) {
      upload.file.resume();
      throw new ApiError(415, 'UNSUPPORTED_FILE_TYPE', 'Only valid PDF or DOCX files are accepted');
    }
    const buffer = await upload.toBuffer();
    const signatureValid = extension === '.pdf'
      ? buffer.subarray(0, 5).toString('ascii') === '%PDF-'
      : buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    if (!signatureValid) throw new ApiError(415, 'UNSUPPORTED_FILE_TYPE', 'File content does not match the declared type');

    let departmentId = input.departmentId;
    let programId = input.programId;
    const isDepartmentHod = request.authUser.role === 'FACULTY' && request.authUser.isHod;
    if (isDepartmentHod) {
      departmentId = request.authUser.departmentId ?? undefined;
      if (!departmentId) throw new ApiError(403, 'DEPARTMENT_REQUIRED', 'The assigned HOD account is not assigned to a department');
    } else if (request.authUser.role === 'FACULTY') {
      if (!input.courseId) throw new ApiError(422, 'COURSE_REQUIRED', 'Faculty documents must be linked to an assigned course');
      const assignment = await prisma.courseFacultyAssignment.findFirst({
        where: {
          facultyId: request.authUser.id,
          courseId: input.courseId,
          academicYear: input.academicYear,
          ...(input.semesterId ? { semesterId: input.semesterId } : {}),
        },
        include: { course: { select: { departmentId: true, programId: true } } },
      });
      if (!assignment) throw new ApiError(404, 'NOT_FOUND', 'Assigned course not found');
      if (input.programId && input.programId !== assignment.course.programId) {
        throw new ApiError(404, 'NOT_FOUND', 'Document program not found');
      }
      departmentId = assignment.course.departmentId;
      programId = assignment.course.programId;
    }
    if (!departmentId) throw new ApiError(422, 'DEPARTMENT_REQUIRED', 'Document department is required');
    if (input.courseId) {
      const course = await prisma.course.findFirst({ where: { id: input.courseId, departmentId }, select: { id: true, programId: true } });
      if (!course || (programId && course.programId !== programId)) throw new ApiError(404, 'NOT_FOUND', 'Document course not found');
      programId = course.programId;
    }
    if (programId && !(await prisma.program.findFirst({ where: { id: programId, departmentId }, select: { id: true } }))) {
      throw new ApiError(404, 'NOT_FOUND', 'Document program not found');
    }
    if (input.semesterId && !(await prisma.semester.findFirst({
      where: { id: input.semesterId, academicYear: input.academicYear },
      select: { id: true },
    }))) throw new ApiError(404, 'NOT_FOUND', 'Document semester not found');

    const directory = path.join(ENV.UPLOAD_DIR, 'academic-documents');
    await mkdir(directory, { recursive: true });
    const storageName = randomUUID();
    const destination = path.join(directory, storageName);
    await writeFile(destination, buffer, { flag: 'wx' });
    try {
      const document = await prisma.$transaction(async (tx) => {
        const created = await tx.academicDocument.create({
          data: {
            departmentId,
            programId: programId ?? null,
            courseId: input.courseId ?? null,
            semesterId: input.semesterId ?? null,
            academicYear: input.academicYear,
            documentType: input.documentType,
            title: input.title,
            originalName,
            storageName,
            mediaType: upload.mimetype,
            sizeBytes: buffer.byteLength,
            uploadedById: request.authUser.id,
            isPublished: request.authUser.role === 'ADMIN' || isDepartmentHod,
            publishedById: request.authUser.role === 'ADMIN' || isDepartmentHod ? request.authUser.id : null,
            publishedAt: request.authUser.role === 'ADMIN' || isDepartmentHod ? new Date() : null,
          },
        });
        await writeAudit(tx, request, 'DOCUMENT_UPLOADED', 'ACADEMIC_DOCUMENT', created.id, undefined, { title: created.title, documentType: created.documentType });
        return created;
      });
      return reply.status(201).send({ document: {
        id: document.id, title: document.title, documentType: document.documentType, originalName: document.originalName,
        isPublished: document.isPublished, createdAt: document.createdAt,
      } });
    } catch (error) {
      await unlink(destination).catch((cleanupError: NodeJS.ErrnoException) => {
        if (cleanupError.code !== 'ENOENT') request.log.error({ err: cleanupError }, 'Failed to remove staged academic document');
      });
      throw error;
    }
  });

  app.patch('/documents/:documentId', { preHandler: requireHodOrAdmin }, async (request) => {
    requireAuthenticated(request);
    const id = parse(uuid, (request.params as { documentId?: unknown }).documentId);
    const input = parse(updateSchema, request.body);
    const before = await canReadDocument(request, id);
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.academicDocument.update({
        where: { id },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.documentType !== undefined ? { documentType: input.documentType } : {}),
          ...(input.isPublished !== undefined ? {
            isPublished: input.isPublished,
            publishedById: input.isPublished ? request.authUser.id : null,
            publishedAt: input.isPublished ? new Date() : null,
          } : {}),
        },
      });
      await writeAudit(tx, request, 'DOCUMENT_UPDATED', 'ACADEMIC_DOCUMENT', id, before, row);
      return row;
    });
    return { document: updated };
  });

  app.delete('/documents/:documentId', { preHandler: requireHodOrAdmin }, async (request) => {
    requireAuthenticated(request);
    const id = parse(uuid, (request.params as { documentId?: unknown }).documentId);
    const document = await canReadDocument(request, id);
    await prisma.$transaction(async (tx) => {
      await tx.academicDocument.delete({ where: { id } });
      await writeAudit(tx, request, 'DOCUMENT_DELETED', 'ACADEMIC_DOCUMENT', id, document);
    });
    await unlink(path.join(ENV.UPLOAD_DIR, 'academic-documents', document.storageName)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
    });
    return { message: 'Document deleted' };
  });

  app.get('/documents/:documentId/download', async (request, reply) => {
    requireAuthenticated(request);
    const id = parse(uuid, (request.params as { documentId?: unknown }).documentId);
    const document = await canReadDocument(request, id);
    const file = await readFile(path.join(ENV.UPLOAD_DIR, 'academic-documents', document.storageName));
    return reply
      .header('content-type', document.mediaType)
      .header('content-disposition', `attachment; filename="${document.originalName.replace(/["\\\r\n]/g, '_')}"`)
      .send(file);
  });
}
