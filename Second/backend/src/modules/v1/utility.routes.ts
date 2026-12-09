import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import { prisma } from '../../common/prisma.js';
import { ApiError, authenticate, parse, requireAuthenticated, requireDepartmentHod, requireRoles } from './errors.js';
import { idSchema, presentScheme } from './scheme.js';
import type { AuthenticatedRequest } from './types.js';

const pageSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  unreadOnly: z.coerce.boolean().default(false),
});

function pageResult<T>(items: T[], totalItems: number, page: number, pageSize: number) {
  return {
    items,
    pagination: { page, pageSize, totalItems, totalPages: Math.ceil(totalItems / pageSize) },
  };
}

function pendingWhere(request: AuthenticatedRequest) {
  return {
    deletedAt: null,
    course: { departmentId: request.authUser.departmentId ?? '__no_department__' },
    status: { in: ['SUBMITTED', 'UNDER_REVIEW'] },
  };
}

export async function registerUtilityRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate);

  app.get('/dashboards/faculty', { preHandler: requireRoles('FACULTY') }, async (request) => {
    requireAuthenticated(request);
    const statuses = ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'RETURNED_FOR_CORRECTION'] as const;
    const counts = await prisma.teachingScheme.groupBy({
      by: ['status'],
      where: { facultyId: request.authUser.id, deletedAt: null },
      _count: { _all: true },
    });
    const countMap = Object.fromEntries(statuses.map((status) => [status, 0])) as Record<typeof statuses[number], number>;
    for (const row of counts) {
      if (statuses.includes(row.status as typeof statuses[number])) countMap[row.status as typeof statuses[number]] = row._count._all;
    }
    const recent = await prisma.teachingScheme.findMany({
      where: { facultyId: request.authUser.id, deletedAt: null },
      include: {
        faculty: true,
        course: { include: { program: true, department: true } },
        semester: true,
        approvedBy: true,
        assignment: true,
        courseOutcomes: true,
        units: { include: { topics: { include: { courseOutcomeLinks: true } } } },
        teachingMethodologies: { orderBy: { orderIndex: 'asc' } },
        assessmentPlan: { include: { courseOutcomeLinks: true, subcomponents: { orderBy: { createdAt: 'asc' } } } },
        practicalExperiments: { include: { courseOutcomeLinks: true } },
        bloomDistribution: true,
        learningResources: true,
        coPoMappings: { include: { courseOutcome: true, programOutcome: true } },
        attachment: true,
        signatures: { include: { signer: true }, orderBy: { signedAt: 'asc' } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 8,
    });
    return { counts: countMap, recentSchemes: recent.map((scheme) => presentScheme(scheme as Awaited<ReturnType<typeof import('./scheme.js').getScopedScheme>>)) };
  });

  app.get('/dashboards/hod', { preHandler: requireDepartmentHod }, async (request) => {
    requireAuthenticated(request);
    const query = parse(z.object({
      academicYear: z.string().regex(/^\d{4}-\d{4}$/).optional(),
      semester: z.coerce.number().int().positive().optional(),
    }), request.query);
    const departmentId = request.authUser.departmentId!;
    const where = {
      deletedAt: null,
      course: { departmentId },
      ...(query.academicYear ? { academicYear: query.academicYear } : {}),
      ...(query.semester ? { semester: { semesterNumber: query.semester } } : {}),
    };
    const counts = await prisma.teachingScheme.groupBy({
      by: ['status'],
      where,
      _count: { _all: true },
    });
    const statuses = ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'RETURNED_FOR_CORRECTION'] as const;
    const countMap = Object.fromEntries(statuses.map((status) => [status, 0])) as Record<typeof statuses[number], number>;
    for (const row of counts) {
      if (statuses.includes(row.status as typeof statuses[number])) countMap[row.status as typeof statuses[number]] = row._count._all;
    }
    const [facultyPending, pending] = await Promise.all([
      prisma.teachingScheme.groupBy({
        by: ['facultyId'],
        where: { ...pendingWhere(request), ...(query.academicYear ? { academicYear: query.academicYear } : {}), ...(query.semester ? { semester: { semesterNumber: query.semester } } : {}) },
        _count: { _all: true },
      }),
      prisma.teachingScheme.findMany({
        where: { ...pendingWhere(request), ...(query.academicYear ? { academicYear: query.academicYear } : {}), ...(query.semester ? { semester: { semesterNumber: query.semester } } : {}) },
        include: {
          faculty: true,
          course: { include: { program: true, department: true } },
          semester: true,
          approvedBy: true,
          assignment: true,
          courseOutcomes: true,
          units: { include: { topics: { include: { courseOutcomeLinks: true } } } },
          teachingMethodologies: { orderBy: { orderIndex: 'asc' } },
          assessmentPlan: { include: { courseOutcomeLinks: true, subcomponents: { orderBy: { createdAt: 'asc' } } } },
          practicalExperiments: { include: { courseOutcomeLinks: true } },
          bloomDistribution: true,
          learningResources: true,
          coPoMappings: { include: { courseOutcome: true, programOutcome: true } },
          attachment: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    const facultyIds = facultyPending.map((row) => row.facultyId);
    const faculty = await prisma.user.findMany({ where: { id: { in: facultyIds } } });
    const facultyById = new Map(faculty.map((item) => [item.id, item]));
    return {
      counts: countMap,
      facultyPending: facultyPending.map((row) => ({
        faculty: safeUser(facultyById.get(row.facultyId)!),
        count: row._count._all,
      })),
      pendingSchemes: pending.map((scheme) => ({
        ...presentScheme(scheme as Awaited<ReturnType<typeof import('./scheme.js').getScopedScheme>>),
        waitingDays: Math.max(0, Math.floor((Date.now() - scheme.createdAt.getTime()) / 86400000)),
      })),
    };
  });

  app.get('/notifications', async (request) => {
    requireAuthenticated(request);
    const query = parse(pageSchema, request.query);
    const where = { recipientId: request.authUser.id, ...(query.unreadOnly ? { isRead: false } : {}) };
    const [total, items] = await Promise.all([
      prisma.notification.count({ where }),
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: query.sortOrder },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return pageResult(items.map(notificationDto), total, query.page, query.pageSize);
  });

  app.get('/notifications/unread-count', async (request) => {
    requireAuthenticated(request);
    const count = await prisma.notification.count({ where: { recipientId: request.authUser.id, isRead: false } });
    return { count };
  });

  app.post('/notifications/:notificationId/read', async (request) => {
    requireAuthenticated(request);
    const notificationId = parse(idSchema, (request.params as { notificationId?: unknown }).notificationId);
    const update = await prisma.notification.updateMany({
      where: { id: notificationId, recipientId: request.authUser.id },
      data: { isRead: true },
    });
    if (!update.count) throw new ApiError(404, 'NOT_FOUND', 'Notification not found');
    const notification = await prisma.notification.findUnique({ where: { id: notificationId } });
    if (!notification) throw new ApiError(404, 'NOT_FOUND', 'Notification not found');
    return { notification: notificationDto(notification) };
  });

  app.post('/notifications/read-all', async (request) => {
    requireAuthenticated(request);
    await prisma.notification.updateMany({
      where: { recipientId: request.authUser.id, isRead: false },
      data: { isRead: true },
    });
    return { message: 'Notifications marked read' };
  });
}

function notificationDto(notification: {
  id: string; title: string; message: string; type: string; linkUrl: string | null; isRead: boolean; createdAt: Date;
}) {
  return {
    id: notification.id,
    title: notification.title,
    message: notification.message,
    type: notification.type,
    link: notification.linkUrl,
    isRead: notification.isRead,
    createdAt: notification.createdAt,
  };
}

function safeUser(user: { id: string; email: string; fullName: string; role: string; departmentId: string | null }) {
  return { id: user.id, email: user.email, fullName: user.fullName, role: user.role, departmentId: user.departmentId };
}
