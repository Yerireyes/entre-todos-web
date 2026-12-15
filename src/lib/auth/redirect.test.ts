import { describe, expect, it } from 'vitest';
import { HOME_AFTER_LOGIN, safeRedirect } from './redirect';

describe('safeRedirect', () => {
  it('acepta rutas internas, con búsqueda incluida', () => {
    expect(safeRedirect('/inicio')).toBe('/inicio');
    expect(safeRedirect('/familia/tareas?semana=2')).toBe('/familia/tareas?semana=2');
  });

  it.each([
    ['URL externa', 'https://malicioso.example'],
    ['URL sin protocolo', '//malicioso.example'],
    ['barra invertida', '/\\malicioso.example'],
    ['ruta relativa', 'inicio'],
    ['volver al login', '/login'],
    ['valor ausente', undefined],
  ])('rechaza %s', (_, target) => {
    expect(safeRedirect(target)).toBe(HOME_AFTER_LOGIN);
  });
});
