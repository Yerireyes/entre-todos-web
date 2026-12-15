# Entre Todos · Web

PWA (React 19 + Vite 8 + TanStack Router/Query + Tailwind 4) de una app para repartir las tareas del hogar en familia. El backend es otro repositorio (`entre-todos-api`, normalmente clonado al lado en `../entre-todos-api`). Proyecto de portafolio: prioriza arquitectura limpia sobre atajos.

## Reglas

- Toda llamada a la API pasa por `src/lib/api/client.ts` (openapi-fetch tipado). Nada de `fetch` suelto.
- `src/lib/api/schema.d.ts` es generado: no editarlo. Si la API cambió, `pnpm api:generate` y commitear.
- Las consultas viven en `src/lib/api/queries.ts` como `queryOptions` de TanStack Query.
- La lógica de negocio está en la API; el front no la duplica.
- Sesión en `src/lib/auth`: el access token solo en memoria (nunca en localStorage); `useSession()` para leerla. Rutas que exigen sesión: dentro de `src/routes/_app/`.
- Rutas por archivo en `src/routes`; `routeTree.gen.ts` lo genera el plugin.
- Textos de la interfaz en español.

## Verificación

`pnpm typecheck && pnpm test && pnpm lint && pnpm format:check && pnpm build`
