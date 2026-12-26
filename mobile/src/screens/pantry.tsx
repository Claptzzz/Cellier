import { useEffect, useState } from 'react';
import { AppState, RefreshControl, SectionList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { abrirWeb } from '@/api/web';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useHogarAbierto } from '@/household/current';
import { useYo } from '@/household/queries';
import { useDespensa } from '@/pantry/queries';
import { intentarDespertar } from '@/server/wake';
import { useTheme } from '@/theme/theme';
import { espacio, radio } from '@/theme/tokens';

import { HouseholdSwitcher } from './household-switcher';
import { LoadError } from './load-error';
import { PantryRow } from './pantry-row';
import { AvisoServidor } from './server-status';

/** La app puede pasar días abierta en segundo plano: al volver, «Vence mañana» tiene que ser cierto. */
function useHoy(): Date {
  const [hoy, setHoy] = useState(() => new Date());
  useEffect(() => {
    const suscripcion = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') setHoy(new Date());
    });
    return () => suscripcion.remove();
  }, []);
  return hoy;
}

/** «Todavía no lo sé», con la forma de las filas que van a llegar. */
function Cargando() {
  const { colores } = useTheme();
  return (
    <View style={styles.filas}>
      {(['60%', '40%', '75%', '50%'] as const).map((ancho, indice) => (
        <View
          key={ancho}
          style={[
            styles.filaVacia,
            { backgroundColor: colores.surfaceRaised, borderColor: colores.border },
          ]}
        >
          <Skeleton width={4} height={44} />
          <View style={styles.lineas}>
            <Skeleton width={ancho} label={indice === 0 ? 'Cargando la despensa' : null} />
            <Skeleton width="30%" height={12} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function Pantry() {
  const householdId = useHogarAbierto();
  const { top } = useSafeAreaInsets();
  const { colores } = useTheme();
  const { data: yo } = useYo();
  const { data, isError, refetch } = useDespensa(householdId);
  const hoy = useHoy();
  const [tirando, setTirando] = useState(false);
  const hogar = yo?.households.find(({ id }) => id === householdId);
  // Lo garantiza HouseholdGate; solo falta un instante, mientras te saca de aquí.
  if (!hogar) return null;

  const recargar = async () => {
    setTirando(true);
    // Si se durmió con la app abierta, esto es lo que hace salir el aviso de que está despertando.
    intentarDespertar();
    await refetch();
    setTirando(false);
  };
  const hay = data?.filter(({ quantity }) => quantity > 0) ?? [];
  const agotados = data?.filter(({ quantity }) => quantity <= 0) ?? [];

  return (
    // El margen va fuera de la lista: así las filas no pasan por debajo de la hora.
    <View style={[styles.pantalla, { paddingTop: top }]}>
      <SectionList
        sections={[
          { titulo: null, data: hay },
          { titulo: 'Se acabó', data: agotados },
        ].filter((seccion) => seccion.data.length > 0)}
        keyExtractor={({ id }) => id}
        renderItem={({ item }) => <PantryRow articulo={item} hoy={hoy} />}
        renderSectionHeader={({ section }) =>
          section.titulo ? (
            <View style={styles.seccion}>
              <Text variant="enfasis" accessibilityRole="header">
                {section.titulo}
              </Text>
              <Text variant="nota" tone="textMuted">
                {agotados.length === 1 ? '1 producto' : `${agotados.length} productos`}
              </Text>
            </View>
          ) : null
        }
        stickySectionHeadersEnabled={false}
        ItemSeparatorComponent={Separador}
        ListHeaderComponent={
          <View style={styles.cabecera}>
            <View style={styles.titulo}>
              <Text variant="titulo" accessibilityRole="header">
                Despensa
              </Text>
              <HouseholdSwitcher hogar={hogar} />
            </View>
            <AvisoServidor />
            {isError && (
              <LoadError
                message={
                  data
                    ? 'No pudimos actualizar la despensa. Lo que ves puede haber cambiado.'
                    : 'No pudimos cargar la despensa.'
                }
                onRetry={() => void refetch()}
              />
            )}
          </View>
        }
        ListEmptyComponent={
          data ? (
            <EmptyState
              icon="package"
              title="Tu despensa está vacía"
              description="Aquí verás lo que hay en casa, cuánto queda y qué está por vencer."
            >
              <Button
                link
                variant="secondary"
                icon="arrow-square-out"
                label="Agregar productos en la web"
                onPress={() => abrirWeb(`/h/${householdId}/pantry`)}
              />
            </EmptyState>
          ) : isError ? undefined : (
            <Cargando />
          )
        }
        refreshControl={
          <RefreshControl
            refreshing={tirando}
            onRefresh={() => void recargar()}
            colors={[colores.accent]}
            progressBackgroundColor={colores.surfaceRaised}
          />
        }
        contentContainerStyle={styles.lista}
      />
    </View>
  );
}

const Separador = () => <View style={styles.separador} />;

const styles = StyleSheet.create({
  pantalla: { flex: 1 },
  lista: { padding: espacio[4] },
  cabecera: { gap: espacio[4], paddingBottom: espacio[4] },
  titulo: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: espacio[2],
  },
  seccion: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: espacio[2],
    paddingTop: espacio[6],
    paddingBottom: espacio[2],
  },
  separador: { height: espacio[2] },
  filas: { gap: espacio[2] },
  filaVacia: {
    flexDirection: 'row',
    gap: espacio[3],
    padding: espacio[3],
    borderWidth: 1,
    borderRadius: radio.md,
  },
  lineas: { flex: 1, justifyContent: 'center', gap: espacio[2] },
});
