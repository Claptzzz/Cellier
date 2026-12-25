import { requireNativeModule } from 'expo';

import { GOOGLE_CLIENT_ID } from '@/api/config';

const nativo = requireNativeModule<{
  signIn(serverClientId: string): Promise<string | null>;
  clear(): Promise<void>;
}>('GoogleSignIn');

/** Los códigos de error de GoogleSignInModule.kt que la persona puede resolver. */
export type CodigoGoogle = 'ERR_SIN_CUENTA' | 'ERR_SIN_PLAY_SERVICES';

/** Abre el selector de cuentas. Da el ID token, o null si la persona lo cierra. */
export const elegirCuenta = (): Promise<string | null> => nativo.signIn(GOOGLE_CLIENT_ID);

/** Para que la próxima vez se pueda elegir otra cuenta. */
export const olvidarCuenta = (): Promise<void> => nativo.clear();
