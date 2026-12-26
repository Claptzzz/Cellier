import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  KeyboardAvoidingView,
  RefreshControl,
  SectionList,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { abrirWeb } from '@/api/web';
import { anunciar } from '@/components/ui/announce';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useHogarAbierto } from '@/household/current';
import { useYo } from '@/household/queries';
import {
  categoriasDe,
  filtrar,
  type Filtros,
  type Orden,
  ordenar,
  prepararBusqueda,
} from '@/pantry/filter';
import { type Articulo, useDespensa } from '@/pantry/queries';
import { intentarDespertar } from '@/server/wake';
import { useTheme } from '@/theme/theme';
import { espacio, radio } from '@/theme/tokens';

import { HouseholdSwitcher } from './household-switcher';
import { LoadError } from './load-error';
import { PantryFilters } from './pantry-filters';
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

/**
 * Pantallas de filas montadas, contando la visible. Con las 21 de serie, cada tecla del buscador
 * rehacía decenas de filas y la pantalla se trababa.
 */
const VENTANA = 5;

const SIN_FILTROS: Filtros = { texto: '', categoria: null };
const productos = (cuantos: number) => (cuantos === 1 ? '1 producto' : `${cuantos} productos`);

/** Con la letra más grande, dejar fijo el buscador se comería la pantalla: se va con la lista. */
const LETRA_CON_BUSCADOR_FIJO = 1.3;

export function Pantry() {
  const householdId = useHogarAbierto();
  const { top } = useSafeAreaInsets();
  const { colores } = useTheme();
  const { data: yo } = useYo();
  const { data, isError, refetch } = useDespensa(householdId);
  const hoy = useHoy();
  const [tirando, setTirando] = useState(false);
  const [filtros, setFiltros] = useState(SIN_FILTROS);
  const [orden, setOrden] = useState<Orden>('nombre');
  const { fontScale } = useWindowDimensions();
  const lista = useRef<SectionList<Articulo, { titulo: string | null }>>(null);
  const callar = useRef(() => {});

  const buscables = useMemo(() => prepararBusqueda(ordenar(data ?? [], orden)), [data, orden]);
  const categorias = useMemo(() => categoriasDe(data ?? []), [data]);
  const visibles = useMemo(() => filtrar(buscables, filtros), [buscables, filtros]);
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
  const total = buscables.length;
  const filtrando = filtros.texto.trim() !== '' || filtros.categoria !== null;
  const hay = visibles.filter(({ quantity }) => quantity > 0);
  const agotados = visibles.filter(({ quantity }) => quantity <= 0);

  const cambiarFiltros = (nuevos: Filtros) => {
    setFiltros(nuevos);
    lista.current?.getScrollResponder()?.scrollTo({ y: 0, animated: false });
    // Al cambiar el filtro y no la cifra: «sigue habiendo 3» también es una respuesta. Una recarga
    // no lo dice, y mientras se escribe solo cuenta la última tecla.
    callar.current();
    callar.current = anunciar(cuantosQuedan(filtrar(buscables, nuevos).length, total));
  };
  const quitarFiltros = () => cambiarFiltros(SIN_FILTROS);

  const fijo = fontScale <= LETRA_CON_BUSCADOR_FIJO;
  const arriba = (
    <View style={styles.arriba}>
      <View style={styles.titulo}>
        <Text variant="titulo" accessibilityRole="header">
          Despensa
        </Text>
        <HouseholdSwitcher hogar={hogar} />
      </View>
      {total > 0 && (
        <Input
          label="Buscar en la despensa"
          placeholder="Leche"
          value={filtros.texto}
          onChangeText={(texto) => cambiarFiltros({ ...filtros, texto })}
          clear={{
            label: 'Borrar la búsqueda',
            onPress: () => cambiarFiltros({ ...filtros, texto: '' }),
          }}
          inputMode="search"
          returnKeyType="search"
          autoCorrect={false}
        />
      )}
    </View>
  );

  return (
    // El margen va fuera de la lista: así las filas no pasan por debajo de la hora.
    <KeyboardAvoidingView behavior="padding" style={[styles.pantalla, { paddingTop: top }]}>
      {fijo && <View style={styles.fijo}>{arriba}</View>}
      <SectionList
        ref={lista}
        windowSize={VENTANA}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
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
                {productos(agotados.length)}
              </Text>
            </View>
          ) : null
        }
        stickySectionHeadersEnabled={false}
        ItemSeparatorComponent={Separador}
        ListHeaderComponent={
          <View style={styles.cabecera}>
            {!fijo && arriba}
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
            {total > 0 && (
              <PantryFilters
                orden={orden}
                onOrden={setOrden}
                categorias={categorias}
                categoria={filtros.categoria}
                onCategoria={(categoria) => cambiarFiltros({ ...filtros, categoria })}
              />
            )}
            {filtrando && visibles.length > 0 && (
              <Text variant="nota" tone="textMuted">
                {cuantosQuedan(visibles.length, total)}
              </Text>
            )}
          </View>
        }
        ListEmptyComponent={
          total > 0 ? (
            <EmptyState
              icon="magnifying-glass"
              title="Nada encaja con esa búsqueda"
              description="Puede que esté guardado con otro nombre o en otra categoría."
            >
              <Button variant="secondary" label="Quitar filtros" onPress={quitarFiltros} />
            </EmptyState>
          ) : data ? (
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
        contentContainerStyle={[styles.lista, fijo && styles.listaBajoLoFijo]}
      />
    </KeyboardAvoidingView>
  );
}

/** Se ve y se dice igual. */
function cuantosQuedan(quedan: number, total: number): string {
  if (quedan === 0) return 'Ningún producto encaja';
  return quedan === total ? productos(total) : `${quedan} de ${productos(total)}`;
}

const Separador = () => <View style={styles.separador} />;

const styles = StyleSheet.create({
  pantalla: { flex: 1 },
  arriba: { gap: espacio[4] },
  fijo: { padding: espacio[4], paddingBottom: 0 },
  lista: { padding: espacio[4] },
  listaBajoLoFijo: { paddingTop: espacio[3] },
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
