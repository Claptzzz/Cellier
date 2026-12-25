import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { espacio } from '@/theme/tokens';

import { Screen } from './screen';
import { ScreenHeader } from './screen-header';
import { StartOptions } from './start-options';

export function AnotherHousehold() {
  return (
    <Screen>
      <ScreenHeader title="Otro hogar" />
      <Card>
        <View style={styles.bloque}>
          <Text tone="textMuted">
            Puedes tener varios. Los que ya tienes no cambian, y pasas de uno a otro desde su nombre.
          </Text>
          <StartOptions />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({ bloque: { gap: espacio[2] } });
