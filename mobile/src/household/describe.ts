import type { components } from '@/api/schema';

type Hogar = components['schemas']['HouseholdSummary'];

/** «2 personas · lo administras» */
export function resumenDeHogar({ memberCount, role }: Hogar): string {
  const personas = memberCount === 1 ? '1 persona' : `${memberCount} personas`;
  return `${personas} · ${role === 'ADMIN' ? 'lo administras' : 'eres miembro'}`;
}
