const app = require('../app.json');
const { agregarConfigChanges } = require('./with-config-changes');

const manifiesto = (configChanges) => ({
  manifest: {
    application: [
      {
        $: { 'android:name': '.MainApplication' },
        activity: [
          {
            $: { 'android:name': '.MainActivity', 'android:configChanges': configChanges },
            'intent-filter': [
              {
                action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
                category: [{ $: { 'android:name': 'android.intent.category.LAUNCHER' } }],
              },
            ],
          },
        ],
      },
    ],
  },
});
const leer = (m) => m.manifest.application[0].activity[0].$['android:configChanges'];

test('conserva lo que ya había y no repite', () => {
  const una = agregarConfigChanges(manifiesto('keyboard|uiMode'), ['fontScale']);
  expect(leer(una)).toBe('keyboard|uiMode|fontScale');
  expect(leer(agregarConfigChanges(una, ['fontScale']))).toBe('keyboard|uiMode|fontScale');
});

test('app.json lo aplica con fontScale', () => {
  const plugin = app.expo.plugins.find((p) => p[0] === './plugins/with-config-changes');
  expect(plugin?.[1].valores).toContain('fontScale');
});
