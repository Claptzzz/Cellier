import { useWindowDimensions, View } from 'react-native';

import { useTheme } from '@/theme/theme';
import type { TonoTexto } from '@/theme/tokens';

import {
  ArrowLeftIcon,
  ArrowSquareOutIcon,
  ArrowsClockwiseIcon,
  CaretDownIcon,
  CheckIcon,
  CopyIcon,
  FunnelSimpleIcon,
  GearIcon,
  HouseIcon,
  InfoIcon,
  MagnifyingGlassIcon,
  MinusIcon,
  PackageIcon,
  PlusIcon,
  ShareNetworkIcon,
  SortAscendingIcon,
  TrashIcon,
  TrayIcon,
  WarningIcon,
  WarningCircleIcon,
  XIcon,
  XCircleIcon,
} from './phosphor';

const ICONOS = {
  'arrow-left': ArrowLeftIcon,
  'arrow-square-out': ArrowSquareOutIcon,
  'arrows-clockwise': ArrowsClockwiseIcon,
  'caret-down': CaretDownIcon,
  check: CheckIcon,
  copy: CopyIcon,
  'funnel-simple': FunnelSimpleIcon,
  gear: GearIcon,
  house: HouseIcon,
  info: InfoIcon,
  'magnifying-glass': MagnifyingGlassIcon,
  minus: MinusIcon,
  package: PackageIcon,
  plus: PlusIcon,
  'share-network': ShareNetworkIcon,
  'sort-ascending': SortAscendingIcon,
  trash: TrashIcon,
  tray: TrayIcon,
  warning: WarningIcon,
  'warning-circle': WarningCircleIcon,
  x: XIcon,
  'x-circle': XCircleIcon,
} as const;

export type IconName = keyof typeof ICONOS;

type IconProps = { name: IconName; size?: number; tone?: TonoTexto };

/**
 * Phosphor en peso regular, el set de la web. Crece con la fuente del sistema, como el texto
 * al que acompaña. Es decorativo: el nombre accesible lo pone el control que lo contiene.
 */
export function Icon({ name, size = 20, tone = 'text' }: IconProps) {
  const { colores } = useTheme();
  const { fontScale } = useWindowDimensions();
  const Glifo = ICONOS[name];
  return (
    <View testID={`icon-${name}`} importantForAccessibility="no-hide-descendants">
      <Glifo size={Math.round(size * fontScale)} color={colores[tone]} weight="regular" />
    </View>
  );
}
