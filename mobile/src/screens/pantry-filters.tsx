import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { RadioRow } from '@/components/ui/radio-row';
import { type categoriasDe, type Orden, ORDENES } from '@/pantry/filter';
import { espacio } from '@/theme/tokens';

const NOMBRES: Record<Orden, string> = {
  nombre: 'Nombre',
  cantidad: 'Queda menos',
  vencimiento: 'Vence antes',
};

type PantryFiltersProps = {
  orden: Orden;
  onOrden: (orden: Orden) => void;
  /** Vacía si ningún producto tiene: entonces no hay nada que elegir y el botón no sale. */
  categorias: ReturnType<typeof categoriasDe>;
  categoria: string | null;
  onCategoria: (clave: string | null) => void;
};

/** Cada botón dice lo que está puesto, y abre sus opciones. En corto, para caber en una línea. */
export function PantryFilters({
  orden,
  onOrden,
  categorias,
  categoria,
  onCategoria,
}: PantryFiltersProps) {
  const [abierta, setAbierta] = useState<'orden' | 'categoria' | null>(null);
  const cerrar = () => setAbierta(null);
  const elegirCategoria = (clave: string | null) => {
    cerrar();
    onCategoria(clave);
  };
  const elegida = categorias.find(({ clave }) => clave === categoria);

  return (
    <View style={styles.botones}>
      <Button
        variant="secondary"
        icon="sort-ascending"
        label={NOMBRES[orden]}
        spoken={`Orden: ${NOMBRES[orden]}`}
        onPress={() => setAbierta('orden')}
      />
      {(categorias.length > 0 || categoria !== null) && (
        <Button
          variant="secondary"
          icon="funnel-simple"
          label={elegida?.nombre ?? categoria ?? 'Categoría'}
          spoken={`Categoría: ${elegida?.nombre ?? categoria ?? 'todas'}`}
          onPress={() => setAbierta('categoria')}
        />
      )}
      <BottomSheet open={abierta === 'orden'} onClose={cerrar} title="Ordenar por">
        <View accessibilityRole="radiogroup" style={styles.opciones}>
          {ORDENES.map((uno) => (
            <RadioRow
              key={uno}
              title={NOMBRES[uno]}
              checked={uno === orden}
              onPress={() => {
                cerrar();
                onOrden(uno);
              }}
            />
          ))}
        </View>
      </BottomSheet>
      <BottomSheet open={abierta === 'categoria'} onClose={cerrar} title="Categoría">
        <View accessibilityRole="radiogroup" style={styles.opciones}>
          <RadioRow
            title="Todas"
            checked={categoria === null}
            onPress={() => elegirCategoria(null)}
          />
          {categorias.map(({ clave, nombre }) => (
            <RadioRow
              key={clave}
              title={nombre}
              checked={clave === categoria}
              onPress={() => elegirCategoria(clave)}
            />
          ))}
        </View>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  botones: { flexDirection: 'row', flexWrap: 'wrap', gap: espacio[2] },
  opciones: { gap: espacio[1] },
});
