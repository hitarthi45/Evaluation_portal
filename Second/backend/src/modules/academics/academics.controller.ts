import { Request, Response, NextFunction } from 'express';
import { AcademicsService } from './academics.service.js';
import { sendSuccess } from '../../common/utils/api-response.js';

export class AcademicsController {
  // Departments
  static async listDepartments(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await AcademicsService.listDepartments();
      return sendSuccess(res, data, 200);
    } catch (error) {
      next(error);
    }
  }

  static async createDepartment(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await AcademicsService.createDepartment(req.body);
      return sendSuccess(res, data, 201);
    } catch (error) {
      next(error);
    }
  }

  static async updateDepartment(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await AcademicsService.updateDepartment(req.params.id, req.body);
      return sendSuccess(res, data, 200);
    } catch (error) {
      next(error);
    }
  }

  // Programs
  static async listPrograms(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await AcademicsService.listPrograms(req.query.departmentId as string);
      return sendSuccess(res, data, 200);
    } catch (error) {
      next(error);
    }
  }

  static async createProgram(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await AcademicsService.createProgram(req.body);
      return sendSuccess(res, data, 201);
    } catch (error) {
      next(error);
    }
  }

  // Semesters
  static async listSemesters(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await AcademicsService.listSemesters();
      return sendSuccess(res, data, 200);
    } catch (error) {
      next(error);
    }
  }

  static async createSemester(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await AcademicsService.createSemester(req.body);
      return sendSuccess(res, data, 201);
    } catch (error) {
      next(error);
    }
  }

  // Courses
  static async listCourses(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await AcademicsService.listCourses(req.query as any);
      return sendSuccess(res, data, 200);
    } catch (error) {
      next(error);
    }
  }

  static async createCourse(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await AcademicsService.createCourse(req.body);
      return sendSuccess(res, data, 201);
    } catch (error) {
      next(error);
    }
  }

  static async updateCourse(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await AcademicsService.updateCourse(req.params.id, req.body);
      return sendSuccess(res, data, 200);
    } catch (error) {
      next(error);
    }
  }

  // Allocations
  static async assignCourse(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await AcademicsService.assignCourse(req.body);
      return sendSuccess(res, data, 201);
    } catch (error) {
      next(error);
    }
  }

  static async myCourses(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await AcademicsService.listFacultyCourses(req.user!.id);
      return sendSuccess(res, data, 200);
    } catch (error) {
      next(error);
    }
  }
}
