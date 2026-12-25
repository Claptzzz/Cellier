import { useRouter } from 'expo-router';

import { Button } from '@/components/ui/button';

/** Las dos formas de tener un hogar. */
export function StartOptions() {
  const router = useRouter();
  return (
    <>
      <Button block label="Crear un hogar" onPress={() => router.push('/create')} />
      <Button
        block
        variant="secondary"
        label="Unirse con un código"
        onPress={() => router.push('/join')}
      />
    </>
  );
}
