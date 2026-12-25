import { focusManager, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus, Text } from 'react-native';

import { crearQueryClient } from './client';
import { conectarFoco } from './focus';

function Cantidad({ leer }: { leer: () => Promise<number> }) {
  const { data } = useQuery({ queryKey: ['cantidad'], queryFn: leer });
  return <Text>{data === undefined ? 'cargando' : `quedan ${data}`}</Text>;
}

afterEach(() => {
  jest.restoreAllMocks();
  focusManager.setFocused(undefined);
});

test('al volver a primer plano se ve lo que otro miembro consumió', async () => {
  let cambiar: (estado: AppStateStatus) => void = () => {};
  const remove = jest.fn();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_tipo, escuchar) => {
    cambiar = escuchar as typeof cambiar;
    return { remove };
  });
  const desconectar = conectarFoco();

  let enServidor = 6;
  const leer = jest.fn(async () => enServidor);
  const client = crearQueryClient();
  await render(
    <QueryClientProvider client={client}>
      <Cantidad leer={leer} />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.getByText('quedan 6')).toBeTruthy());

  await act(async () => cambiar('background'));
  enServidor = 5;
  expect(leer).toHaveBeenCalledTimes(1);

  await act(async () => cambiar('active'));
  await waitFor(() => expect(screen.getByText('quedan 5')).toBeTruthy());
  expect(leer).toHaveBeenCalledTimes(2);

  desconectar();
  expect(remove).toHaveBeenCalled();
  client.clear();
});
