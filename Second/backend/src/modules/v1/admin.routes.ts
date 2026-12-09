import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { Prisma, PrismaClient } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import { ApiError, authenticate, parse, requireHodOrAdmin, requireRoles } from './errors.js';
import { writeAudit } from './scheme.js';
import type { AuthenticatedRequest } from './types.js';

type AdminQuery = {
  page: number;
  pageSize: number;
  search?: string;
  role?: 'ADMIN' | 'FACULTY' | 'STUDENT';
  departmentId?: string;
  programId?: string;
  academicYear?: string;
  semester?: number;
  facultyId?: string;
  courseId?: string;
  sortBy?: string;
  sortOrder: 'asc' | 'desc';
};

interface AdminEntity {
  id: string;
}

interface CrudAdapter<T extends AdminEntity, C, U> {
  list(query: AdminQuery): Promise<{ items: T[]; total: number }>;
  find(tx: Prisma.TransactionClient | PrismaClient, id: string): Promise<T | null>;
  create(tx: Prisma.TransactionClient, input: C): Promise<T>;
  update(tx: Prisma.TransactionClient, id: string, input: U): Promise<T>;
  remove(tx: Prisma.TransactionClient, id: string): Promise<T>;
}

interface CrudResource<T extends AdminEntity, C, U> {
  path: string;
  param: string;
  name: string;
  key: string;
  allowHod?: boolean;
  isInDepartment?(tx: Prisma.TransactionClient | PrismaClient, id: string, departmentId: string): Promise<boolean>;
  canCreateInDepartment?(tx: Prisma.TransactionClient, input: C, departmentId: string): Promise<boolean>;
  canUpdateInDepartment?(tx: Prisma.TransactionClient, id: string, input: U, departmentId: string): Promise<boolean>;
  createSchema: z.ZodType<C>;
  updateSchema: z.ZodType<U>;
  adapter: CrudAdapter<T, C, U>;
}

const uuid = z.string().uuid();
const userRole = z.enum(['FACULTY', 'ADMIN', 'STUDENT']);
const pageSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().max(200).optional(),
  role: userRole.optional(),
  departmentId: uuid.optional(),
  programId: uuid.optional(),
  academicYear: z.string().regex(/^\d{4}-\d{4}$/).optional(),
  semester: z.coerce.number().int().positive().optional(),
  facultyId: uuid.optional(),
  courseId: uuid.optional(),
  sortBy: z.string().optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

