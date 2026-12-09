import { app } from './app.js';
import { ENV } from './config/env.js';
import fs from 'fs';

fs.mkdirSync(ENV.UPLOAD_DIR, { recursive: true });

void app.listen({ port: ENV.PORT, host: '0.0.0.0' }).catch((error: unknown) => {
  app.log.error(error);
  process.exitCode = 1;
});
