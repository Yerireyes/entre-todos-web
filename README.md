<p align="center">
  <img src="public/icon.svg" width="96" alt="Entre Todos" />
</p>

<h1 align="center">Entre Todos · Web</h1>

<p align="center">
  PWA de <b>Entre Todos</b>: las tareas de la casa, repartidas de forma justa.<br />
  Backend y documentación de arquitectura: <a href="https://github.com/Yerireyes/entre-todos-api">entre-todos-api</a>
</p>

---

## Stack

| Capa          | Tecnología                                                                              |
| ------------- | --------------------------------------------------------------------------------------- |
| UI            | React 19 · Tailwind CSS 4                                                               |
| Rutas y datos | TanStack Router (rutas por archivo) · TanStack Query                                    |
| API           | Cliente tipado con `openapi-fetch`; tipos generados desde el contrato OpenAPI de la API |
| Build         | Vite 8 · PWA instalable (vite-plugin-pwa)                                               |
| Calidad       | TypeScript 6 estricto · Vitest · oxlint · Prettier · GitHub Actions                     |

## Contrato con la API

Este repositorio no comparte código con el backend: comparte el **contrato**. Cada release de la API adjunta su `openapi.json` y aquí se generan los tipos de una versión concreta:

```bash
pnpm api:sync              # último release de entre-todos-api (usa gh)
pnpm api:sync v0.2.0       # un release concreto
pnpm api:generate          # cambios sin publicar: lee ../entre-todos-api/openapi.json
OPENAPI_SOURCE=http://localhost:3000/api/docs-json pnpm api:generate
```

El resultado (`src/lib/api/schema.d.ts`) se commitea y su primera línea dice contra qué versión de la API trabaja el front. Si la API cambia una ruta o una respuesta, regenerar hace fallar la compilación donde el front la usa mal. Ver la decisión en el [ADR 0007 de la API](https://github.com/Yerireyes/entre-todos-api/blob/main/docs/adr/0007-repositorios-separados-y-contrato-openapi.md).

## Sesión

- El **access token** vive solo en memoria (ni `localStorage` ni `sessionStorage`). Al recargar, la sesión se recupera con el refresh token, que está en una cookie `httpOnly` que JavaScript no puede leer.
- Un middleware de `openapi-fetch` añade el token a cada petición. Lo renueva antes de que venza y, si la API responde 401, renueva y repite la petición una vez.
- Las renovaciones simultáneas se agrupan en una sola. Un 409 (otra pestaña renovó primero) se reintenta.
- Entrar o salir en una pestaña se refleja en las demás (`BroadcastChannel`).
- Las rutas bajo `src/routes/_app/` exigen sesión: sin ella se va al login, que después vuelve a donde se quería ir (solo a rutas internas).

Diseño del lado de la API: [ADR 0008](https://github.com/Yerireyes/entre-todos-api/blob/main/docs/adr/0008-autenticacion-con-tokens-rotativos.md).

## Puesta en marcha

Requisitos: **Node 24+** y **pnpm** (`corepack enable`). Para ver datos, la API debe estar corriendo (`pnpm dev` en `entre-todos-api`).

```bash
pnpm install
pnpm dev       # http://localhost:5173  (reenvía /api a http://localhost:3000)
pnpm test      # tests de la sesión (Vitest)
```

## Despliegue

Producción está en **Vercel** y solo cambia al publicar un release: `deploy.yml` se lanza con `release: published` (o a mano desde Actions, con un tag). Despliega el código de ese tag con la Vercel CLI. El despliegue automático de Vercel desde Git está desactivado en `vercel.json` (`git.deploymentEnabled: false`), aunque el proyecto esté conectado al repositorio.

- El navegador llama a `/api` de su mismo dominio y Vercel lo reenvía a la API (el `rewrite` de `vercel.json`), porque la cookie del refresh token es `SameSite=strict`. Por eso `VITE_API_URL` se queda vacía. Si la API cambia de dominio, se cambia ese `rewrite` en un PR.
- El smoke test espera a que `/version.json` del dominio de producción diga la versión del release, y comprueba que una ruta de la SPA devuelve `index.html` y que `GET /api/v1/health` responde a través del reenvío.

Configuración del repositorio (_Settings → Secrets and variables → Actions_):

| Nombre              | Tipo     | Qué es                                                         |
| ------------------- | -------- | -------------------------------------------------------------- |
| `VERCEL_TOKEN`      | Secreto  | Token de la cuenta de Vercel                                   |
| `VERCEL_ORG_ID`     | Secreto  | _Team ID_ de la cuenta (_Settings → General_ del equipo)       |
| `VERCEL_PROJECT_ID` | Secreto  | _Project ID_ (_Settings → General_ del proyecto)               |
| `WEB_URL`           | Variable | Dominio de producción, p. ej. `https://entre-todos.vercel.app` |

## Contribuir y versiones

Ramas por historia, PRs con squash y versiones automáticas con release-please: ver [CONTRIBUTING.md](CONTRIBUTING.md).

## Estructura

```
src/
├─ routes/        # una ruta por archivo (TanStack Router genera routeTree.gen.ts)
├─ components/
├─ lib/api/       # cliente tipado, consultas de TanStack Query, errores y schema.d.ts generado
├─ lib/auth/      # sesión, middleware de tokens y redirecciones seguras
├─ lib/families/  # familias: consultas, alta, etiquetas y zonas horarias
└─ main.tsx
```
