import { prisma } from '../../common/prisma.js';
import { AppError, NotFoundError } from '../../common/errors/app-error.js';
import type { Prisma } from '@prisma/client';
import {
  CreateDepartmentInput,
  CreateProgramInput,
  CreateSemesterInput,
  CreateCourseInput,
  AssignCourseInput,
} from './academics.validators.js';

async function assignDepartmentHead(tx: Prisma.TransactionClient, facultyId: string, departmentId: string) {
  const faculty = await tx.user.findFirst({
    where: { id: facultyId, role: 'FACULTY', deletedAt: null },
    select: { id: true, departmentId: true },
  });
  if (!faculty) throw new AppError('Department head must be an active faculty account', 422);
  if (faculty.departmentId && faculty.departmentId !== departmentId) {
    throw new AppError('Selected faculty member belongs to another department', 422);
  }
  const existingAssignment = await tx.department.findFirst({
    where: { hodId: facultyId, NOT: { id: departmentId } },
    select: { id: true },
  });
  if (existingAssignment) throw new AppError('Selected faculty member already heads another department', 409);
  await tx.user.update({ where: { id: facultyId }, data: { departmentId } });
}

export class AcademicsService {
  // --- Departments ---
  static async listDepartments() {
    return prisma.department.findMany({
      include: {
        hod: {
          select: { id: true, fullName: true, email: true },
        },
        _count: {
          select: { members: true, courses: true },
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  static async createDepartment(input: CreateDepartmentInput) {
    const existing = await prisma.department.findUnique({
      where: { code: input.code },
    });
    if (existing) {
      throw new AppError('Department code already exists', 409);
    }

    return prisma.$transaction(async (tx) => {
      const department = await tx.department.create({
        data: { name: input.name, code: input.code },
      });
      if (input.hodId) {
        await assignDepartmentHead(tx, input.hodId, department.id);
        await tx.department.update({ where: { id: department.id }, data: { hodId: input.hodId } });
        return tx.department.findUniqueOrThrow({
          where: { id: department.id },
          include: { hod: { select: { id: true, fullName: true, email: true } } },
        });
      }
      return tx.department.findUniqueOrThrow({
        where: { id: department.id },
        include: { hod: { select: { id: true, fullName: true, email: true } } },
      });
    });
  }

  static async updateDepartment(id: string, input: Partial<CreateDepartmentInput>) {
    const dept = await prisma.department.findUnique({ where: { id } });
    if (!dept) throw new NotFoundError('Department not found');

    return prisma.$transaction(async (tx) => {
      if (input.hodId) await assignDepartmentHead(tx, input.hodId, id);
      return tx.department.update({
        where: { id },
        data: {
          name: input.name,
          code: input.code,
          ...(input.hodId !== undefined ? { hodId: input.hodId } : {}),
        },
        include: { hod: { select: { id: true, fullName: true, email: true } } },
      });
    });
  }

  // --- Programs ---
  static async listPrograms(departmentId?: string) {
    const where: any = {};
    if (departmentId) where.departmentId = departmentId;

    return prisma.program.findMany({
      where,
      include: {
        department: { select: { id: true, name: true, code: true } },
      },
      orderBy: { name: 'asc' },
    });
  }

  static async createProgram(input: CreateProgramInput) {
    const existing = await prisma.program.findUnique({
      where: { code: input.code },
    });
    if (existing) throw new AppError('Program code already exists', 409);

    return prisma.program.create({
      data: input,
      include: {
        department: { select: { id: true, name: true, code: true } },
      },
    });
  }

  // --- Semesters ---
  static async listSemesters() {
    return prisma.semester.findMany({
      orderBy: [{ academicYear: 'desc' }, { semesterNumber: 'asc' }],
    });
  }

  static async createSemester(input: CreateSemesterInput) {
    return prisma.semester.create({
      data: {
        ...input,
        startDate: input.startDate ? new Date(input.startDate) : null,
        endDate: input.endDate ? new Date(input.endDate) : null,
      },
    });
  }

  // --- Courses ---
  static async listCourses(filters?: {
    departmentId?: string;
    programId?: string;
    semesterNumber?: number;
  }) {
    const where: any = {};
    if (filters?.departmentId) where.departmentId = filters.departmentId;
    if (filters?.programId) where.programId = filters.programId;
    if (filters?.semesterNumber) where.semesterNumber = Number(filters.semesterNumber);

    return prisma.course.findMany({
      where,
      include: {
        department: { select: { id: true, name: true, code: true } },
        program: { select: { id: true, name: true, code: true } },
      },
      orderBy: { code: 'asc' },
    });
  }

  static async createCourse(input: CreateCourseInput) {
    const existing = await prisma.course.findUnique({
      where: { code: input.code },
    });
    if (existing) throw new AppError('Course code already exists', 409);

    return prisma.course.create({
      data: input,
      include: {
        department: { select: { id: true, name: true, code: true } },
        program: { select: { id: true, name: true, code: true } },
      },
    });
  }

  static async updateCourse(id: string, input: Partial<CreateCourseInput>) {
    const course = await prisma.course.findUnique({ where: { id } });
    if (!course) throw new NotFoundError('Course not found');

    return prisma.course.update({
      where: { id },
      data: input,
      include: {
        department: { select: { id: true, name: true, code: true } },
        program: { select: { id: true, name: true, code: true } },
      },
    });
  }

  // --- Course Allocation ---
  static async assignCourse(input: AssignCourseInput) {
    const existing = await prisma.courseFacultyAssignment.findFirst({
      where: {
        courseId: input.courseId,
        facultyId: input.facultyId,
        semesterId: input.semesterId,
        academicYear: input.academicYear,
      },
    });

    if (existing) {
      throw new AppError('Faculty is already assigned to this course for the selected semester', 409);
    }

    return prisma.courseFacultyAssignment.create({
      data: input,
      include: {
        course: true,
        faculty: { select: { id: true, fullName: true, email: true } },
        semester: true,
      },
    });
  }

  static async listFacultyCourses(facultyId: string) {
    const assignments = await prisma.courseFacultyAssignment.findMany({
      where: { facultyId },
      include: {
        course: {
          include: {
            department: { select: { id: true, name: true, code: true } },
            program: { select: { id: true, name: true, code: true } },
          },
        },
        semester: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return assignments;
  }
}
