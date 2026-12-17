# Cómo contribuir

Cada cambio va en una rama por historia, entra a `main` con un PR fusionado con **squash** y su título en formato [Conventional Commits](https://www.conventionalcommits.org/es/v1.0.0/) decide la siguiente versión. Es la misma convención que la API ([ADR 0009](https://github.com/Yerireyes/entre-todos-api/blob/main/docs/adr/0009-ramas-squash-y-versionado-automatico.md)).

1. Se crea la rama de la historia desde `main` actualizado.
2. Se hacen commits pequeños con formato Conventional Commits.
3. Se abre un PR cuyo título también sigue Conventional Commits y termina con el ID de la historia.
4. La CI valida lint, formato, tipos, tests, build, nombre de rama y título del PR.
5. Con la CI en verde y la aprobación del dueño, el PR se fusiona con squash: queda un solo commit en `main`.
6. release-please acumula esos commits en un PR de release con la versión siguiente y el `CHANGELOG.md`.
7. Al fusionar el PR de release se crean el tag `vX.Y.Z` y el GitHub Release, y eso despliega la web en producción (ver «Despliegue» en el README).

## Ramas

```
<tipo>/<módulo>/frt-<código de módulo>-<NNNN>
```

Ejemplos: `feat/families/frt-fam-0005`, `fix/auth/frt-aut-0006`, `chore/infra/frt-inf-0004`.

| Parte              | Valores                                                                      | Regla                                            |
| ------------------ | ---------------------------------------------------------------------------- | ------------------------------------------------ |
| `tipo`             | `feat`, `fix`, `chore`, `refactor`                                           | El mismo tipo que llevará el título del PR       |
| `módulo`           | `infra`, `api`, `auth`, `families`, `catalog`, `periods`, `shared`, `deploy` | Área del código que toca                         |
| `código de módulo` | `inf`, `api`, `aut`, `fam`, `cat`, `per`, `shr`, `dep`                       | Tres letras fijas por módulo                     |
| `NNNN`             | `0004`, `0005`…                                                              | Correlativo **global en el repo**, no por módulo |

- `api` es el cliente tipado y la sincronización del contrato; `shared`, los componentes y estilos comunes.
- El ID de la historia es la rama en mayúsculas, sin tipo ni módulo: `FRT-FAM-0005`.
- Los `fix` y `refactor` no planificados también toman número.
- `branch-name.yml` rechaza el PR si la rama no cumple `^(feat|fix|chore|refactor)/[a-z0-9-]+/frt-[a-z]{3}-[0-9]{4}$`.
- La rama se borra al fusionar (`gh pr merge N --squash --delete-branch`) y después también la copia local.

Las historias anteriores a esta convención usaban IDs `ET-<MÓDULO>-<NNNN>` compartidos con la API (`ET-AUT-0003` y `ET-INF-0003` en este repo) y se integraban con commit de merge; ese historial no se reescribe. La numeración sigue desde ahí: la primera historia con el formato nuevo es `FRT-INF-0004`.

## Commits

```
<tipo>(<módulo>): <descripción en minúscula, sin punto final>
```

Ejemplos: `feat(families): formulario para crear la familia`, `fix(auth): volver al login si el refresh token caducó`.

| Tipo                             | Cuándo                                      | Efecto en la versión                  | En el CHANGELOG              |
| -------------------------------- | ------------------------------------------- | ------------------------------------- | ---------------------------- |
| `feat`                           | Funcionalidad nueva para el usuario         | _minor_ (antes de 1.0: 0.1.0 → 0.2.0) | Sí, «Nuevas funcionalidades» |
| `fix`                            | Corrección de un error                      | _patch_: 0.1.0 → 0.1.1                | Sí, «Correcciones»           |
| `perf`                           | Mejora de rendimiento                       | _patch_                               | Sí, «Rendimiento»            |
| `refactor`                       | Cambio interno sin cambio de comportamiento | Ninguno                               | No                           |
| `chore`                          | CI, tests, dependencias, configuración      | Ninguno                               | No                           |
| `docs`                           | Solo documentación                          | Ninguno                               | No                           |
| `feat!` o pie `BREAKING CHANGE:` | Cambio incompatible para quien usa la app   | _major_ (antes de 1.0: _minor_)       | Sí, destacado                |

- Commits pequeños y atómicos: cada uno compila y pasa los tests.
- Los tests van en el mismo commit que el código que prueban.
- Nunca se commitean `.env`, claves ni contraseñas literales (también en tests: se generan con `crypto.randomUUID()`, ver `testPassword()`).

## Pull requests

Título: `<tipo>(<módulo>): <descripción> [FRT-XXX-NNNN]`, por ejemplo `feat(families): crear una familia [FRT-FAM-0005]`. Debe **empezar** por el tipo: con squash se convierte en el commit que lee release-please. `pr-title.yml` lo valida.

El cuerpo sigue la plantilla: qué se hizo, criterios de aceptación, cómo probarlo y contra qué versión del contrato de la API se trabajó.

## Contrato con la API

La API es la única dueña del contrato y adjunta `openapi.json` a cada GitHub Release. Aquí se generan los tipos a partir de una versión publicada:

```bash
pnpm api:sync           # último release de entre-todos-api
pnpm api:sync v0.2.0    # un release concreto
```

`src/lib/api/schema.d.ts` lleva en la primera línea la versión y el origen del contrato. Si una historia necesita algo que la API aún no publica, primero se fusiona (y se publica) el cambio en `entre-todos-api`; mientras tanto, `pnpm api:generate` lee el `openapi.json` de una copia local de la API, pero ese resultado no debería llegar a `main`.

## Versionado

Las versiones siguen [SemVer](https://semver.org/lang/es/) y las calcula [release-please](https://github.com/googleapis/release-please); nadie escribe el número a mano. La web empieza en `0.x`: el primer release es la `0.1.0` (`initial-version`), porque sin releases previos release-please ignora la versión del manifiesto y propondría la `1.0.0`.

| Archivo                         | Qué contiene                                                      |
| ------------------------------- | ----------------------------------------------------------------- |
| `release-please-config.json`    | Tags `vX.Y.Z`, título del PR de release y secciones del CHANGELOG |
| `.release-please-manifest.json` | Versión publicada actual                                          |
| `.github/workflows/release.yml` | Ejecuta release-please con el secreto `RELEASE_PLEASE_TOKEN`      |
