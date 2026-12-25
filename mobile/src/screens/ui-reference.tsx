import { type ReactNode, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { API_URL } from '@/api/config';
import { Badge } from '@/components/ui/badge';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { LevelBand, type LevelState } from '@/components/ui/level-band';
import { formatearEditable } from '@/components/ui/quantity';
import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { showToast } from '@/components/ui/toast';
import { intentarDespertar, useServidor } from '@/server/wake';
import { MODOS, useTheme } from '@/theme/theme';
import { espacio, tamano } from '@/theme/tokens';

import { AvisoServidor } from './server-status';

/** Las pantallas reales no dicen nada en estos dos estados. Aquí sí, para poder verlos. */
function EstadoServidor() {
  const estado = useServidor();
  if (estado === 'comprobando') return <Badge label="Comprobando el servidor" />;
  if (estado === 'listo') return <Badge tone="ok" label="El servidor responde" />;
  return null;
}

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <View style={styles.seccion}>
      <Text variant="titulo" accessibilityRole="header" style={styles.tituloSeccion}>
        {titulo}
      </Text>
      {children}
    </View>
  );
}

const lectura = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 3 });

type Articulo = {
  nombre: string;
  cantidad: number;
  unidad: string;
  objetivo: number | null;
  estado: LevelState;
  aviso?: string;
};
const ARTICULOS: readonly Articulo[] = [
  { nombre: 'Arroz', cantidad: 1500, unidad: 'g', objetivo: 2000, estado: 'ok' },
  { nombre: 'Leche entera', cantidad: 1, unidad: 'L', objetivo: 4, estado: 'warn', aviso: 'Vence mañana' },
  { nombre: 'Yogur natural', cantidad: 1, unidad: 'u', objetivo: 12, estado: 'danger', aviso: 'Vencido' },
  { nombre: 'Aceite de oliva', cantidad: 750, unidad: 'ml', objetivo: null, estado: 'ok' },
  { nombre: 'Huevos', cantidad: 0, unidad: 'u', objetivo: 12, estado: 'empty' },
];

/** Una fila de muestra: la de verdad llega con la despensa. */
function Fila({ nombre, cantidad, unidad, objetivo, estado, aviso }: Articulo) {
  return (
    <View style={styles.fila}>
      <LevelBand
        item={nombre}
        state={estado}
        level={objetivo === null ? null : (cantidad / objetivo) * 100}
      />
      <View style={styles.filaTexto}>
        <Text variant="enfasis">{nombre}</Text>
        {aviso && <Badge tone={estado === 'danger' ? 'danger' : 'warn'} label={aviso} />}
      </View>
      <View style={styles.filaCifras}>
        <Text variant="cifra">
          {lectura.format(cantidad)} {unidad}
        </Text>
        {objetivo !== null && (
          <Text variant="nota" tone="textMuted">
            de {lectura.format(objetivo)}
          </Text>
        )}
      </View>
    </View>
  );
}

