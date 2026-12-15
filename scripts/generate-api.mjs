// Genera src/lib/api/schema.d.ts (tipos de la API) desde la especificación OpenAPI del backend.
//
//   pnpm api:sync                → openapi.json adjunto al último release de entre-todos-api
//   pnpm api:sync v0.2.0         → el de ese release (necesita `gh` con sesión iniciada)
//   pnpm api:generate            → ../entre-todos-api/openapi.json (cambios aún sin publicar)
//   OPENAPI_SOURCE=http://localhost:3000/api/docs-json pnpm api:generate
//
// El archivo generado se commitea con la versión del contrato en la cabecera: así la CI y el
// build no dependen del backend y se sabe contra qué versión de la API trabaja el front.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import openapiTS, { astToString, COMMENT_HEADER } from 'openapi-typescript';

const API_REPO = 'Yerireyes/entre-todos-api';
const OUTPUT = 'src/lib/api/schema.d.ts';

const args = process.argv.slice(2);
const fromRelease = args.includes('--release');
const requestedTag = args.find((arg) => !arg.startsWith('--'));

let source;
let origin;
let cleanup = () => {};

if (fromRelease) {
  const dir = mkdtempSync(join(tmpdir(), 'entre-todos-api-'));
  cleanup = () => rmSync(dir, { recursive: true, force: true });
  try {
    // Sin tag se resuelve el último release publicado, para dejar constancia de cuál fue.
    const tag =
      requestedTag ??
      execFileSync(
        'gh',
        ['release', 'view', '-R', API_REPO, '--json', 'tagName', '-q', '.tagName'],
        {
          encoding: 'utf8',
        },
      ).trim();
    execFileSync(
      'gh',
      ['release', 'download', tag, '-R', API_REPO, '-p', 'openapi.json', '-D', dir],
      { stdio: 'inherit' },
    );
    origin = `release ${tag} de ${API_REPO}`;
  } catch {
    cleanup();
    console.error(
      `No se pudo descargar openapi.json del release ${requestedTag ?? 'más reciente'} de ${API_REPO}.\n` +
        'Comprueba que el release existe y que `gh auth status` tiene sesión.',
    );
    process.exit(1);
  }
  source = join(dir, 'openapi.json');
} else {
  source = process.env.OPENAPI_SOURCE ?? '../entre-todos-api/openapi.json';
  const isUrl = /^https?:\/\//.test(source);
  if (!isUrl && !existsSync(source)) {
    console.error(
      `No se encontró ${source}.\n` +
        'Usa `pnpm api:sync` para tomar el contrato de un release, clona entre-todos-api junto a ' +
        'este repositorio o define OPENAPI_SOURCE con la URL de la API.',
    );
    process.exit(1);
  }
  origin = `${source} (sin publicar)`;
}

try {
  const isUrl = /^https?:\/\//.test(source);
  const document = isUrl
    ? await (await fetch(source)).json()
    : JSON.parse(readFileSync(source, 'utf8'));
  const version = document?.info?.version ?? 'desconocida';

  // Se pasa el documento ya cargado, no su ruta: openapi-typescript no resuelve rutas con
  // espacios (p. ej. la carpeta temporal de Windows `C:\Users\Nombre Apellido\…`).
  const types = astToString(await openapiTS(document));
  const header = `// Contrato: entre-todos-api ${version} · origen: ${origin}\n`;
  writeFileSync(OUTPUT, header + COMMENT_HEADER + types);
  console.log(`✔ ${OUTPUT} generado con el contrato ${version}`);
} finally {
  cleanup();
}
