const Entorno = require('jest-expo/src/preset/nativeEnvironment');

/** El preset cambia `fetch` por un doble. Aquí se guarda el de verdad. */
module.exports = class extends Entorno {
  async setup() {
    await super.setup();
    this.global.fetchDeVerdad = fetch;
  }
};
