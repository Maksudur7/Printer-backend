// Refuse to start from a stale dist/ that predates required modules.
// Symptom this prevents: frontend shows "Cannot GET /v1/templates"
// because `npm start` ran an old build without the template library.
import { existsSync } from 'fs';
const required = [
  'dist/main.js',
  'dist/v1/modules/templates/templates.controller.js',
  'dist/v1/modules/template-studio/template-studio.controller.js',
  'dist/v1/modules/config/pricing.js',
];
const missing = required.filter((f) => !existsSync(f));
if (missing.length) {
  console.error('\n[SmartPrint] Backend build purano / incomplete. Missing:');
  missing.forEach((f) => console.error('  - ' + f));
  console.error('\nFix:  npm run build   tarpor   npm run start:prod');
  console.error('Dev mode:  npm run start:dev  (source theke chole, dist lage na)\n');
  process.exit(1);
}
