import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  BottomSheetModal,
  BottomSheetScrollView,
} from '@gorhom/bottom-sheet';
import { type ReactNode, useEffect, useRef } from 'react';
import { BackHandler, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/theme';
import { espacio, radio, tamano, VELO, VELO_OPACIDAD } from '@/theme/tokens';

import { Text } from './text';

type BottomSheetProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
};

function Velo(props: BottomSheetBackdropProps) {
  return (
    <BottomSheetBackdrop
      {...props}
      appearsOnIndex={0}
      disappearsOnIndex={-1}
      opacity={VELO_OPACIDAD}
      style={[props.style, { backgroundColor: VELO }]}
      accessibilityLabel="Cerrar"
      accessibilityHint=""
    />
  );
}

/** La única puerta a @gorhom/bottom-sheet: si hay que cambiar de librería, se cambia aquí. */
export function BottomSheet({ open, onClose, title, children }: BottomSheetProps) {
  const { colores, sombras } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const hoja = useRef<BottomSheetModal>(null);

  // Un dismiss() a una hoja que no está presentada la bloquea para siempre: los present()
  // siguientes no hacen nada (gorhom/react-native-bottom-sheet#2669). Se cierra una sola vez.
  const presentada = useRef(false);

  useEffect(() => {
    if (!open) return;
    const cerrar = () => {
      if (!presentada.current) return;
      presentada.current = false;
      hoja.current?.dismiss();
    };
    presentada.current = true;
    hoja.current?.present();
    // gorhom no escucha el botón atrás: sin esto, atrás saldría de la pantalla de debajo.
    const atras = BackHandler.addEventListener('hardwareBackPress', () => {
      cerrar();
      return true;
    });
    return () => {
      atras.remove();
      cerrar();
    };
  }, [open]);

  return (
    <BottomSheetModal
      ref={hoja}
      onDismiss={() => {
        presentada.current = false;
        onClose();
      }}
      enableDynamicSizing
      maxDynamicContentSize={height * 0.9}
      topInset={insets.top}
      backdropComponent={Velo}
      backgroundStyle={{ backgroundColor: colores.surfaceRaised, borderRadius: radio.lg }}
      handleIndicatorStyle={[styles.asa, { backgroundColor: colores.borderStrong }]}
      style={{ boxShadow: sombras.flota, borderRadius: radio.lg }}
      accessible={false}
    >
      <BottomSheetScrollView
        contentContainerStyle={[styles.contenido, { paddingBottom: insets.bottom + espacio[4] }]}
      >
        <Text variant="titulo" accessibilityRole="header" style={styles.titulo}>
          {title}
        </Text>
        {children}
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  asa: { width: 36, height: 4 },
  contenido: { gap: espacio[3], paddingHorizontal: espacio[4], paddingTop: espacio[2] },
  titulo: { fontSize: tamano.lg, lineHeight: 26 },
});
