import type { Href, useRouter } from 'expo-router';

type Router = ReturnType<typeof useRouter>;

/** Abre una pantalla sin dejar debajo ninguna de las anteriores. */
function empezarEn(router: Router, destino: Href): void {
  if (router.canDismiss()) router.dismissAll();
  router.replace(destino);
}

/** Vuelve a la entrada, que elige el hogar. «Atrás» sale de la app. */
export function irALaEntrada(router: Router): void {
  empezarEn(router, '/');
}

/** Un hogar recién creado se abre en Hogar, donde está el código que hay que compartir. */
export function irAlHogarNuevo(router: Router, householdId: string): void {
  empezarEn(router, { pathname: '/h/[householdId]/home', params: { householdId } });
}
