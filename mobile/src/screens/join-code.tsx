import * as Clipboard from 'expo-clipboard';
import { Platform, Share, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { showToast } from '@/components/ui/toast';
import { useTheme } from '@/theme/theme';
import { espacio, radio, tamano } from '@/theme/tokens';

type JoinCodeProps = { code: string; householdName: string; admin: boolean };

export function JoinCode({ code, householdName, admin }: JoinCodeProps) {
  const { colores } = useTheme();
  const compartir = () =>
    Share.share({ message: `Entra a ${householdName} en Cellier con el código ${code}` }).catch(() =>
      showToast('danger', { title: 'No se pudo compartir', detail: 'Copia el código a mano.' }),
    );
  const copiar = async () => {
    try {
      await Clipboard.setStringAsync(code);
      // Desde Android 13 el sistema ya enseña lo copiado.
      if (Number(Platform.Version) < 33) showToast('ok', { title: 'Código copiado' });
    } catch {
      showToast('danger', { title: 'No se pudo copiar', detail: 'Copia el código a mano.' });
    }
  };
  return (
    <View style={styles.bloque}>
      <Text variant="enfasis">Código de ingreso</Text>
      <Text tone="textMuted">
        {admin
          ? 'Quien lo use no entra directamente: primero tendrás que aceptar su solicitud.'
          : 'Quien lo use no entra directamente: primero tiene que aceptarlo quien administra el hogar.'}
      </Text>
      {/* Deletreado: leído de corrido, un código no se entiende. */}
      <View
        accessible
        accessibilityLabel={`Código de ingreso: ${code.split('').join(' ')}`}
        style={[styles.marco, { backgroundColor: colores.surfaceSunken }]}
      >
        <Text variant="cifra" selectable style={styles.codigo}>
          {code}
        </Text>
      </View>
      <View style={styles.acciones}>
        <Button
          variant="secondary"
          icon="copy"
          label="Copiar código"
          onPress={() => void copiar()}
        />
        <Button
          variant="secondary"
          icon="share-network"
          label="Compartir código"
          onPress={() => void compartir()}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bloque: { gap: espacio[2] },
  acciones: { flexDirection: 'row', flexWrap: 'wrap', gap: espacio[2] },
  marco: { alignItems: 'center', padding: espacio[3], borderRadius: radio.md },
  codigo: { fontSize: tamano.xl, lineHeight: 30, letterSpacing: 3 },
});
