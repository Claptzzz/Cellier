import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { performAndroidHapticsAsync } from 'expo-haptics';
import Storage from 'expo-sqlite/kv-store';
import type { ReactElement } from 'react';
import { AccessibilityInfo, StyleSheet } from 'react-native';

import { colores } from '@/theme/colors';
import { FormError } from '@/screens/form-error';
import { ThemeProvider } from '@/theme/theme';

import { Badge } from './badge';
import { Button } from './button';
import { IconButton } from './icon-button';
import { Input } from './input';
import { LevelBand } from './level-band';
import { type QuantityChange, QuantityStepper } from './quantity-stepper';
import { showToast, ToastCard } from './toast';

const pintar = (ui: ReactElement) => render(<ThemeProvider>{ui}</ThemeProvider>);
const estilo = (nodo: { props: { style?: unknown } }) =>
  StyleSheet.flatten(nodo.props.style as never) as Record<string, unknown>;

beforeEach(() => jest.clearAllMocks());

describe('Button', () => {
  test('cargando está inerte y lo anuncia', async () => {
    const onPress = jest.fn();
    await pintar(<Button label="Guardar cambios" loading onPress={onPress} />);
    const boton = screen.getByRole('button', { name: 'Guardar cambios' });
    await fireEvent.press(boton);
    expect(onPress).not.toHaveBeenCalled();
    expect(boton.props.accessibilityState).toMatchObject({ busy: true, disabled: true });
  });

  test('en oscuro, el texto del botón de peligro es el de su token', async () => {
    // En oscuro y no en claro: ahí es donde blanco o `text` no se leen (2,7:1 o menos).
    await Storage.setItem('cellier.tema', 'oscuro');
    try {
      await pintar(<Button label="Quitar Huevos" variant="danger" onPress={() => {}} />);
      expect(estilo(screen.getByText('Quitar Huevos')).color).toBe(colores.oscuro.dangerContrast);
    } finally {
      await Storage.setItem('cellier.tema', 'sistema');
    }
  });

  test('el área táctil tiene 48dp de mínimo escrito', async () => {
    await pintar(
      <>
        <Button label="Guardar cambios" onPress={() => {}} />
        <IconButton name="trash" label="Quitar Huevos" onPress={() => {}} />
      </>,
    );
    for (const boton of screen.getAllByRole('button')) {
      expect(estilo(boton).minHeight).toBe(48);
    }
  });
});

