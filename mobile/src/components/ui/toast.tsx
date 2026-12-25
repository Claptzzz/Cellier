import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native';
import { toast, Toaster } from 'sonner-native';

import { useTheme } from '@/theme/theme';
import { espacio, radio, TACTO, type TonoTexto } from '@/theme/tokens';

import { Icon, type IconName } from './icon';
import { IconButton } from './icon-button';
import { Text } from './text';

export type ToastTone = 'info' | 'ok' | 'warn' | 'danger';

type Aviso = {
  title: string;
  detail?: string;
  /** Para deshacer: lo reversible no se confirma antes, se deshace después. */
  action?: { label: string; onPress: () => void };
};

const TONOS: Record<ToastTone, { icono: IconName; color: TonoTexto; ms: number }> = {
  info: { icono: 'info', color: 'accent', ms: 4000 },
  ok: { icono: 'check', color: 'ok', ms: 4000 },
  warn: { icono: 'warning', color: 'warn', ms: 6000 },
  danger: { icono: 'warning-circle', color: 'danger', ms: 8000 },
};

export function ToastCard({
  tone,
  title,
  detail,
  action,
  onDismiss,
}: Aviso & { tone: ToastTone; onDismiss: () => void }) {
  const { colores, sombras } = useTheme();
  const { icono, color } = TONOS[tone];
  return (
    <View
      style={[
        styles.aviso,
        {
          backgroundColor: colores.surfaceRaised,
          borderColor: colores.border,
          boxShadow: sombras.flota,
        },
      ]}
    >
      <Icon name={icono} tone={color} />
      <View style={styles.cuerpo}>
        <Text variant="enfasis">{title}</Text>
        {detail && (
          <Text variant="nota" tone="textMuted">
            {detail}
          </Text>
        )}
        {action && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={action.label}
            onPress={() => {
              action.onPress();
              onDismiss();
            }}
            style={({ pressed }) => [
              styles.accion,
              pressed && { backgroundColor: colores.surfaceSunken },
            ]}
          >
            <Text variant="enfasis" tone="accent">
              {action.label}
            </Text>
          </Pressable>
        )}
      </View>
      <IconButton name="x" label="Descartar aviso" onPress={onDismiss} />
    </View>
  );
}

/** La única puerta a sonner-native, que sigue en 0.x. */
export function showToast(tone: ToastTone, aviso: Aviso): void {
  const id = `aviso-${++contador}`;
  toast.custom(<ToastCard tone={tone} {...aviso} onDismiss={() => toast.dismiss(id)} />, {
    id,
    duration: TONOS[tone].ms,
  });
  // sonner-native no anuncia nada, y una región viva dentro del aviso tampoco se oyó en el teléfono.
  AccessibilityInfo.announceForAccessibility([aviso.title, aviso.detail].filter(Boolean).join('. '));
}
let contador = 0;

/** Se monta una vez, en la raíz y después de las hojas, para quedar por encima de ellas. */
export function ToastHost() {
  const { esquema } = useTheme();
  // Arriba, como en la web: abajo taparía la navegación y el pulgar.
  return <Toaster position="top-center" theme={esquema === 'oscuro' ? 'dark' : 'light'} />;
}

const styles = StyleSheet.create({
  aviso: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espacio[3],
    marginHorizontal: espacio[3],
    paddingLeft: espacio[3],
    paddingRight: espacio[1],
    paddingVertical: espacio[2],
    borderWidth: 1,
    borderRadius: radio.md,
  },
  cuerpo: { flex: 1 },
  accion: {
    minHeight: TACTO,
    alignSelf: 'flex-start',
    justifyContent: 'center',
    marginLeft: -espacio[2],
    paddingHorizontal: espacio[2],
    borderRadius: radio.sm,
  },
});
