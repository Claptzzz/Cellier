// Las reglas de sesión con el código de la app y un backend de verdad. Va aparte de `npm test`
// porque necesita el backend con el perfil `test`: mira "La sesión" en README.md.
const base = require('./jest.config');

process.env.EXPO_PUBLIC_API_URL = process.env.BACKEND_URL ?? 'http://localhost:8080';

/** @type {import('jest').Config} */
module.exports = {
  ...base,
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.backend.ts'],
  globalSetup: '<rootDir>/jest.backend.setup.js',
  testEnvironment: '<rootDir>/jest.backend.environment.js',
};