/** Referencia viva de los componentes. Solo existe en desarrollo, como /dev/ui en la web. */
export function UiReference() {
  const { modo, setModo, colores } = useTheme();
  const insets = useSafeAreaInsets();
  const [nombre, setNombre] = useState('');
  const [leche, setLeche] = useState(1.5);
  const [ultimo, setUltimo] = useState('Sin cambios todavía');
  const [hoja, setHoja] = useState(false);
  const [cargando, setCargando] = useState(false);

  return (
    // El margen va fuera del scroll: así nada pasa por debajo de la hora ni de los botones.
    <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.pantalla}>
        <Text variant="titulo" accessibilityRole="header">
          Componentes
        </Text>

        <Seccion titulo="Tema">
          <View style={styles.linea}>
            {MODOS.map((opcion) => (
              <Button
                key={opcion}
                label={{ claro: 'Claro', oscuro: 'Oscuro', sistema: 'Sistema' }[opcion]}
                variant={opcion === modo ? 'primary' : 'secondary'}
                onPress={() => setModo(opcion)}
              />
            ))}
          </View>
        </Seccion>

        <Seccion titulo="Servidor">
          <EstadoServidor />
          <AvisoServidor />
          <Text variant="nota" tone="textMuted">
            {API_URL}
          </Text>
          <Button
            label="Volver a comprobar"
            variant="secondary"
            icon="arrows-clockwise"
            onPress={intentarDespertar}
          />
        </Seccion>

        <Seccion titulo="Banda de nivel">
          <Card padded={false}>
            {ARTICULOS.map((articulo, i) => (
              <View
                key={articulo.nombre}
                style={i > 0 && { borderTopWidth: 1, borderColor: colores.border }}
              >
                <Fila {...articulo} />
              </View>
            ))}
          </Card>
        </Seccion>

        <Seccion titulo="Estados y categorías">
          <View style={styles.linea}>
            <Badge tone="ok" label="Suficiente" />
            <Badge tone="warn" label="Vence pronto" />
            <Badge tone="danger" label="Vencido" />
            <Badge label="Alacena" />
            <Badge tone="accent" label="Plantilla" />
          </View>
        </Seccion>

        <Seccion titulo="Cantidad">
          <QuantityStepper
            label="Cantidad de leche"
            value={leche}
            unit="L"
            step={0.5}
            max={20}
            onChange={({ value, delta }) => {
              setLeche(value);
              setUltimo(
                delta === null
                  ? `Escrito a mano: ${formatearEditable(value)}`
                  : `Movimiento de ${formatearEditable(delta)}`,
              );
            }}
          />
          <Text variant="nota" tone="textMuted">
            {ultimo}
          </Text>
          <QuantityStepper
            label="Cantidad bloqueada"
            value={1500}
            unit="g"
            disabled
            onChange={() => {}}
          />
        </Seccion>

        <Seccion titulo="Campos">
          <Input
            label="Nombre del hogar"
            placeholder="Casa Rivas"
            hint="Lo ven todos los miembros"
            value={nombre}
            onChangeText={setNombre}
          />
          <Input
            label="Código de ingreso"
            defaultValue="K7M2"
            error="El código tiene 8 caracteres"
            autoCapitalize="characters"
            mono
          />
          <Input label="Nota" required={false} disabled defaultValue="No se puede editar" />
        </Seccion>

        <Seccion titulo="Botones">
          <Button
            block
            label="Guardar cambios"
            loading={cargando}
            onPress={() => {
              setCargando(true);
              setTimeout(() => setCargando(false), 2000);
            }}
          />
          <View style={styles.linea}>
            <Button
              label="Agregar producto"
              variant="secondary"
              icon="plus"
              onPress={() => showToast('ok', { title: 'Producto agregado', detail: 'Arroz' })}
            />
            <Button label="Deshabilitado" disabled onPress={() => {}} />
            <IconButton
              name="info"
              label="Mostrar información"
              onPress={() => showToast('info', { title: 'La despensa se comparte con tu hogar' })}
            />
            <IconButton
              name="trash"
              variant="solid"
              label="Quitar Huevos"
              onPress={() => setHoja(true)}
            />
          </View>
        </Seccion>

        <Seccion titulo="Avisos">
          <View style={styles.linea}>
            <Button
              label="Con deshacer"
              variant="secondary"
              onPress={() =>
                showToast('ok', {
                  title: 'Producto quitado',
                  detail: 'Huevos',
                  action: {
                    label: 'Deshacer',
                    onPress: () => showToast('info', { title: 'Producto recuperado' }),
                  },
                })
              }
            />
            <Button
              label="Advertencia"
              variant="secondary"
              onPress={() => showToast('warn', { title: 'La leche vence mañana' })}
            />
            <Button
              label="Error"
              variant="secondary"
              onPress={() =>
                showToast('danger', {
                  title: 'No se guardó el cambio',
                  detail: 'Revisa la conexión y vuelve a intentarlo.',
                })
              }
            />
          </View>
        </Seccion>

        <Seccion titulo="Cargando">
          <Skeleton label="Cargando" width="60%" />
          <Skeleton />
          <Skeleton width="80%" />
        </Seccion>

        <Card>
          <EmptyState
            icon="package"
            title="Tu despensa está vacía"
            description="Agrega lo que tienes en casa para saber qué falta."
          >
            <Button
              label="Agregar producto"
              icon="plus"
              onPress={() => showToast('ok', { title: 'Producto agregado', detail: 'Arroz' })}
            />
          </EmptyState>
        </Card>
      </ScrollView>

      <BottomSheet open={hoja} onClose={() => setHoja(false)} title="Quitar Huevos de la despensa">
        <Text>Se borra también su historial de movimientos. No se puede deshacer.</Text>
        <Button
          block
          label="Quitar Huevos"
          variant="danger"
          icon="trash"
          onPress={() => {
            setHoja(false);
            showToast('ok', { title: 'Producto quitado', detail: 'Huevos' });
          }}
        />
        <Button block label="Cancelar" variant="ghost" onPress={() => setHoja(false)} />
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { gap: espacio[8], padding: espacio[4] },
  seccion: { gap: espacio[3] },
  tituloSeccion: { fontSize: tamano.lg, lineHeight: 26 },
  linea: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: espacio[2] },
  fila: { flexDirection: 'row', gap: espacio[3], padding: espacio[3] },
  filaTexto: { flex: 1, gap: espacio[1], justifyContent: 'center' },
  filaCifras: { alignItems: 'flex-end', justifyContent: 'center' },
});
