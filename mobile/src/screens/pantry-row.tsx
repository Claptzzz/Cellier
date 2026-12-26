import { memo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { Badge } from '@/components/ui/badge';
import { LevelBand } from '@/components/ui/level-band';
import { Text } from '@/components/ui/text';
import { abreviatura, describirFila, formatearCantidad, leerFila } from '@/pantry/describe';
import type { Articulo } from '@/pantry/queries';
import { useTheme } from '@/theme/theme';
import { espacio, radio } from '@/theme/tokens';

/** Con menos ancho que este para el nombre, la cantidad baja a su propia línea. */
const ANCHO_NOMBRE = 144;

type PantryRowProps = { articulo: Articulo; hoy: Date };

/** Con `memo`: al buscar, cada tecla vuelve a pintar la lista, y las que siguen no cambiaron. */
export const PantryRow = memo(function PantryRow({ articulo, hoy }: PantryRowProps) {
  const { colores, sombras } = useTheme();
  const { fontScale } = useWindowDimensions();
  const { product, quantity } = articulo;
  const fila = describirFila(articulo, hoy);
  const { aviso, objetivo } = fila;
  return (
    <View
      accessible
      accessibilityLabel={leerFila(articulo, fila)}
      style={[
        styles.fila,
        {
          backgroundColor: colores.surfaceRaised,
          borderColor: colores.border,
          boxShadow: sombras.canto,
        },
      ]}
    >
      {/* La fila ya dice lo mismo en su frase: sin esto, TalkBack se pararía aquí otra vez. */}
      <View style={styles.banda} importantForAccessibility="no-hide-descendants">
        <LevelBand item={product.name} state={fila.estado} level={fila.nivel} />
      </View>
      <View style={styles.cuerpo}>
        <View style={[styles.textos, { flexBasis: ANCHO_NOMBRE * fontScale }]}>
          <Text variant="enfasis">{product.name}</Text>
          {(product.category || aviso) && (
            <View style={styles.etiquetas}>
              {product.category && <Badge label={product.category} />}
              {aviso?.tono && <Badge tone={aviso.tono} label={aviso.texto} />}
              {aviso && !aviso.tono && (
                <Text variant="nota" tone="textMuted">
                  {aviso.texto}
                </Text>
              )}
            </View>
          )}
        </View>
        <View style={styles.cifras}>
          <Text variant="cifra">
            {formatearCantidad(quantity)} {abreviatura(product.unit)}
          </Text>
          {objetivo !== null && (
            <Text variant="nota" tone="textMuted">
              de {formatearCantidad(objetivo)}
            </Text>
          )}
        </View>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  fila: {
    flexDirection: 'row',
    gap: espacio[3],
    padding: espacio[3],
    borderWidth: 1,
    borderRadius: radio.md,
  },
  // En fila, para que la banda se estire a todo el alto.
  banda: { flexDirection: 'row' },
  cuerpo: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    alignContent: 'center',
    columnGap: espacio[3],
    rowGap: espacio[2],
  },
  textos: { flexGrow: 1, flexShrink: 1, gap: espacio[1] },
  etiquetas: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: espacio[2] },
  cifras: { marginLeft: 'auto', alignItems: 'flex-end' },
});
