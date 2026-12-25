import { acotar, formatearEditable, leerCantidad } from './quantity';

test('1500 sobrevive a pintarse y volver a leerse: sin separador de miles', () => {
  expect(formatearEditable(1500)).toBe('1500');
  expect(leerCantidad(formatearEditable(1500))).toBe(1500);
  expect(leerCantidad(formatearEditable(1234.567))).toBe(1234.567);
});

test('sin ceros de relleno y con coma decimal', () => {
  expect(formatearEditable(0.5)).toBe('0,5');
});

test('acepta coma y punto decimal', () => {
  expect(leerCantidad(' 1,5 ')).toBe(1.5);
  expect(leerCantidad('1.5')).toBe(1.5);
  expect(leerCantidad(',5')).toBe(0.5);
  expect(leerCantidad('2,')).toBe(2);
});

test('lo que no es un número completo no se adivina', () => {
  for (const texto of ['', ' ', ',', '1.500,5', '12abc', '-3', '1e3', '1,2,3']) {
    expect(leerCantidad(texto)).toBeNull();
  }
});

test('acota y no arrastra ruido binario', () => {
  expect(acotar(0.1 + 0.2, 0, 10)).toBe(0.3);
  expect(acotar(-1, 0, 10)).toBe(0);
  expect(acotar(11, 0, 10)).toBe(10);
});
