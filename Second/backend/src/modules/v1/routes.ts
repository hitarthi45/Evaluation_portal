import type { FastifyInstance } from 'fastify';
import { registerAdminRoutes } from './admin.routes.js';
import { registerAuthRoutes } from './auth.routes.js';
import { registerSchemeRoutes } from './scheme.routes.js';
import { registerUtilityRoutes } from './utility.routes.js';
import { registerDocumentRoutes } from './documents.routes.js';
import { registerSyllabusRoutes } from './syllabus.routes.js';

export async function v1Routes(app: FastifyInstance) {
  app.register(registerAuthRoutes);
  app.register(registerSchemeRoutes);
  app.register(registerUtilityRoutes);
  app.register(registerAdminRoutes);
  app.register(registerDocumentRoutes);
  app.register(registerSyllabusRoutes);
}