describe('QuantityStepper', () => {
  const onChange = jest.fn<void, [QuantityChange]>();
  const stepper = (value: number, extra = {}) => (
    <QuantityStepper label="Leche" unit="L" value={value} onChange={onChange} {...extra} />
  );
  const campo = () => screen.getByLabelText('Leche, en L');
  const quitar = () => screen.getByLabelText(/^Quitar/);
  const agregar = () => screen.getByLabelText(/^Agregar/);

  test('un toque es relativo, con una sola háptica', async () => {
    await pintar(stepper(2));
    await fireEvent.press(agregar());
    expect(onChange.mock.calls).toEqual([[{ value: 3, delta: 1 }]]);
    expect(performAndroidHapticsAsync).toHaveBeenCalledTimes(1);
  });

  test('quitar 1 con 0,5 en la mano registra −0,5', async () => {
    await pintar(stepper(0.5));
    await fireEvent.press(quitar());
    expect(onChange).toHaveBeenCalledWith({ value: 0, delta: -0.5 });
  });

  test('un número escrito a mano es absoluto', async () => {
    await pintar(stepper(2));
    await fireEvent.changeText(campo(), '1,5');
    expect(onChange).not.toHaveBeenCalled();
    await fireEvent(campo(), 'blur');
    expect(onChange.mock.calls).toEqual([[{ value: 1.5, delta: null }]]);
  });

  test('salir sin tocar nada no escribe nada', async () => {
    await pintar(stepper(1500));
    await fireEvent(campo(), 'focus');
    await fireEvent(campo(), 'blur');
    expect(onChange).not.toHaveBeenCalled();
  });

  test('reescribir la misma cantidad no es un cambio', async () => {
    await pintar(stepper(2));
    await fireEvent.changeText(campo(), '2,0');
    await fireEvent(campo(), 'blur');
    expect(onChange).not.toHaveBeenCalled();
  });

  test('un texto que no es un número vuelve a la cantidad que había', async () => {
    await pintar(stepper(2));
    await fireEvent.changeText(campo(), '1.500,5');
    await fireEvent(campo(), 'blur');
    expect(onChange).not.toHaveBeenCalled();
    expect(campo().props.value).toBe('2');
  });

  test('+ con un número a medio escribir parte de él y es absoluto', async () => {
    await pintar(stepper(2));
    await fireEvent.changeText(campo(), '10');
    await fireEvent.press(agregar());
    await fireEvent(campo(), 'blur');
    expect(onChange.mock.calls).toEqual([[{ value: 11, delta: null }]]);
  });

  test('una corrección del servidor se ve, sin pisar a quien escribe', async () => {
    const { rerender } = await pintar(stepper(2));
    await rerender(<ThemeProvider>{stepper(5)}</ThemeProvider>);
    expect(campo().props.value).toBe('5');
    await fireEvent.changeText(campo(), '7');
    await rerender(<ThemeProvider>{stepper(6)}</ThemeProvider>);
    expect(campo().props.value).toBe('7');
  });

  test('en el tope el botón está inerte', async () => {
    await pintar(stepper(0));
    expect(quitar().props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(quitar());
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('Badge', () => {
  test.each([
    ['ok', 'check'],
    ['warn', 'warning'],
    ['danger', 'x-circle'],
  ] as const)('%s lleva su silueta', async (tone, icono) => {
    await pintar(<Badge tone={tone} label="Estado" />);
    expect(screen.getByTestId(`icon-${icono}`, { includeHiddenElements: true })).toBeTruthy();
  });

  test('una categoría no es un estado: va sin icono', async () => {
    await pintar(<Badge label="Alacena" />);
    expect(screen.queryByTestId(/^icon-/, { includeHiddenElements: true })).toBeNull();
  });
});

describe('LevelBand', () => {
  const relleno = () => estilo(screen.getByTestId('level-band-fill'));

  test('el canal existe siempre y el color sale del estado', async () => {
    await pintar(<LevelBand item="Leche" state="warn" level={25} />);
    const canal = screen.getByTestId('level-band');
    expect(estilo(canal).backgroundColor).toBe(colores.claro.surfaceSunken);
    expect(canal.props.accessibilityLabel).toBe('Leche: 25% restante, nivel bajo');
    expect(relleno()).toMatchObject({ backgroundColor: colores.claro.warn, height: '25%' });
    // En el flujo estiraría la fila sin fin. Jest no maqueta: esto se vio en el teléfono.
    expect(relleno().position).toBe('absolute');
  });

  test('sin objetivo es neutra y no afirma un porcentaje', async () => {
    await pintar(<LevelBand item="Aceite" state="ok" level={null} />);
    expect(relleno().backgroundColor).toBe(colores.claro.borderStrong);
    expect(screen.getByTestId('level-band').props.accessibilityLabel).toBe(
      'Aceite: hay existencias, sin nivel objetivo definido',
    );
  });

  test('sin existencias no hay relleno, pero sí canal', async () => {
    await pintar(<LevelBand item="Huevos" state="empty" level={0} />);
    expect(screen.getByTestId('level-band')).toBeTruthy();
    expect(screen.queryByTestId('level-band-fill')).toBeNull();
  });
});

describe('Input', () => {
  test('el campo se anuncia con su etiqueta y su error, a 16', async () => {
    await pintar(<Input label="Código" error="Tiene 8 caracteres" required={false} />);
    const campo = screen.getByLabelText('Código (opcional)');
    expect(campo.props.accessibilityHint).toBe('Tiene 8 caracteres');
    expect(estilo(campo).fontSize).toBe(16);
    // El color solo no basta: en gris, error y pista serían iguales.
    expect(screen.getByTestId('icon-warning-circle', { includeHiddenElements: true })).toBeTruthy();
  });
});

describe('el error de un campo', () => {
  test('se dice al aparecer y al cambiar, después del eco del teclado', async () => {
    jest.useFakeTimers();
    const anunciar = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockClear();
    const campo = (error?: string) => (
      <ThemeProvider>
        <Input label="Código de ingreso" error={error} />
      </ThemeProvider>
    );
    const { rerender } = await render(campo());
    await rerender(campo('No existe.'));
    await act(() => jest.advanceTimersByTimeAsync(500));
    expect(anunciar).not.toHaveBeenCalled();
    await act(() => jest.advanceTimersByTimeAsync(1000));
    await rerender(campo('No existe.'));
    await rerender(campo('Ya eres miembro.'));
    await act(() => jest.advanceTimersByTimeAsync(1000));
    expect(anunciar.mock.calls).toEqual([['No existe.'], ['Ya eres miembro.']]);
    jest.useRealTimers();
  });

  test('el campo se nombra por su etiqueta, no por el ejemplo', async () => {
    await pintar(<Input label="Código de ingreso" placeholder="K7M2QP9X" />);
    const etiqueta = screen.getByText('Código de ingreso').props.nativeID as string;
    expect(etiqueta).toBeTruthy();
    expect(screen.getByPlaceholderText('K7M2QP9X').props.accessibilityLabelledBy).toBe(etiqueta);
  });
});

test('el fallo de un envío se dice al aparecer', async () => {
  jest.useFakeTimers();
  const anunciar = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockClear();
  await pintar(<FormError message="No pudimos crear el hogar." />);
  await act(() => jest.advanceTimersByTimeAsync(1000));
  expect(anunciar.mock.calls).toEqual([['No pudimos crear el hogar.']]);
  jest.useRealTimers();
});

describe('Toast', () => {
  test('deshacer ejecuta la acción y cierra el aviso', async () => {
    const deshacer = jest.fn();
    const cerrar = jest.fn();
    await pintar(
      <ToastCard
        tone="ok"
        title="Producto quitado"
        action={{ label: 'Deshacer', onPress: deshacer }}
        onDismiss={cerrar}
      />,
    );
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Deshacer' })));
    expect(deshacer).toHaveBeenCalledTimes(1);
    expect(cerrar).toHaveBeenCalledTimes(1);
  });

  test('se anuncia: la librería no lo hace', () => {
    const anunciar = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    showToast('danger', { title: 'No se pudo compartir', detail: 'Copia el código a mano.' });
    expect(anunciar).toHaveBeenLastCalledWith('No se pudo compartir. Copia el código a mano.');
    showToast('ok', { title: 'Producto quitado' });
    expect(anunciar).toHaveBeenLastCalledWith('Producto quitado');
  });
});
