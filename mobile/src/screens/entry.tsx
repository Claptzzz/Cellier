import { Redirect, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { abrirWeb } from '@/api/web';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { hogarInicial } from '@/household/last';
import { useMisSolicitudes, useYo } from '@/household/queries';
import { espacio } from '@/theme/tokens';

import { AccountCard } from './account-card';
import { LoadError } from './load-error';
import { Screen } from './screen';
import { AvisoServidor } from './server-status';

/**
 * Decide a dónde va quien abre la app. «No tienes hogar» solo se dice sabiéndolo: con los hogares y
 * las solicitudes ya cargados.
 */
export function Entry() {
  const router = useRouter();
  const yo = useYo();
  const inicial = yo.data ? hogarInicial(yo.data) : null;
  const solicitudes = useMisSolicitudes(yo.data !== undefined && inicial === null);

  if (inicial) {
    return <Redirect href={{ pathname: '/h/[householdId]/home', params: { householdId: inicial } }} />;
  }
  const pendiente = solicitudes.data?.find(({ status }) => status === 'PENDING');
  return (
    <Screen>
      <Text variant="titulo" accessibilityRole="header">
        Cellier
      </Text>
      <AvisoServidor />
      <Card>
        {solicitudes.data ? (
          <View style={styles.bloque}>
            <Text variant="enfasis">
              {pendiente ? 'Tu solicitud espera respuesta' : 'Todavía no tienes un hogar'}
            </Text>
            <Text tone="textMuted">
              {pendiente
                ? `Pediste entrar a ${pendiente.householdName}. Quien lo administra tiene que aceptarte.`
                : 'Crea el tuyo, o entra en uno que ya existe con su código.'}
            </Text>
            {pendiente ? (
              <Button
                link
                variant="secondary"
                label="Ver la solicitud en la web"
                icon="arrow-square-out"
                onPress={() => abrirWeb('/onboarding/pending')}
              />
            ) : (
              <>
                <Button block label="Crear un hogar" onPress={() => router.push('/create')} />
                <Button
                  block
                  variant="secondary"
                  label="Unirse con un código"
                  onPress={() => router.push('/join')}
                />
              </>
            )}
          </View>
        ) : yo.isError ? (
          <LoadError message="No pudimos cargar tus hogares." onRetry={() => void yo.refetch()} />
        ) : solicitudes.isError ? (
          <LoadError
            message="No pudimos comprobar si tienes solicitudes enviadas."
            onRetry={() => void solicitudes.refetch()}
          />
        ) : (
          <View style={styles.bloque}>
            <Skeleton width="50%" label="Cargando tus hogares" />
            <Skeleton width="75%" />
          </View>
        )}
      </Card>
      <AccountCard />
    </Screen>
  );
}

const styles = StyleSheet.create({ bloque: { gap: espacio[2] } });
