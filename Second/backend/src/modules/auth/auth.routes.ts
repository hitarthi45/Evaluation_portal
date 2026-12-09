import { Router } from 'express';
import { AuthController } from './auth.controller.js';
import { validateBody } from '../../common/middleware/validate.middleware.js';
import { loginSchema } from './auth.validators.js';
import { authMiddleware } from '../../common/middleware/auth.middleware.js';

const router = Router();

router.post('/login', validateBody(loginSchema), AuthController.login);
router.get('/me', authMiddleware, AuthController.me);

export const authRoutes = router;
