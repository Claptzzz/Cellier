import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { components } from '@/api/schema';
import { anunciar } from '@/components/ui/announce';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { RadioRow } from '@/components/ui/radio-row';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { resumenDeHogar } from '@/household/describe';
import { useMisSolicitudes, useYo } from '@/household/queries';
import { hayQueVer } from '@/household/waiting';
import { useTheme } from '@/theme/theme';
import { espacio, radio, TACTO } from '@/theme/tokens';

type Hogar = components['schemas']['HouseholdSummary'];

/** El nombre del hogar abierto. Al tocarlo se cambia a otro. */
export function HouseholdSwitcher({ hogar }: { hogar: Hogar }) {
  const router = useRouter();
  const { colores } = useTheme();
  const [abierta, setAbierta] = useState(false);
  const yo = useYo();
  // Sin sondeo: la pantalla del hogar puede quedarse abierta horas, y gastaría la cuota de Azure.
  const solicitudes = useMisSolicitudes({ enabled: true, sondear: false });

  const abrir = () => {
    setAbierta(true);
    void yo.refetch();
    void solicitudes.refetch();
  };
  const irA = (ruta: '/another' | '/requests') => {
    setAbierta(false);
    router.push(ruta);
  };
  const cambiar = ({ id, name }: Hogar) => {
    setAbierta(false);
    if (id === hogar.id) return;
    // El último usado lo guarda HouseholdGate al entrar.
    router.replace({ pathname: '/h/[householdId]/pantry', params: { householdId: id } });
    anunciar(`Ahora estás en ${name}.`);
  };

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${hogar.name}. Cambiar de hogar`}
        accessibilityState={{ expanded: abierta }}
        onPress={abrir}
        style={({ pressed }) => [
          styles.chip,
          {
            backgroundColor: pressed ? colores.surfaceSunken : colores.surfaceRaised,
            borderColor: colores.borderStrong,
          },
        ]}
      >
        <Text variant="enfasis" numberOfLines={2} style={styles.nombre}>
          {hogar.name}
        </Text>
        <Icon name="caret-down" size={16} />
      </Pressable>
      <BottomSheet open={abierta} onClose={() => setAbierta(false)} title="Tus hogares">
        <View accessibilityRole="radiogroup" style={styles.lista}>
          {yo.data?.households.map((uno) => (
            <RadioRow
              key={uno.id}
              title={uno.name}
              detail={resumenDeHogar(uno)}
              checked={uno.id === hogar.id}
              onPress={() => cambiar(uno)}
            />
          ))}
        </View>
        <Button
          block
          variant="secondary"
          icon="plus"
          label="Crear o unirse a otro hogar"
          onPress={() => irA('/another')}
        />
        {solicitudes.data ? (
          hayQueVer(solicitudes.data) && (
            <Button
              block
              variant="secondary"
              label="Solicitudes enviadas"
              onPress={() => irA('/requests')}
            />
          )
        ) : solicitudes.isError ? (
          <Text tone="textMuted">No pudimos comprobar si tienes solicitudes enviadas.</Text>
        ) : (
          <Skeleton width="50%" label="Comprobando si tienes solicitudes enviadas" />
        )}
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  chip: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    minHeight: TACTO,
    flexDirection: 'row',
    alignItems: 'center',
    gap: espacio[2],
    paddingHorizontal: espacio[4],
    paddingVertical: espacio[2],
    borderWidth: 1,
    borderRadius: radio.pill,
  },
  nombre: { flexShrink: 1 },
  lista: { gap: espacio[1] },
});
