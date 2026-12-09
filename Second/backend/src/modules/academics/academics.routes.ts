import { Router } from 'express';
import { AcademicsController } from './academics.controller.js';
import { authMiddleware } from '../../common/middleware/auth.middleware.js';
import { requireRole } from '../../common/middleware/role.middleware.js';
import { validateBody } from '../../common/middleware/validate.middleware.js';
import {
  createDepartmentSchema,
  updateDepartmentSchema,
  createProgramSchema,
  createSemesterSchema,
  createCourseSchema,
  updateCourseSchema,
  assignCourseSchema,
} from './academics.validators.js';
import { ROLES } from '../../config/constants.js';

const router = Router();

router.use(authMiddleware);

// Departments
router.get('/departments', AcademicsController.listDepartments);
router.post('/departments', requireRole(ROLES.ADMIN), validateBody(createDepartmentSchema), AcademicsController.createDepartment);
router.put('/departments/:id', requireRole(ROLES.ADMIN), validateBody(updateDepartmentSchema), AcademicsController.updateDepartment);

// Programs
router.get('/programs', AcademicsController.listPrograms);
router.post('/programs', requireRole(ROLES.ADMIN), validateBody(createProgramSchema), AcademicsController.createProgram);

// Semesters
router.get('/semesters', AcademicsController.listSemesters);
router.post('/semesters', requireRole(ROLES.ADMIN), validateBody(createSemesterSchema), AcademicsController.createSemester);

// Courses
router.get('/courses', AcademicsController.listCourses);
router.post('/courses', requireRole(ROLES.ADMIN), validateBody(createCourseSchema), AcademicsController.createCourse);
router.put('/courses/:id', requireRole(ROLES.ADMIN), validateBody(updateCourseSchema), AcademicsController.updateCourse);

// Allocations
router.get('/my-courses', requireRole(ROLES.FACULTY), AcademicsController.myCourses);
router.post('/assign-course', requireRole(ROLES.ADMIN), validateBody(assignCourseSchema), AcademicsController.assignCourse);

export const academicsRoutes = router;
