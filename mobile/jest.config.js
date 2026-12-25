// Jest no carga los .env de Expo, y src/api/config.ts falla sin URL.
process.env.EXPO_PUBLIC_API_URL = 'https://api.test';

/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo/android',
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
};
