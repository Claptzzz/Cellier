import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { colores } from './colors';

const documento = readFileSync(join(__dirname, '../../../docs/design-system.md'), 'utf8');

test('los colores son los de docs/design-system.md', () => {
  const claro: Record<string, string> = {};
  const oscuro: Record<string, string> = {};
  for (const [, token = '', c = '', o = ''] of documento.matchAll(
    /^\| `--([a-z-]+)` \| `(#\w{6})` \| `(#\w{6})` \|/gm,
  )) {
    const nombre = token.replace(/-(\w)/g, (_, letra: string) => letra.toUpperCase());
    claro[nombre] = c;
    oscuro[nombre] = o;
  }
  // Si el documento cambia de formato, que falle aquí y no pase por no encontrar nada.
  expect(Object.keys(claro)).toHaveLength(16);
  expect(colores).toEqual({ claro, oscuro });
});
