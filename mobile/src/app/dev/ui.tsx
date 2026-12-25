import type { ComponentType } from 'react';

// El require condicional, y no un import: así Metro deja la pantalla fuera del bundle de
// producción. La ruta además está protegida en _layout.tsx.
const Pantalla: ComponentType = __DEV__
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('@/screens/ui-reference') as typeof import('@/screens/ui-reference')).UiReference
  : () => null;

export default Pantalla;
