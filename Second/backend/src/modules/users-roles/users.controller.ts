import { Request, Response, NextFunction } from 'express';
import { UsersService } from './users.service.js';
import { sendSuccess } from '../../common/utils/api-response.js';

export class UsersController {
  static async list(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await UsersService.listUsers(req.query as any);
      return sendSuccess(res, result.users, 200, result.pagination);
    } catch (error) {
      next(error);
    }
  }

  static async create(req: Request, res: Response, next: NextFunction) {
    try {
      const user = await UsersService.createUser(req.body);
      return sendSuccess(res, user, 201);
    } catch (error) {
      next(error);
    }
  }

  static async getById(req: Request, res: Response, next: NextFunction) {
    try {
      const user = await UsersService.getUserById(req.params.id);
      return sendSuccess(res, user, 200);
    } catch (error) {
      next(error);
    }
  }

  static async update(req: Request, res: Response, next: NextFunction) {
    try {
      const user = await UsersService.updateUser(req.params.id, req.body);
      return sendSuccess(res, user, 200);
    } catch (error) {
      next(error);
    }
  }

  static async remove(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await UsersService.deleteUser(req.params.id);
      return sendSuccess(res, result, 200);
    } catch (error) {
      next(error);
    }
  }

  static async faculty(req: Request, res: Response, next: NextFunction) {
    try {
      const faculty = await UsersService.listFaculty(req.query.departmentId as string);
      return sendSuccess(res, faculty, 200);
    } catch (error) {
      next(error);
    }
  }
}
