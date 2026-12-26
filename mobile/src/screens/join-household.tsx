import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Api } from '@/api/client';
import { ApiError, unwrap } from '@/api/error';
import { conTope } from '@/api/timeout';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { showToast } from '@/components/ui/toast';
import {
  enMayusculas,
  errorDeCodigo,
  esCodigo,
  LARGO_CODIGO,
  limpiarCodigo,
} from '@/household/join-code';
import { CLAVE_SOLICITUDES, CLAVE_YO } from '@/household/queries';
import { despertarServidor, useServidor } from '@/server/wake';
import { useApi } from '@/session/scope';
import { espacio } from '@/theme/tokens';

import { FormError } from './form-error';
import { irALaEntrada } from './go-home';
import { Screen } from './screen';
import { ScreenHeader } from './screen-header';
import { AvisoServidor } from './server-status';

const TOPE_MS = 30_000;

/** Repetirla es seguro: el servidor no admite dos pendientes en el mismo hogar. */
async function pedirIngreso(api: Api, joinCode: string) {
  await despertarServidor();
  return conTope(TOPE_MS, (signal) =>
    unwrap(api.POST('/api/v1/join-requests', { body: { joinCode }, signal })),
  );
}

export function JoinHousehold() {
  const router = useRouter();
  const api = useApi();
  const cliente = useQueryClient();
  const servidor = useServidor();
  const [codigo, setCodigo] = useState('');
  const [incompleto, setIncompleto] = useState(false);

  const solicitud = useMutation({
    mutationFn: (joinCode: string) => pedirIngreso(api, joinCode),
    onSuccess: ({ householdName }) => {
      showToast('ok', {
        title: 'Solicitud enviada',
        detail: `Quien administra ${householdName} tiene que aceptarla.`,
      });
      irALaEntrada(router);
    },
    // También al fallar: un 409 dice que lo que la app sabe de tus hogares o solicitudes es viejo.
    onSettled: () => {
      void cliente.invalidateQueries({ queryKey: CLAVE_SOLICITUDES });
      void cliente.invalidateQueries({ queryKey: CLAVE_YO });
    },
  });

  const enviar = () => {
    if (solicitud.isPending) return;
    const valido = esCodigo(codigo);
    setIncompleto(!valido);
    if (valido) solicitud.mutate(enMayusculas(codigo));
  };

  const { error } = solicitud;
  // El servidor ya explica qué pasa con el código: no existe, ya eres miembro o ya lo pediste.
  const rechazo = error instanceof ApiError && error.status < 500 ? error.message : undefined;
  const errorCampo =
    errorDeCodigo(codigo) ??
    (incompleto ? `El código tiene ${LARGO_CODIGO} caracteres.` : undefined) ??
    rechazo;

  return (
    <Screen>
      <ScreenHeader title="Unirse a un hogar" />
      <Card>
        <View style={styles.formulario}>
          <Text tone="textMuted">
            Pide el código a alguien del hogar. Quien lo administra tendrá que aceptarte.
          </Text>
          <Input
            label="Código de ingreso"
            placeholder="K7M2QP9X"
            mono
            autoFocus
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            returnKeyType="send"
            value={codigo}
            onChangeText={(texto) => {
              setCodigo(limpiarCodigo(texto));
              setIncompleto(false);
              if (!solicitud.isPending) solicitud.reset();
            }}
            onSubmitEditing={enviar}
            // Desactivarlo al enviar cerraría el teclado, y tras un error hay que poder corregir.
            submitBehavior="submit"
            hint={`${LARGO_CODIGO} letras y números. También puedes pegar el mensaje entero.`}
            error={errorCampo}
          />
          {error && !rechazo && servidor !== 'sin-respuesta' && (
            <FormError message="No pudimos enviar la solicitud. Revisa tu conexión e inténtalo de nuevo." />
          )}
          <Button
            block
            label="Enviar solicitud"
            loading={solicitud.isPending}
            onPress={enviar}
          />
          <AvisoServidor />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({ formulario: { gap: espacio[4] } });
