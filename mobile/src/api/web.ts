import { Linking } from 'react-native';

import { showToast } from '@/components/ui/toast';

import { API_URL } from './config';

/** La web va en el mismo servidor que la API. El navegador tiene su propia sesión. */
export function abrirWeb(ruta: string): void {
  Linking.openURL(`${API_URL}${ruta}`).catch(() =>
    showToast('danger', {
      title: 'No se pudo abrir el navegador',
      detail: `Entra desde otro dispositivo a ${API_URL}`,
    }),
  );
}
