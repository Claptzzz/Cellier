import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';

import { Skeleton } from '@/components/ui/skeleton';
import { showToast } from '@/components/ui/toast';
import { HogarAbierto } from '@/household/current';
import { recordarHogar } from '@/household/last';
import { useYo } from '@/household/queries';
import { useTheme } from '@/theme/theme';

import { AccountCard } from './account-card';
import { LoadError } from './load-error';
import { Screen } from './screen';
import { AvisoServidor } from './server-status';

/** Un hogar ajeno y uno que no existe se tratan igual, con el mismo texto que el backend. */
function FueraDelHogar() {
  useEffect(() => {
    showToast('warn', { title: 'No existe ese hogar, o ya no perteneces a él.' });
  }, []);
  // La entrada elige otro hogar, o lo que toque si no queda ninguno.
  return <Redirect href="/" />;
}

/** Envuelve todo `/h/[householdId]/…`: nadie ve nada de un hogar que no está en su lista. */
export function HouseholdGate() {
  const { householdId } = useLocalSearchParams<{ householdId: string }>();
  const { colores } = useTheme();
  const yo = useYo();
  const userId = yo.data?.id;
  const esMio = yo.data?.households.some(({ id }) => id === householdId) ?? false;

  useEffect(() => {
    if (userId && esMio) recordarHogar(userId, householdId);
  }, [userId, esMio, householdId]);

  if (esMio) {
    return (
      <HogarAbierto value={householdId}>
        <Stack
          screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colores.surface } }}
        />
      </HogarAbierto>
    );
  }
  // Con una consulta en marcha, o si falló, todavía no se sabe: pudieron aceptarte hace un momento.
  if (yo.isSuccess && !yo.isFetching) return <FueraDelHogar />;
  return (
    <Screen>
      <AvisoServidor />
      {yo.isError ? (
        <LoadError message="No pudimos cargar tus hogares." onRetry={() => void yo.refetch()} />
      ) : (
        <Skeleton width="50%" height={24} label="Cargando el hogar" />
      )}
      <AccountCard />
    </Screen>
  );
}
