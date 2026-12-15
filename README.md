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
| Calidad       | TypeScript 6 estricto · oxlint · Prettier · GitHub Actions                              |

## Contrato con la API

Este repositorio no comparte código con el backend: comparte el **contrato**. La API publica `openapi.json` y aquí se generan los tipos:

```bash
pnpm api:generate          # lee ../entre-todos-api/openapi.json
# o desde una API levantada:
OPENAPI_SOURCE=http://localhost:3000/api/docs-json pnpm api:generate
```

El resultado (`src/lib/api/schema.d.ts`) se commitea. Si la API cambia una ruta o una respuesta, regenerar hace fallar la compilación donde el front la usa mal. Ver la decisión en el [ADR 0007 de la API](https://github.com/Yerireyes/entre-todos-api/blob/main/docs/adr/0007-repositorios-separados-y-contrato-openapi.md).

## Puesta en marcha

Requisitos: **Node 24+** y **pnpm** (`corepack enable`). Para ver datos, la API debe estar corriendo (`pnpm dev` en `entre-todos-api`).

```bash
pnpm install
pnpm dev       # http://localhost:5173  (reenvía /api a http://localhost:3000)
```

## Estructura

```
src/
├─ routes/        # una ruta por archivo (TanStack Router genera routeTree.gen.ts)
├─ components/
├─ lib/api/       # cliente tipado, consultas de TanStack Query y schema.d.ts generado
└─ main.tsx
```
