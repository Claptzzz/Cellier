import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme/theme';
import { espacio, TACTO } from '@/theme/tokens';

/** Una pestaña entra aquí cuando existe su pantalla. La primera es adonde lleva «atrás». */
const PESTANAS = {
  pantry: { nombre: 'Despensa', icono: 'package' },
  home: { nombre: 'Hogar', icono: 'house' },
} as const satisfies Record<string, { nombre: string; icono: IconName }>;

type PropsDeBarra = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

function TabBar({ state, emitter, navigateToTab, insets }: PropsDeBarra) {
  const { colores } = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.barra,
        {
          paddingBottom: insets.bottom,
          backgroundColor: colores.surfaceRaised,
          borderColor: colores.border,
        },
      ]}
    >
      {state.routes.map(({ key, name }, indice) => {
        const { nombre, icono } = PESTANAS[name as keyof typeof PESTANAS];
        const activa = indice === state.index;
        const tono = activa ? 'accent' : 'textMuted';
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityLabel={nombre}
            // React Native no le dice a TalkBack cuántas pestañas hay ni cuál es esta.
            accessibilityHint={`${indice + 1} de ${state.routes.length}`}
            accessibilityState={{ selected: activa }}
            onPress={() => {
              const { defaultPrevented } = emitter.emit({
                type: 'tabPress',
                target: key,
                canPreventDefault: true,
              });
              if (!activa && !defaultPrevented) navigateToTab(key);
            }}
            style={({ pressed }) => [
              styles.pestana,
              pressed && { backgroundColor: colores.surfaceSunken },
            ]}
          >
            {/* La marca, y no solo el color: en gris las dos pestañas son iguales. */}
            <View
              style={[styles.marca, { backgroundColor: activa ? colores.accent : 'transparent' }]}
            />
            <Icon name={icono} size={24} tone={tono} />
            <Text variant="etiqueta" tone={tono}>
              {nombre}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function HouseholdTabs() {
  const { colores } = useTheme();
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colores.surface } }}
    >
      {Object.keys(PESTANAS).map((name) => (
        <Tabs.Screen key={name} name={name} />
      ))}
    </Tabs>
  );
}

const styles = StyleSheet.create({
  barra: { flexDirection: 'row', borderTopWidth: 1 },
  pestana: {
    flex: 1,
    minHeight: TACTO,
    alignItems: 'center',
    paddingHorizontal: espacio[1],
    paddingBottom: espacio[2],
    gap: espacio[1],
  },
  marca: { width: espacio[8], height: 2, marginBottom: espacio[1] },
});
