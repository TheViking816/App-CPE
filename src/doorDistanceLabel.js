export function doorDistanceLabel(value, { compact = false, estimated = false, showAtDoor = true } = {}) {
  if (value == null) return compact ? '--' : 'Sin dato';
  if (value === 0 && !estimated && showAtDoor) return 'Estás en puerta';
  return `${estimated ? '≈' : ''}${value}${compact ? '' : ' posiciones'}`;
}
