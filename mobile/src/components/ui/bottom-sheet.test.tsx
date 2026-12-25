import { render } from '@testing-library/react-native';
import { BackHandler, Text } from 'react-native';

import { ThemeProvider } from '@/theme/theme';

import { BottomSheet } from './bottom-sheet';

const mockLlamadas: string[] = [];
let mockAlDescartar: () => void = () => {};
jest.mock('@gorhom/bottom-sheet', () => {
  const { useImperativeHandle } = jest.requireActual('react');
  return {
    BottomSheetBackdrop: () => null,
    BottomSheetScrollView: ({ children }: { children: unknown }) => children,
    BottomSheetModal: (props: { ref: unknown; onDismiss: () => void; children: unknown }) => {
      mockAlDescartar = props.onDismiss;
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
