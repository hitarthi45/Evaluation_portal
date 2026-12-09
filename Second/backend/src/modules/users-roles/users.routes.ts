import { Router } from 'express';
import { UsersController } from './users.controller.js';
import { authMiddleware } from '../../common/middleware/auth.middleware.js';
import { requireRole } from '../../common/middleware/role.middleware.js';
import { validateBody, validateQuery } from '../../common/middleware/validate.middleware.js';
import { createUserSchema, updateUserSchema, queryUsersSchema } from './users.validators.js';
import { ROLES } from '../../config/constants.js';

const router = Router();

router.use(authMiddleware);

// Faculty listing is restricted to administrators in the legacy API.
router.get('/faculty', requireRole(ROLES.ADMIN), UsersController.faculty);

// Admin-only user management
router.get('/', requireRole(ROLES.ADMIN), validateQuery(queryUsersSchema), UsersController.list);
router.post('/', requireRole(ROLES.ADMIN), validateBody(createUserSchema), UsersController.create);
router.get('/:id', requireRole(ROLES.ADMIN), UsersController.getById);
router.put('/:id', requireRole(ROLES.ADMIN), validateBody(updateUserSchema), UsersController.update);
router.delete('/:id', requireRole(ROLES.ADMIN), UsersController.remove);

export const usersRoutes = router;
