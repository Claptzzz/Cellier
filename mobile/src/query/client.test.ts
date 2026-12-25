import { ApiError } from '@/api/error';

import { debeReintentar } from './client';

test('un 4xx no se reintenta: va a responder lo mismo', () => {
  expect(debeReintentar(0, new ApiError(404, undefined))).toBe(false);
  expect(debeReintentar(0, new ApiError(409, undefined))).toBe(false);
});

test('un 5xx o un fallo de red se reintenta dos veces', () => {
  expect(debeReintentar(1, new ApiError(503, undefined))).toBe(true);
  expect(debeReintentar(1, new TypeError('Network request failed'))).toBe(true);
  expect(debeReintentar(2, new TypeError('Network request failed'))).toBe(false);
});
