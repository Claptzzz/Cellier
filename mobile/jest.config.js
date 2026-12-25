const preset = require('jest-expo/android/jest-preset');

// Jest no carga los .env de Expo, y src/api/config.ts falla sin URL.
process.env.EXPO_PUBLIC_API_URL = 'https://api.test';
process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID = 'web.apps.googleusercontent.com';

/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo/android',
  // Sin esto recorre también android/, que un build en marcha está reescribiendo.
  roots: ['<rootDir>/src', '<rootDir>/plugins'],
  resolver: 'react-native-reanimated/jest/resolver.js',
  setupFiles: ['<rootDir>/jest.setup.js'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  // Los de Expo, más dos paquetes que solo publican módulos ES o fuente.
  transformIgnorePatterns: preset.transformIgnorePatterns.map((patron) =>
    patron.replace('(?!', '(?!phosphor-react-native|sonner-native|'),
  ),
};