const userCreateSchema = z.object({
  email: z.string().email().max(254),
  fullName: z.string().trim().min(1).max(200),
  role: userRole,
  departmentId: uuid.nullable().optional(),
  temporaryPassword: z.string().min(12).max(200),
}).strict();
const userUpdateSchema = z.object({
  email: z.string().email().max(254).optional(),
  fullName: z.string().trim().min(1).max(200).optional(),
  role: userRole.optional(),
  departmentId: uuid.nullable().optional(),
  isActive: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one field is required');

const departmentCreateSchema = z.object({
  code: z.string().trim().min(1).max(20),
  name: z.string().trim().min(1).max(200),
  hodId: uuid.nullable().optional(),
}).strict();
const departmentUpdateSchema = departmentCreateSchema.partial().strict().refine((value) => Object.keys(value).length > 0);
const programCreateSchema = z.object({
  code: z.string().trim().min(1).max(30),
  name: z.string().trim().min(1).max(200),
  degreeLevel: z.enum(['UG', 'PG', 'DIPLOMA']),
  departmentId: uuid,
}).strict();
const programUpdateSchema = programCreateSchema.partial().strict().refine((value) => Object.keys(value).length > 0);
const semesterCreateSchema = z.object({
  academicYear: z.string().regex(/^\d{4}-\d{4}$/),
  semesterNumber: z.number().int().min(1),
  term: z.enum(['ODD', 'EVEN']),
  isActive: z.boolean(),
}).strict();
const semesterUpdateSchema = semesterCreateSchema.partial().strict().refine((value) => Object.keys(value).length > 0);
const courseCreateSchema = z.object({
  code: z.string().trim().min(1).max(30),
  title: z.string().trim().min(1).max(300),
  departmentId: uuid,
  programId: uuid,
  academicYear: z.string().regex(/^\d{4}-\d{4}$/),
  semester: z.number().int().min(1),
  credits: z.number().min(0),
  lectureHours: z.number().min(0),
  tutorialHours: z.number().min(0),
  practicalHours: z.number().min(0),
  plannedHours: z.number().min(0),
  totalAssessmentMarks: z.number().min(0),
  weekCount: z.number().int().min(1),
  prerequisites: z.string().max(5000).optional(),
  theoryContactHours: z.number().min(0).optional(),
  practicalContactHours: z.number().min(0).optional(),
}).strict();
const courseUpdateSchema = courseCreateSchema.partial().strict().refine((value) => Object.keys(value).length > 0);
const assignmentCreateSchema = z.object({
  facultyId: uuid,
  courseId: uuid,
  semesterId: uuid,
  academicYear: z.string().regex(/^\d{4}-\d{4}$/),
}).strict();
const assignmentUpdateSchema = assignmentCreateSchema.partial().strict().refine((value) => Object.keys(value).length > 0);
const programOutcomeCreateSchema = z.object({
  programId: uuid,
  academicYear: z.string().regex(/^\d{4}-\d{4}$/),
  code: z.string().trim().min(1).max(20),
  description: z.string().trim().min(1).max(5000),
  outcomeType: z.enum(['PO', 'PSO']).default('PO'),
}).strict();
const programOutcomeUpdateSchema = programOutcomeCreateSchema.partial().strict().refine((value) => Object.keys(value).length > 0);
const enrollmentCreateSchema = z.object({
  studentId: uuid,
  courseId: uuid,
  semesterId: uuid,
  academicYear: z.string().regex(/^\d{4}-\d{4}$/),
}).strict();
const enrollmentUpdateSchema = enrollmentCreateSchema.partial().strict().refine((value) => Object.keys(value).length > 0);

type UserDto = { id: string; email: string; fullName: string; role: string; departmentId: string | null; department: { id: string; name: string; code: string } | null; isHod: boolean; isActive: boolean; createdAt: Date; updatedAt: Date };
type DepartmentDto = { id: string; code: string; name: string; hodId: string | null; hod: { id: string; fullName: string; email: string } | null; createdAt: Date; updatedAt: Date };
type ProgramDto = { id: string; code: string; name: string; degreeLevel: string; departmentId: string; createdAt: Date; updatedAt: Date };
type SemesterDto = { id: string; academicYear: string; semesterNumber: number; term: string; isActive: boolean; createdAt: Date; updatedAt: Date };
type CourseDto = {
  id: string; code: string; title: string; departmentId: string; programId: string; academicYear: string;
  semester: number; credits: number; lectureHours: number; tutorialHours: number; practicalHours: number;
  plannedHours: number; totalAssessmentMarks: number; weekCount: number; prerequisites: string | null;
  theoryContactHours: number; practicalContactHours: number; program: string; createdAt: Date; updatedAt: Date;
};
type AssignmentDto = { id: string; facultyId: string; courseId: string; semesterId: string; academicYear: string; createdAt: Date; updatedAt: Date; course: CourseDto };
type ProgramOutcomeDto = { id: string; programId: string; academicYear: string; code: string; description: string; outcomeType: string; createdAt: Date; updatedAt: Date };
type EnrollmentDto = { id: string; studentId: string; courseId: string; semesterId: string; academicYear: string; createdAt: Date };

function dtoUser(user: { id: string; email: string; fullName: string; role: string; departmentId: string | null; department?: { id: string; name: string; code: string } | null; hodOfDept?: { id: string } | null; deletedAt: Date | null; createdAt: Date; updatedAt: Date }): UserDto {
  return { id: user.id, email: user.email, fullName: user.fullName, role: user.role === 'HOD' ? 'FACULTY' : user.role, departmentId: user.departmentId, department: user.department ?? null, isHod: Boolean(user.hodOfDept), isActive: user.deletedAt === null, createdAt: user.createdAt, updatedAt: user.updatedAt };
}
function dtoDepartment(row: { id: string; code: string; name: string; hodId: string | null; hod?: { id: string; fullName: string; email: string } | null; createdAt: Date; updatedAt: Date }): DepartmentDto {
  return { id: row.id, code: row.code, name: row.name, hodId: row.hodId, hod: row.hod ?? null, createdAt: row.createdAt, updatedAt: row.updatedAt };
}
function dtoProgram(row: { id: string; code: string; name: string; degreeLevel: string; departmentId: string; createdAt: Date; updatedAt: Date }): ProgramDto {
  return { id: row.id, code: row.code, name: row.name, degreeLevel: row.degreeLevel, departmentId: row.departmentId, createdAt: row.createdAt, updatedAt: row.updatedAt };
}
function dtoSemester(row: { id: string; academicYear: string; semesterNumber: number; term: string; isActive: boolean; createdAt: Date; updatedAt: Date }): SemesterDto {
  return { id: row.id, academicYear: row.academicYear, semesterNumber: row.semesterNumber, term: row.term, isActive: row.isActive, createdAt: row.createdAt, updatedAt: row.updatedAt };
}
function dtoCourse(row: {
  id: string; code: string; title: string; departmentId: string; programId: string; academicYear: string;
  semesterNumber: number; credits: number; lectureHours: number; tutorialHours: number; practicalHours: number;
  totalTeachingHours: number; totalAssessmentMarks: number; weekCount: number; prerequisites: string | null;
  theoryContactHours: number; practicalContactHours: number; createdAt: Date; updatedAt: Date;
  program: { name: string };
}): CourseDto {
  return {
    id: row.id, code: row.code, title: row.title, departmentId: row.departmentId, programId: row.programId,
    academicYear: row.academicYear, semester: row.semesterNumber, credits: row.credits,
    lectureHours: row.lectureHours, tutorialHours: row.tutorialHours, practicalHours: row.practicalHours,
    plannedHours: row.totalTeachingHours, totalAssessmentMarks: row.totalAssessmentMarks,
    weekCount: row.weekCount, prerequisites: row.prerequisites, theoryContactHours: row.theoryContactHours,
    practicalContactHours: row.practicalContactHours, program: row.program.name, createdAt: row.createdAt, updatedAt: row.updatedAt,
  };
}
function dtoAssignment(row: {
  id: string; facultyId: string; courseId: string; semesterId: string; academicYear: string; createdAt: Date; updatedAt: Date;
  course: Parameters<typeof dtoCourse>[0];
}): AssignmentDto {
  return { id: row.id, facultyId: row.facultyId, courseId: row.courseId, semesterId: row.semesterId, academicYear: row.academicYear, createdAt: row.createdAt, updatedAt: row.updatedAt, course: dtoCourse(row.course) };
}

function searchContains(value: string) {
  return { contains: value };
}

function orderField(query: AdminQuery, allowed: readonly string[], fallback: string): string {
  const field = query.sortBy ?? fallback;
  if (!allowed.includes(field)) throw new ApiError(422, 'INVALID_SORT_FIELD', `sortBy must be one of: ${allowed.join(', ')}`);
  return field;
}

function paged<T>(items: T[], totalItems: number, query: AdminQuery) {
  return { items, totalItems, pagination: { page: query.page, pageSize: query.pageSize, totalItems, totalPages: Math.ceil(totalItems / query.pageSize) } };
}

function rejectReferencedResource(name: string): never {
  throw new ApiError(409, 'RESOURCE_REFERENCED', `${name} is referenced by other records and cannot be deleted`);
}

function registerAdminCrud<T extends AdminEntity, C, U>(app: FastifyInstance, resource: CrudResource<T, C, U>) {
  const url = resource.path;
  const allowedRoles = resource.allowHod ? ['ADMIN', 'FACULTY'] as const : ['ADMIN'] as const;
  const routeScope = (request: AuthenticatedRequest) => {
    if (request.authUser.role !== 'FACULTY') return undefined;
    if (!request.authUser.isHod) throw new ApiError(403, 'FORBIDDEN', 'Only the assigned department HOD can manage this resource');
    if (!request.authUser.departmentId) {
      throw new ApiError(403, 'DEPARTMENT_REQUIRED', 'HOD account is not assigned to a department');
    }
    return request.authUser.departmentId;
  };
  const canAccess = async (tx: Prisma.TransactionClient | PrismaClient, id: string, departmentId: string | undefined) => {
    if (!departmentId) return true;
    if (!resource.allowHod || !resource.isInDepartment) return false;
    return resource.isInDepartment(tx, id, departmentId);
  };

  const accessGuard = resource.allowHod ? requireHodOrAdmin : requireRoles(...allowedRoles);
  app.get(url, { preHandler: [authenticate, accessGuard] }, async (request) => {
    const authRequest = request as AuthenticatedRequest;
    const departmentId = routeScope(authRequest);
    const query = parse(pageSchema, request.query);
    if (departmentId) query.departmentId = departmentId;
    const result = await resource.adapter.list(query);
    return paged(result.items, result.total, query);
  });
  app.post(url, { preHandler: [authenticate, accessGuard] }, async (request, reply) => {
    const input = parse(resource.createSchema, request.body);
    const row = await prisma.$transaction(async (tx) => {
      const departmentId = routeScope(request as AuthenticatedRequest);
      if (departmentId && (!resource.canCreateInDepartment || !(await resource.canCreateInDepartment(tx, input, departmentId)))) {
        throw new ApiError(404, 'NOT_FOUND', `${resource.name} is outside your department`);
      }
      const created = await resource.adapter.create(tx, input);
      await writeAudit(tx, request as AuthenticatedRequest, `${resource.name}_CREATED`, resource.name, created.id, undefined, created);
      return created;
    });
    return reply.status(201).send({ [resource.key]: row });
  });
  app.get(`${url}/:${resource.param}`, { preHandler: [authenticate, accessGuard] }, async (request) => {
    const id = parse(uuid, (request.params as Record<string, unknown>)[resource.param]);
    const departmentId = routeScope(request as AuthenticatedRequest);
    if (!(await canAccess(prisma, id, departmentId))) throw new ApiError(404, 'NOT_FOUND', `${resource.name} not found`);
    const row = await resource.adapter.find(prisma, id);
    if (!row) throw new ApiError(404, 'NOT_FOUND', `${resource.name} not found`);
    return { [resource.key]: row };
  });
  app.patch(`${url}/:${resource.param}`, { preHandler: [authenticate, accessGuard] }, async (request) => {
    const id = parse(uuid, (request.params as Record<string, unknown>)[resource.param]);
    const input = parse(resource.updateSchema, request.body);
    const row = await prisma.$transaction(async (tx) => {
      const departmentId = routeScope(request as AuthenticatedRequest);
      if (!(await canAccess(tx, id, departmentId))) throw new ApiError(404, 'NOT_FOUND', `${resource.name} not found`);
      if (departmentId && (!resource.canUpdateInDepartment || !(await resource.canUpdateInDepartment(tx, id, input, departmentId)))) {
        throw new ApiError(404, 'NOT_FOUND', `${resource.name} is outside your department`);
      }
      const before = await resource.adapter.find(tx, id);
      if (!before) throw new ApiError(404, 'NOT_FOUND', `${resource.name} not found`);
      const updated = await resource.adapter.update(tx, id, input);
      await writeAudit(tx, request as AuthenticatedRequest, `${resource.name}_UPDATED`, resource.name, id, before, updated);
      return updated;
    });
    return { [resource.key]: row };
  });
  app.delete(`${url}/:${resource.param}`, { preHandler: [authenticate, accessGuard] }, async (request) => {
    const id = parse(uuid, (request.params as Record<string, unknown>)[resource.param]);
    await prisma.$transaction(async (tx) => {
      const departmentId = routeScope(request as AuthenticatedRequest);
      if (!(await canAccess(tx, id, departmentId))) throw new ApiError(404, 'NOT_FOUND', `${resource.name} not found`);
      const before = await resource.adapter.find(tx, id);
      if (!before) throw new ApiError(404, 'NOT_FOUND', `${resource.name} not found`);
      const deleted = await resource.adapter.remove(tx, id);
      await writeAudit(tx, request as AuthenticatedRequest, `${resource.name}_DELETED`, resource.name, id, before, deleted);
    });
    return { message: `${resource.name} deleted` };
  });
}

export async function registerAdminRoutes(app: FastifyInstance) {
  app.get('/academic-semesters', { preHandler: [authenticate, requireHodOrAdmin] }, async () => {
    const items = await prisma.semester.findMany({ where: { isActive: true }, orderBy: [{ academicYear: 'desc' }, { semesterNumber: 'asc' }] });
    return { items };
  });

  app.get('/students', { preHandler: [authenticate, requireHodOrAdmin] }, async (request) => {
    const query = parse(z.object({ departmentId: uuid.optional() }), request.query);
    const departmentId = request.authUser?.role === 'FACULTY' ? request.authUser.departmentId : query.departmentId;
    const items = await prisma.user.findMany({
      where: { role: 'STUDENT', deletedAt: null, ...(departmentId ? { departmentId } : {}) },
      select: { id: true, fullName: true, email: true, departmentId: true },
      orderBy: { fullName: 'asc' },
    });
    return { items };
  });

  app.get('/department-faculty', { preHandler: [authenticate, requireHodOrAdmin] }, async (request) => {
    const query = parse(z.object({ departmentId: uuid.optional() }), request.query);
    const departmentId = request.authUser?.role === 'FACULTY' ? request.authUser.departmentId : query.departmentId;
    const items = await prisma.user.findMany({
      where: { role: 'FACULTY', deletedAt: null, ...(departmentId ? { departmentId } : {}) },
      select: { id: true, fullName: true, email: true, departmentId: true },
      orderBy: { fullName: 'asc' },
    });
    return { items };
  });

  registerAdminCrud(app, {
    path: '/admin/users', param: 'userId', name: 'USER', key: 'user',
    createSchema: userCreateSchema, updateSchema: userUpdateSchema,
    adapter: {
      async list(query) {
        const where: Prisma.UserWhereInput = { deletedAt: null };
        if (query.role) where.role = query.role;
        if (query.departmentId) where.departmentId = query.departmentId;
        if (query.search) where.OR = [{ fullName: searchContains(query.search) }, { email: searchContains(query.search) }];
        const sort = orderField(query, ['fullName', 'email', 'role', 'createdAt'], 'fullName') as 'fullName' | 'email' | 'role' | 'createdAt';
        const [total, rows] = await Promise.all([
          prisma.user.count({ where }),
          prisma.user.findMany({ where, include: { hodOfDept: { select: { id: true } }, department: { select: { id: true, name: true, code: true } } }, orderBy: { [sort]: query.sortOrder }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
        ]);
        return { total, items: rows.map(dtoUser) };
      },
      async find(tx, id) { const row = await tx.user.findUnique({ where: { id }, include: { hodOfDept: { select: { id: true } }, department: { select: { id: true, name: true, code: true } } } }); return row ? dtoUser(row) : null; },
      async create(tx, input) {
        const passwordHash = await bcrypt.hash(input.temporaryPassword, 12);
        const row = await tx.user.create({ data: { email: input.email.toLowerCase(), fullName: input.fullName, role: input.role, departmentId: input.departmentId ?? null, passwordHash }, include: { hodOfDept: { select: { id: true } }, department: { select: { id: true, name: true, code: true } } } });
        return dtoUser(row);
      },
      async update(tx, id, input) {
        const data: Prisma.UserUpdateInput = {
          ...(input.email !== undefined ? { email: input.email.toLowerCase() } : {}),
          ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
          ...(input.role !== undefined ? { role: input.role } : {}),
          ...(input.departmentId !== undefined ? { department: input.departmentId ? { connect: { id: input.departmentId } } : { disconnect: true } } : {}),
          ...(input.isActive !== undefined ? { deletedAt: input.isActive ? null : new Date() } : {}),
        };
        const existing = await tx.user.findUnique({ where: { id }, include: { hodOfDept: { select: { id: true } } } });
        if (!existing) throw new ApiError(404, 'NOT_FOUND', 'User not found');
        if (existing.hodOfDept && input.role !== undefined && input.role !== 'FACULTY') {
          throw new ApiError(409, 'HOD_ASSIGNMENT_REQUIRED', 'Remove or change this user’s department HOD assignment before changing their account role');
        }
        if (existing.hodOfDept && input.departmentId !== undefined && input.departmentId !== existing.departmentId) {
          throw new ApiError(409, 'HOD_ASSIGNMENT_REQUIRED', 'Remove or change this user’s department HOD assignment before changing their department');
        }
        return dtoUser(await tx.user.update({ where: { id }, data, include: { hodOfDept: { select: { id: true } }, department: { select: { id: true, name: true, code: true } } } }));
      },
      async remove(tx, id) {
        const user = await tx.user.findUnique({ where: { id }, include: { hodOfDept: { select: { id: true } } } });
        if (user?.hodOfDept) throw new ApiError(409, 'HOD_ASSIGNMENT_REQUIRED', 'Change or remove this user’s department HOD assignment before deactivating the account');
        return dtoUser(await tx.user.update({ where: { id }, data: { deletedAt: new Date() }, include: { hodOfDept: { select: { id: true } }, department: { select: { id: true, name: true, code: true } } } }));
      },
    },
  });

  registerAdminCrud(app, {
    path: '/admin/departments', param: 'departmentId', name: 'DEPARTMENT', key: 'department',
    createSchema: departmentCreateSchema, updateSchema: departmentUpdateSchema,
    adapter: {
      async list(query) {
        const where: Prisma.DepartmentWhereInput = query.search ? { OR: [{ name: searchContains(query.search) }, { code: searchContains(query.search) }] } : {};
        const sort = orderField(query, ['code', 'name'], 'name') as 'code' | 'name';
        const [total, rows] = await Promise.all([
          prisma.department.count({ where }),
          prisma.department.findMany({ where, include: { hod: { select: { id: true, fullName: true, email: true } } }, orderBy: { [sort]: query.sortOrder }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
        ]);
        return { total, items: rows.map(dtoDepartment) };
      },
      async find(tx, id) { const row = await tx.department.findUnique({ where: { id }, include: { hod: { select: { id: true, fullName: true, email: true } } } }); return row ? dtoDepartment(row) : null; },
      async create(tx, input) {
        const row = await tx.department.create({ data: { ...input, hodId: null }, include: { hod: { select: { id: true, fullName: true, email: true } } } });
        if (input.hodId) await setHod(tx, input.hodId, row.id);
        const updated = input.hodId
          ? await tx.department.findUniqueOrThrow({ where: { id: row.id }, include: { hod: { select: { id: true, fullName: true, email: true } } } })
          : row;
        return dtoDepartment(updated);
      },
      async update(tx, id, input) {
        const { hodId, ...departmentInput } = input;
        const row = await tx.department.update({
          where: { id },
          data: { ...departmentInput, ...(hodId !== undefined ? { hodId } : {}) },
        });
        if (input.hodId) await setHod(tx, input.hodId, id);
        const updated = await tx.department.findUniqueOrThrow({
          where: { id: row.id },
          include: { hod: { select: { id: true, fullName: true, email: true } } },
        });
        return dtoDepartment(updated);
      },
      async remove(tx, id) {
        const [members, programs, courses, documents] = await Promise.all([
          tx.user.count({ where: { departmentId: id } }),
          tx.program.count({ where: { departmentId: id } }),
          tx.course.count({ where: { departmentId: id } }),
          tx.academicDocument.count({ where: { departmentId: id } }),
        ]);
        if (members || programs || courses || documents) rejectReferencedResource('Department');
        return dtoDepartment(await tx.department.delete({ where: { id } }));
      },
    },
  });

  registerAdminCrud(app, {
    path: '/admin/programs', param: 'programId', name: 'PROGRAM', key: 'program',
    allowHod: true,
    createSchema: programCreateSchema, updateSchema: programUpdateSchema,
    adapter: {
      async list(query) {
        const where: Prisma.ProgramWhereInput = {
          ...(query.departmentId ? { departmentId: query.departmentId } : {}),
          ...(query.search ? { OR: [{ name: searchContains(query.search) }, { code: searchContains(query.search) }] } : {}),
        };
        const sort = orderField(query, ['code', 'name', 'degreeLevel'], 'name') as 'code' | 'name' | 'degreeLevel';
        const [total, rows] = await Promise.all([
          prisma.program.count({ where }),
          prisma.program.findMany({ where, orderBy: { [sort]: query.sortOrder }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
        ]);
        return { total, items: rows.map(dtoProgram) };
      },
      async find(tx, id) { const row = await tx.program.findUnique({ where: { id } }); return row ? dtoProgram(row) : null; },
      async create(tx, input) { return dtoProgram(await tx.program.create({ data: input })); },
      async update(tx, id, input) { return dtoProgram(await tx.program.update({ where: { id }, data: input })); },
      async remove(tx, id) {
        const [courses, outcomes, documents] = await Promise.all([
          tx.course.count({ where: { programId: id } }),
          tx.programOutcome.count({ where: { programId: id } }),
          tx.academicDocument.count({ where: { programId: id } }),
        ]);
        if (courses || outcomes || documents) rejectReferencedResource('Program');
        return dtoProgram(await tx.program.delete({ where: { id } }));
      },
    },
    async isInDepartment(tx, id, departmentId) {
      return Boolean(await tx.program.findFirst({ where: { id, departmentId }, select: { id: true } }));
    },
    async canCreateInDepartment(_tx, input, departmentId) {
      return input.departmentId === departmentId;
    },
    async canUpdateInDepartment(tx, id, input, departmentId) {
      const current = await tx.program.findFirst({ where: { id, departmentId }, select: { departmentId: true } });
      return Boolean(current && (input.departmentId ?? current.departmentId) === departmentId);
    },
  });

  registerAdminCrud(app, {
    path: '/admin/program-outcomes', param: 'outcomeId', name: 'PROGRAM_OUTCOME', key: 'programOutcome',
    allowHod: true,
    createSchema: programOutcomeCreateSchema, updateSchema: programOutcomeUpdateSchema,
    adapter: {
      async list(query) {
        const where: Prisma.ProgramOutcomeWhereInput = {
          ...(query.programId ? { programId: query.programId } : {}),
          ...(query.academicYear ? { academicYear: query.academicYear } : {}),
          ...(query.departmentId ? { program: { departmentId: query.departmentId } } : {}),
        };
        const [total, items] = await Promise.all([
          prisma.programOutcome.count({ where }),
          prisma.programOutcome.findMany({ where, orderBy: [{ code: 'asc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
        ]);
        return { total, items };
      },
      async find(tx, id) { return tx.programOutcome.findUnique({ where: { id } }); },
      async create(tx, input) { return tx.programOutcome.create({ data: input }); },
      async update(tx, id, input) { return tx.programOutcome.update({ where: { id }, data: input }); },
      async remove(tx, id) {
        const mappings = await tx.schemeCoPoMapping.count({ where: { programOutcomeId: id } });
        if (mappings) rejectReferencedResource('Program outcome');
        return tx.programOutcome.delete({ where: { id } });
      },
    },
    async isInDepartment(tx, id, departmentId) {
      return Boolean(await tx.programOutcome.findFirst({ where: { id, program: { departmentId } }, select: { id: true } }));
    },
    async canCreateInDepartment(tx, input, departmentId) {
      return Boolean(await tx.program.findFirst({ where: { id: input.programId, departmentId }, select: { id: true } }));
    },
    async canUpdateInDepartment(tx, id, input, departmentId) {
      const current = await tx.programOutcome.findFirst({
        where: { id, program: { departmentId } },
        select: { programId: true },
      });
      if (!current) return false;
      const programId = input.programId ?? current.programId;
      return Boolean(await tx.program.findFirst({ where: { id: programId, departmentId }, select: { id: true } }));
    },
  });

  registerAdminCrud(app, {
    path: '/admin/semesters', param: 'semesterId', name: 'SEMESTER', key: 'semester',
    createSchema: semesterCreateSchema, updateSchema: semesterUpdateSchema,
    adapter: {
      async list(query) {
        const where: Prisma.SemesterWhereInput = query.academicYear ? { academicYear: query.academicYear } : {};
        const sort = orderField(query, ['academicYear', 'semesterNumber'], 'academicYear') as 'academicYear' | 'semesterNumber';
        const [total, rows] = await Promise.all([
          prisma.semester.count({ where }),
          prisma.semester.findMany({ where, orderBy: { [sort]: query.sortOrder }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
        ]);
        return { total, items: rows.map(dtoSemester) };
      },
      async find(tx, id) { const row = await tx.semester.findUnique({ where: { id } }); return row ? dtoSemester(row) : null; },
      async create(tx, input) { return dtoSemester(await tx.semester.create({ data: input })); },
      async update(tx, id, input) { return dtoSemester(await tx.semester.update({ where: { id }, data: input })); },
      async remove(tx, id) {
        const [assignments, schemes, enrollments, documents] = await Promise.all([
          tx.courseFacultyAssignment.count({ where: { semesterId: id } }),
          tx.teachingScheme.count({ where: { semesterId: id } }),
          tx.studentCourseEnrollment.count({ where: { semesterId: id } }),
          tx.academicDocument.count({ where: { semesterId: id } }),
        ]);
        if (assignments || schemes || enrollments || documents) rejectReferencedResource('Semester');
        return dtoSemester(await tx.semester.delete({ where: { id } }));
      },
    },
  });

  registerAdminCrud(app, {
    path: '/admin/courses', param: 'courseId', name: 'COURSE', key: 'course',
    allowHod: true,
    createSchema: courseCreateSchema, updateSchema: courseUpdateSchema,
    adapter: {
      async list(query) {
        const where: Prisma.CourseWhereInput = {
          ...(query.departmentId ? { departmentId: query.departmentId } : {}),
          ...(query.programId ? { programId: query.programId } : {}),
          ...(query.search ? { OR: [{ code: searchContains(query.search) }, { title: searchContains(query.search) }] } : {}),
        };
        const sort = orderField(query, ['code', 'title', 'academicYear', 'semesterNumber'], 'code') as 'code' | 'title' | 'academicYear' | 'semesterNumber';
        const [total, rows] = await Promise.all([
          prisma.course.count({ where }),
          prisma.course.findMany({ where, include: { program: true }, orderBy: { [sort]: query.sortOrder }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
        ]);
        return { total, items: rows.map(dtoCourse) };
      },
      async find(tx, id) { const row = await tx.course.findUnique({ where: { id }, include: { program: true } }); return row ? dtoCourse(row) : null; },
      async create(tx, input) {
        const { semester, plannedHours, ...rest } = input;
        const row = await tx.course.create({ data: { ...rest, semesterNumber: semester, totalTeachingHours: plannedHours }, include: { program: true } });
        return dtoCourse(row);
      },
      async update(tx, id, input) {
        const { semester, plannedHours, ...rest } = input;
        const row = await tx.course.update({
          where: { id },
          data: { ...rest, ...(semester !== undefined ? { semesterNumber: semester } : {}), ...(plannedHours !== undefined ? { totalTeachingHours: plannedHours } : {}) },
          include: { program: true },
        });
        return dtoCourse(row);
      },
      async remove(tx, id) {
        const [assignments, schemes, enrollments, documents] = await Promise.all([
          tx.courseFacultyAssignment.count({ where: { courseId: id } }),
          tx.teachingScheme.count({ where: { courseId: id } }),
          tx.studentCourseEnrollment.count({ where: { courseId: id } }),
          tx.academicDocument.count({ where: { courseId: id } }),
        ]);
        if (assignments || schemes || enrollments || documents) rejectReferencedResource('Course');
        return dtoCourse(await tx.course.delete({ where: { id }, include: { program: true } }));
      },
    },
    async isInDepartment(tx, id, departmentId) {
      return Boolean(await tx.course.findFirst({ where: { id, departmentId }, select: { id: true } }));
    },
    async canCreateInDepartment(tx, input, departmentId) {
      if (input.departmentId !== departmentId) return false;
      return Boolean(await tx.program.findFirst({ where: { id: input.programId, departmentId }, select: { id: true } }));
    },
    async canUpdateInDepartment(tx, id, input, departmentId) {
      const current = await tx.course.findFirst({ where: { id, departmentId }, select: { departmentId: true, programId: true } });
      if (!current) return false;
      const targetDepartmentId = input.departmentId ?? current.departmentId;
      const programId = input.programId ?? current.programId;
      return targetDepartmentId === departmentId
        && Boolean(await tx.program.findFirst({ where: { id: programId, departmentId }, select: { id: true } }));
    },
  });

  registerAdminCrud(app, {
    path: '/admin/assignments', param: 'assignmentId', name: 'ASSIGNMENT', key: 'assignment',
    allowHod: true,
    createSchema: assignmentCreateSchema, updateSchema: assignmentUpdateSchema,
    adapter: {
      async list(query) {
        const where: Prisma.CourseFacultyAssignmentWhereInput = {
          ...(query.facultyId ? { facultyId: query.facultyId } : {}),
          ...(query.courseId ? { courseId: query.courseId } : {}),
          ...(query.academicYear ? { academicYear: query.academicYear } : {}),
          ...(query.departmentId ? { course: { departmentId: query.departmentId } } : {}),
        };
        const sort = orderField(query, ['academicYear', 'createdAt'], 'academicYear') as 'academicYear' | 'createdAt';
        const [total, rows] = await Promise.all([
          prisma.courseFacultyAssignment.count({ where }),
          prisma.courseFacultyAssignment.findMany({ where, include: { course: { include: { program: true } } }, orderBy: { [sort]: query.sortOrder }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
        ]);
        return { total, items: rows.map(dtoAssignment) };
      },
      async find(tx, id) {
        const row = await tx.courseFacultyAssignment.findUnique({ where: { id }, include: { course: { include: { program: true } } } });
        return row ? dtoAssignment(row) : null;
      },
      async create(tx, input) {
        const row = await tx.courseFacultyAssignment.create({ data: input, include: { course: { include: { program: true } } } });
        return dtoAssignment(row);
      },
      async update(tx, id, input) {
        const row = await tx.courseFacultyAssignment.update({ where: { id }, data: input, include: { course: { include: { program: true } } } });
        return dtoAssignment(row);
      },
      async remove(tx, id) {
        const schemes = await tx.teachingScheme.count({ where: { assignmentId: id } });
        if (schemes) rejectReferencedResource('Course assignment');
        const row = await tx.courseFacultyAssignment.delete({ where: { id }, include: { course: { include: { program: true } } } });
        return dtoAssignment(row);
      },
    },
    async isInDepartment(tx, id, departmentId) {
      return Boolean(await tx.courseFacultyAssignment.findFirst({
        where: { id, course: { departmentId } },
        select: { id: true },
      }));
    },
    async canCreateInDepartment(tx, input, departmentId) {
      const [course, faculty] = await Promise.all([
        tx.course.findFirst({ where: { id: input.courseId, departmentId }, select: { id: true } }),
        tx.user.findFirst({ where: { id: input.facultyId, departmentId, role: 'FACULTY', deletedAt: null }, select: { id: true } }),
      ]);
      return Boolean(course && faculty);
    },
    async canUpdateInDepartment(tx, id, input, departmentId) {
      const current = await tx.courseFacultyAssignment.findFirst({
        where: { id, course: { departmentId } },
        select: { courseId: true, facultyId: true },
      });
      if (!current) return false;
      const courseId = input.courseId ?? current.courseId;
      const facultyId = input.facultyId ?? current.facultyId;
      const [course, faculty] = await Promise.all([
        tx.course.findFirst({ where: { id: courseId, departmentId }, select: { id: true } }),
        tx.user.findFirst({ where: { id: facultyId, departmentId, role: 'FACULTY', deletedAt: null }, select: { id: true } }),
      ]);
      return Boolean(course && faculty);
    },
  });

  registerAdminCrud(app, {
    path: '/admin/enrollments', param: 'enrollmentId', name: 'STUDENT_ENROLLMENT', key: 'enrollment',
    allowHod: true,
    createSchema: enrollmentCreateSchema, updateSchema: enrollmentUpdateSchema,
    adapter: {
      async list(query) {
        const where: Prisma.StudentCourseEnrollmentWhereInput = {
          ...(query.courseId ? { courseId: query.courseId } : {}),
          ...(query.academicYear ? { academicYear: query.academicYear } : {}),
          ...(query.departmentId ? { course: { departmentId: query.departmentId } } : {}),
        };
        const [total, items] = await Promise.all([
          prisma.studentCourseEnrollment.count({ where }),
          prisma.studentCourseEnrollment.findMany({
            where,
            orderBy: { createdAt: query.sortOrder },
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
          }),
        ]);
        return { total, items };
      },
      async find(tx, id) { return tx.studentCourseEnrollment.findUnique({ where: { id } }); },
      async create(tx, input) {
        const student = await tx.user.findFirst({ where: { id: input.studentId, role: 'STUDENT', deletedAt: null }, select: { id: true } });
        if (!student) throw new ApiError(422, 'INVALID_STUDENT', 'Enrollment must reference an active student account');
        return tx.studentCourseEnrollment.create({ data: input });
      },
      async update(tx, id, input) {
        if (input.studentId) {
          const student = await tx.user.findFirst({ where: { id: input.studentId, role: 'STUDENT', deletedAt: null }, select: { id: true } });
          if (!student) throw new ApiError(422, 'INVALID_STUDENT', 'Enrollment must reference an active student account');
        }
        return tx.studentCourseEnrollment.update({ where: { id }, data: input });
      },
      async remove(tx, id) { return tx.studentCourseEnrollment.delete({ where: { id } }); },
    },
    async isInDepartment(tx, id, departmentId) {
      return Boolean(await tx.studentCourseEnrollment.findFirst({ where: { id, course: { departmentId } }, select: { id: true } }));
    },
    async canCreateInDepartment(tx, input, departmentId) {
      const [student, course] = await Promise.all([
        tx.user.findFirst({ where: { id: input.studentId, role: 'STUDENT', departmentId, deletedAt: null }, select: { id: true } }),
        tx.course.findFirst({ where: { id: input.courseId, departmentId }, select: { id: true } }),
      ]);
      return Boolean(student && course);
    },
    async canUpdateInDepartment(tx, id, input, departmentId) {
      const current = await tx.studentCourseEnrollment.findFirst({
        where: { id, course: { departmentId } },
        select: { studentId: true, courseId: true },
      });
      if (!current) return false;
      const [student, course] = await Promise.all([
        tx.user.findFirst({ where: { id: input.studentId ?? current.studentId, role: 'STUDENT', departmentId, deletedAt: null }, select: { id: true } }),
        tx.course.findFirst({ where: { id: input.courseId ?? current.courseId, departmentId }, select: { id: true } }),
      ]);
      return Boolean(student && course);
    },
  });

  app.get('/program-outcomes', { preHandler: [authenticate, requireRoles('ADMIN', 'FACULTY')] }, async (request) => {
    const query = parse(z.object({
      programId: uuid,
      academicYear: z.string().regex(/^\d{4}-\d{4}$/),
    }), request.query);
    if (request.authUser?.role === 'FACULTY' && request.authUser.isHod) {
      if (!request.authUser.departmentId) throw new ApiError(403, 'DEPARTMENT_REQUIRED', 'HOD account is not assigned to a department');
      const program = await prisma.program.findFirst({ where: { id: query.programId, departmentId: request.authUser.departmentId }, select: { id: true } });
      if (!program) throw new ApiError(404, 'NOT_FOUND', 'Program outcomes not found');
    } else if (request.authUser?.role === 'FACULTY') {
      const assignment = await prisma.courseFacultyAssignment.findFirst({
        where: { facultyId: request.authUser.id, academicYear: query.academicYear, course: { programId: query.programId } },
        select: { id: true },
      });
      if (!assignment) throw new ApiError(404, 'NOT_FOUND', 'Program outcomes not found');
    }
    const items = await prisma.programOutcome.findMany({
      where: { programId: query.programId, academicYear: query.academicYear },
      orderBy: { code: 'asc' },
    });
    return { items };
  });

  app.get('/admin/audit-logs', { preHandler: [authenticate, requireRoles('ADMIN')] }, async (request) => {
    const query = parse(auditQuerySchema, request.query);
    const where: Prisma.AuditLogWhereInput = {
      ...(query.actorId ? { userId: query.actorId } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.entityId ? { entityId: query.entityId } : {}),
      ...(query.from || query.to ? { createdAt: { ...(query.from ? { gte: query.from } : {}), ...(query.to ? { lte: query.to } : {}) } } : {}),
    };
    const [total, rows] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where, include: { user: true },
        orderBy: { createdAt: query.sortOrder },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return {
      items: rows.map((row) => {
        let diff: { before?: unknown; after?: unknown } = {};
        if (row.details) {
          diff = JSON.parse(row.details) as typeof diff;
        }
        return {
          id: row.id, actorId: row.userId, actorRole: row.userRole, action: row.action,
          entityType: row.entityType, entityId: row.entityId, ...diff, createdAt: row.createdAt,
        };
      }),
      pagination: { page: query.page, pageSize: query.pageSize, totalItems: total, totalPages: Math.ceil(total / query.pageSize) },
    };
  });
}

async function setHod(tx: Prisma.TransactionClient, hodId: string, departmentId: string) {
  const user = await tx.user.findUnique({ where: { id: hodId } });
  if (!user || user.deletedAt) throw new ApiError(422, 'INVALID_HOD', 'Selected HOD user does not exist or is inactive');
  if (user.role !== 'FACULTY' && user.role !== 'HOD') {
    throw new ApiError(422, 'INVALID_HOD', 'The department head must be an active faculty account');
  }
  if (user.departmentId && user.departmentId !== departmentId) {
    throw new ApiError(422, 'INVALID_HOD', 'The selected faculty member belongs to another department');
  }
  const alreadyAssigned = await tx.department.findFirst({
    where: { hodId, NOT: { id: departmentId } },
    select: { id: true },
  });
  if (alreadyAssigned) throw new ApiError(409, 'HOD_ALREADY_ASSIGNED', 'The selected faculty member already heads another department');
  await tx.department.update({ where: { id: departmentId }, data: { hodId } });
  await tx.user.update({ where: { id: hodId }, data: { role: 'FACULTY', departmentId } });
}

const auditQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  actorId: uuid.optional(),
  action: z.string().max(100).optional(),
  entityType: z.string().max(100).optional(),
  entityId: z.string().max(100).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});
