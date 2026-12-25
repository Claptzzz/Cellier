import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '@/api/error';
import { GoogleButton } from '@/components/google-button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { leerServidor, useServidor } from '@/server/wake';
import { type CodigoGoogle, elegirCuenta } from '@/session/google';
import { iniciarSesion } from '@/session/session';
import { useTheme } from '@/theme/theme';
import { espacio, radio } from '@/theme/tokens';

import { AvisoServidor } from './server-status';

const MENSAJES: Record<CodigoGoogle, string> = {
  ERR_SIN_CUENTA:
    'No hay ninguna cuenta de Google en este teléfono. Agrega una en los ajustes de Android e inténtalo de nuevo.',
  ERR_SIN_PLAY_SERVICES:
    'Google Play Services no está disponible en este teléfono. Actualízalo e inténtalo de nuevo.',
};

function mensajeDe(error: unknown): string | null {
  // De esto ya habla AvisoServidor, con su propio «Reintentar».
  if (leerServidor() === 'sin-respuesta') return null;
  if (error instanceof ApiError && error.status === 401) {
    return 'Google no confirmó tu cuenta. Inténtalo de nuevo.';
  }
  const codigo = error instanceof Error && 'code' in error ? String(error.code) : '';
  return codigo in MENSAJES
    ? MENSAJES[codigo as CodigoGoogle]
    : 'No pudimos iniciar tu sesión. Revisa tu conexión e inténtalo de nuevo.';
}

type Paso = 'quieto' | 'eligiendo' | 'verificando';

export function Login() {
  const { colores } = useTheme();
  const { top, bottom } = useSafeAreaInsets();
  const servidor = useServidor();
  const [paso, setPaso] = useState<Paso>('quieto');
  const [error, setError] = useState<string | null>(null);

  const entrar = async () => {
    setError(null);
    setPaso('eligiendo');
    try {
      const idToken = await elegirCuenta();
      if (idToken !== null) {
        setPaso('verificando');
        // Al abrirse la sesión, _layout.tsx cambia de pantalla.
        await iniciarSesion(idToken);
      }
    } catch (fallo) {
      setError(mensajeDe(fallo));
    } finally {
      setPaso('quieto');
    }
  };

  // Mientras despierta lo cuenta AvisoServidor: dos esperas a la vez confunden.
  const verificando = paso === 'verificando' && servidor === 'listo';

  return (
    <ScrollView
      contentContainerStyle={[
        styles.pantalla,
        { paddingTop: top + espacio[16], paddingBottom: bottom + espacio[6] },
      ]}
    >
      <View style={styles.marca}>
        <View style={[styles.icono, { backgroundColor: colores.accent }]}>
          <Icon name="package" size={26} tone="accentContrast" />
        </View>
        <Text variant="titulo" accessibilityRole="header">
          Cellier
        </Text>
        <Text tone="textMuted" style={styles.centrado}>
          La despensa compartida de tu hogar. Qué hay, cuánto queda y qué está por vencer.
        </Text>
      </View>

      <Card>
        <View style={styles.tarjeta}>
          <Text variant="enfasis">Inicia sesión para continuar</Text>
          <GoogleButton onPress={() => void entrar()} busy={paso !== 'quieto'} />
          {(verificando || error !== null) && (
            <View accessible accessibilityLiveRegion="polite" style={styles.fila}>
              {verificando ? (
                <ActivityIndicator size="small" color={colores.textMuted} />
              ) : (
                <Icon name="x-circle" tone="danger" />
              )}
              <Text tone={verificando ? 'textMuted' : 'danger'} style={styles.mensaje}>
                {verificando ? 'Verificando tu cuenta' : error}
              </Text>
            </View>
          )}
          <AvisoServidor />
        </View>
      </Card>

      <Text variant="nota" tone="textMuted" style={styles.centrado}>
        Cellier no publica nada en tu cuenta. Solo usamos tu nombre, correo y foto para
        identificarte dentro del hogar.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // Anclada arriba y no centrada: al aparecer un aviso, el botón no se mueve bajo el dedo.
  pantalla: { gap: espacio[6], paddingHorizontal: espacio[4] },
  marca: { alignItems: 'center', gap: espacio[2] },
  icono: { padding: espacio[3], marginBottom: espacio[2], borderRadius: radio.lg },
  centrado: { textAlign: 'center' },
  tarjeta: { gap: espacio[4] },
  fila: { flexDirection: 'row', alignItems: 'center', gap: espacio[2] },
  mensaje: { flex: 1 },
});
