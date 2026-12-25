const app = require('../app.json');
const { usarFirmaPropia } = require('./with-signing');

// El trozo de la plantilla de Expo 58 que importa.
const plantilla = `android {
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            signingConfig signingConfigs.debug
        }
    }
}
`;

test('no queda rastro de la clave pública de la plantilla', () => {
  const gradle = usarFirmaPropia(plantilla);
  expect(gradle).not.toMatch(/debug\.keystore|androiddebugkey|'android'/);
  expect(gradle).toContain("findProperty('CELLIER_KEYSTORE')");
});

test('solo cambia la firma: los tipos de build siguen igual', () => {
  const tipos = (gradle) => gradle.slice(gradle.indexOf('    buildTypes {'));
  expect(tipos(usarFirmaPropia(plantilla))).toBe(tipos(plantilla));
});

test('se puede aplicar dos veces', () => {
  const una = usarFirmaPropia(plantilla);
  expect(usarFirmaPropia(una)).toBe(una);
});

test('si la plantilla cambia, falla en vez de dejar la clave pública', () => {
  expect(() => usarFirmaPropia(plantilla.replace('signingConfigs {', 'firmas {'))).toThrow(
    'with-signing',
  );
});

test('app.json lo aplica', () => {
  expect(app.expo.plugins).toContain('./plugins/with-signing');
});
