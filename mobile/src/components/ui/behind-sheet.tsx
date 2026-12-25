import { type ReactNode, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';

let abiertas = 0;
const oyentes = new Set<() => void>();
const cambiar = (diferencia: number) => {
  abiertas += diferencia;
  oyentes.forEach((avisar) => avisar());
};

/** La llama BottomSheet al abrirse. Devuelve lo que hay que hacer al cerrarse. */
export function ocultarLoDeDetras(): () => void {
  cambiar(1);
  return () => cambiar(-1);
}

const suscribir = (avisar: () => void) => {
  oyentes.add(avisar);
  return () => oyentes.delete(avisar);
};

/**
 * Envuelve la app. Con una hoja abierta la esconde del lector de pantalla: gorhom no lo hace, y
 * TalkBack seguiría recorriendo la pantalla tapada sin llegar a la hoja.
 */
export function BehindSheet({ children }: { children: ReactNode }) {
  const tapada = useSyncExternalStore(suscribir, () => abiertas > 0);
  return (
    <View
      style={styles.todo}
      importantForAccessibility={tapada ? 'no-hide-descendants' : 'auto'}
      testID="detras-de-la-hoja"
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ todo: { flex: 1 } });
