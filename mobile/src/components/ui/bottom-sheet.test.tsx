import { render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, BackHandler, Text } from 'react-native';

import { ThemeProvider } from '@/theme/theme';

import { BehindSheet } from './behind-sheet';
import { BottomSheet } from './bottom-sheet';

const mockLlamadas: string[] = [];
let mockAlDescartar: () => void = () => {};
let mockAlCambiar: (indice: number) => void = () => {};
jest.mock('@gorhom/bottom-sheet', () => {
  const { useImperativeHandle } = jest.requireActual('react');
  return {
    BottomSheetBackdrop: () => null,
    BottomSheetScrollView: ({ children }: { children: unknown }) => children,
    BottomSheetModal: (props: { ref: unknown; onDismiss: () => void; onChange: (i: number) => void; children: unknown }) => {
      mockAlDescartar = props.onDismiss;
      mockAlCambiar = props.onChange;
      useImperativeHandle(props.ref, () => ({
        present: () => mockLlamadas.push('present'),
        dismiss: () => mockLlamadas.push('dismiss'),
      }));
      return props.children;
    },
  };
});

const onClose = jest.fn();
const hoja = (open: boolean) => (
  <ThemeProvider>
    <BottomSheet open={open} onClose={onClose} title="Quitar Huevos">
      <Text>Contenido</Text>
    </BottomSheet>
  </ThemeProvider>
);
let atras: () => unknown;

beforeEach(() => {
  mockLlamadas.length = 0;
  onClose.mockClear();
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_, fn) => {
    atras = () => fn({} as Parameters<typeof fn>[0]);
    return { remove: jest.fn() };
  });
});

// Un dismiss() de más bloquea la hoja de gorhom para siempre (#2669). Visto en el teléfono.
test('montarse cerrada no pide cerrar', async () => {
  await render(hoja(false));
  expect(mockLlamadas).toEqual([]);
});

test('el botón atrás se consume y cierra una sola vez', async () => {
  const { rerender } = await render(hoja(true));
  expect(atras()).toBe(true);
  mockAlDescartar();
  expect(onClose).toHaveBeenCalledTimes(1);
  await rerender(hoja(false));
  await rerender(hoja(true));
  expect(mockLlamadas).toEqual(['present', 'dismiss', 'present']);
});

test('cerrada por gesto, no se vuelve a cerrar', async () => {
  const { rerender } = await render(hoja(true));
  mockAlDescartar();
  await rerender(hoja(false));
  expect(mockLlamadas).toEqual(['present']);
});

test('cerrada desde fuera, se cierra una vez', async () => {
  const { rerender } = await render(hoja(true));
  await rerender(hoja(false));
  expect(mockLlamadas).toEqual(['present', 'dismiss']);
});

test('abierta, el lector no llega a lo de detrás; cerrada o desmontada, sí', async () => {
  const conApp = (open: boolean | null) => (
    <>
      <BehindSheet>
        <Text>La pantalla</Text>
      </BehindSheet>
      {open !== null && hoja(open)}
    </>
  );
  const { rerender } = await render(conApp(false));
  expect(screen.queryByText('La pantalla')).toBeTruthy();
  for (const despues of [false, null]) {
    await rerender(conApp(true));
    expect(screen.queryByText('La pantalla', { includeHiddenElements: false })).toBeNull();
    await rerender(conApp(despues));
    expect(screen.queryByText('La pantalla', { includeHiddenElements: false })).toBeTruthy();
  }
});

test('al desplegarse, el foco del lector va a su título; al cerrarse no', async () => {
  const mandar = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation();
  await render(hoja(true));
  mockAlCambiar(-1);
  expect(mandar).not.toHaveBeenCalled();
  mockAlCambiar(0);
  expect(mandar).toHaveBeenCalledTimes(1);
  const [destino, evento] = mandar.mock.calls[0]!;
  expect(evento).toBe('focus');
  expect((destino as unknown as { props: { accessibilityLabel: string } }).props.accessibilityLabel).toBe('Quitar Huevos');
});
