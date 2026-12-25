import { Redirect } from 'expo-router';

import { ServerStatus } from '@/screens/server-status';

// Provisional hasta que exista el inicio de sesión.
export default function Inicio() {
  return __DEV__ ? <Redirect href="/dev/ui" /> : <ServerStatus />;
}
