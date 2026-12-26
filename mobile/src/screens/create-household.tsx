import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ApiError } from '@/api/error';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { showToast } from '@/components/ui/toast';
import { CreacionDudosaError, crearHogar } from '@/household/create';
import { recordarHogar } from '@/household/last';
import { CLAVE_YO } from '@/household/queries';
import { useServidor } from '@/server/wake';
import { useApi } from '@/session/scope';
import { espacio } from '@/theme/tokens';

import { FormError } from './form-error';
import { irAlHogarNuevo } from './go-home';
import { Screen } from './screen';
import { ScreenHeader } from './screen-header';
import { AvisoServidor } from './server-status';

const LARGO_MAXIMO = 80;

export function CreateHousehold() {
  const router = useRouter();
  const api = useApi();
  const cliente = useQueryClient();
  const servidor = useServidor();
  const [nombre, setNombre] = useState('');
  const [sinNombre, setSinNombre] = useState(false);

  const alta = useMutation({
    mutationFn: (nombreNuevo: string) => crearHogar(api, nombreNuevo),
    onSuccess: ({ id, yo }) => {
      cliente.setQueryData(CLAVE_YO, yo);
      recordarHogar(yo.id, id);
      showToast('ok', {
        title: 'Tu hogar está listo',
        detail: 'Comparte el código con quienes viven contigo.',
      });
      irAlHogarNuevo(router, id);
    },
  });

  const enviar = () => {
    if (alta.isPending) return;
    const limpio = nombre.trim();
    setSinNombre(limpio === '');
    if (limpio !== '') alta.mutate(limpio);
  };

  const { error } = alta;
  const fallo =
    error instanceof CreacionDudosaError
      ? 'Se cortó la conexión y no sabemos si el hogar se creó. Inténtalo de nuevo: antes de crear otro, lo comprobamos.'
      : error instanceof ApiError && error.status < 500
        ? error.message
        : // De que no responda ya habla AvisoServidor.
          error && servidor !== 'sin-respuesta'
          ? 'No pudimos crear el hogar. Revisa tu conexión e inténtalo de nuevo.'
          : null;

  return (
    <Screen>
      <ScreenHeader title="Crear un hogar" />
      <Card>
        <View style={styles.formulario}>
          <Text tone="textMuted">Lo administrarás tú y podrás invitar a los demás.</Text>
          <Input
            label="Nombre del hogar"
            placeholder="Casa Rivas"
            autoFocus
            autoCapitalize="sentences"
            maxLength={LARGO_MAXIMO}
            returnKeyType="done"
            value={nombre}
            onChangeText={(texto) => {
              setNombre(texto);
              setSinNombre(false);
            }}
            onSubmitEditing={enviar}
            // Desactivarlo al enviar cerraría el teclado, y tras un error hay que poder corregir.
            submitBehavior="submit"
            error={sinNombre ? 'Ponle un nombre a tu hogar.' : undefined}
          />
          {fallo && <FormError message={fallo} />}
          <Button block label="Crear hogar" loading={alta.isPending} onPress={enviar} />
          <AvisoServidor />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({ formulario: { gap: espacio[4] } });
