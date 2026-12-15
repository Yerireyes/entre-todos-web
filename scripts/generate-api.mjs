// Genera src/lib/api/schema.d.ts (tipos de la API) desde la especificación OpenAPI del backend.
//
//   pnpm api:generate                                   → ../entre-todos-api/openapi.json
//   OPENAPI_SOURCE=http://localhost:3000/api/docs-json pnpm api:generate
//
// El archivo generado se commitea: así la CI y el build no dependen del backend.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const source = process.env.OPENAPI_SOURCE ?? '../entre-todos-api/openapi.json';
const isUrl = /^https?:\/\//.test(source);
if (!isUrl && !existsSync(source)) {
  console.error(
    `No se encontró ${source}.\n` +
      'Clona entre-todos-api junto a este repositorio o define OPENAPI_SOURCE con la URL de la API.',
  );
  process.exit(1);
}

const output = 'src/lib/api/schema.d.ts';
execFileSync(
  process.execPath,
  ['node_modules/openapi-typescript/bin/cli.js', source, '--output', output],
  { stdio: 'inherit' },
);
