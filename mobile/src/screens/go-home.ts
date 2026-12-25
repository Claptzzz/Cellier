import type { useRouter } from 'expo-router';

/** Vuelve a la entrada sin dejar nada debajo: ella elige el hogar, y «atrás» sale de la app. */
export function irALaEntrada(router: ReturnType<typeof useRouter>): void {
  if (router.canDismiss()) router.dismissAll();
  router.replace('/');
}
