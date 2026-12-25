import { useQuery } from '@tanstack/react-query';
import { StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { api } from '@/api/client';
import { API_URL } from '@/api/config';
import { unwrap } from '@/api/error';
import { colores } from '@/theme/colors';

// Provisional: comprueba en el teléfono el cliente generado y la revalidación al volver a la
// app. La sustituye la pantalla de referencia de los componentes.
export default function Inicio() {
  const tema = colores[useColorScheme() === 'dark' ? 'oscuro' : 'claro'];
  const salud = useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => unwrap(api.GET('/api/v1/health', { signal })),
  });

  // "Todavía no lo sé" no es "no responde": el servidor tarda unos 25 s en despertar.
  const estado = salud.isPending
    ? 'Comprobando el servidor…'
    : salud.isError
      ? `Sin respuesta correcta: ${salud.error.message}`
      : `El servidor responde: ${salud.data.status}`;
  const hora = new Date(salud.dataUpdatedAt).toLocaleTimeString('es-CL');

  return (
    <SafeAreaView style={[styles.pantalla, { backgroundColor: tema.surface }]}>
      <View style={styles.bloque}>
        <Text style={[styles.titulo, { color: tema.text }]}>Cellier</Text>
        <Text style={[styles.texto, { color: tema.text }]}>{estado}</Text>
        {salud.isSuccess && (
          <Text style={[styles.texto, { color: tema.textMuted }]}>Comprobado a las {hora}</Text>
        )}
        <Text style={[styles.texto, { color: tema.textMuted }]}>{API_URL}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1 },
  bloque: { padding: 16, gap: 8 },
  titulo: { fontSize: 24, fontWeight: '600' },
  texto: { fontSize: 15 },
});
