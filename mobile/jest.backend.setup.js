// Los tests crean cuentas: antes de nada, el backend tiene que confirmar que su base es la
// efímera (EphemeralDatabase.java). Si esto falla, Jest no ejecuta ningún test.
module.exports = async () => {
  const url = process.env.EXPO_PUBLIC_API_URL;
  const abortar = (motivo) => {
    throw new Error(`${motivo} No se ha creado ni borrado nada. Mira «La sesión» en README.md.`);
  };
  const respuesta = await fetch(`${url}/api/v1/auth/test/database`).catch(() =>
    abortar(`No hay ningún backend en ${url}.`),
  );
  const cuerpo = respuesta.ok ? await respuesta.json().catch(() => null) : null;
  if (cuerpo?.ephemeral !== true) {
    abortar(
      `El backend de ${url} no confirma que su base sea la efímera (respondió ${respuesta.status}). ` +
        'O no tiene el perfil "test", o es un JAR viejo: compílalo de nuevo.',
    );
  }
};
