const app = require('../app.json');
const { comprobarEntornoRelease } = require('./with-release-env');

const plantilla = 'android {\n}\n\ndependencies {\n}\n';

test('añade la comprobación sin tocar lo que había', () => {
  const gradle = comprobarEntornoRelease(plantilla);
  expect(gradle.startsWith(plantilla)).toBe(true);
  expect(gradle).toContain("environmentVariablesPrefixedBy('EXPO_PUBLIC_')");
  expect(gradle).toContain('finalizedBy(comprobarEntorno)');
});

test('el Groovy sale con sus $ y sin restos de JavaScript', () => {
  const gradle = comprobarEntornoRelease(plantilla);
  expect(gradle).toContain('"${apk.name} no lleva');
  expect(gradle).not.toMatch(/\\\$|undefined/);
});

test('se puede aplicar dos veces', () => {
  const una = comprobarEntornoRelease(plantilla);
  expect(comprobarEntornoRelease(una)).toBe(una);
});

test('app.json lo aplica', () => {
  expect(app.expo.plugins).toContain('./plugins/with-release-env');
});
