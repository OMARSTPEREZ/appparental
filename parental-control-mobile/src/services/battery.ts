export function percentage(level: number): number | null {
  return Number.isFinite(level) && level >= 0 && level <= 1 ? Math.round(level * 100) : null;
}

const LOW = 20;
const CRITICAL = 3;

export function batteryAlertTitle(level: number) {
  return level <= CRITICAL ? 'Kibbo · Batería crítica' : 'Kibbo · Batería baja';
}

export function batteryAlerts() {
  const previous = new Map<string, number>();
  return (id: string, level: number | null) => {
    if (level === null || !Number.isInteger(level) || level < 0 || level > 100) return false;
    const before = previous.get(id) ?? 101;
    previous.set(id, level);
    return (level <= LOW && before > LOW) || (level <= CRITICAL && before > CRITICAL);
  };
}

export function chargeLabel(state?: string) {
  switch (state) {
    case 'charging': return 'Cargando';
    case 'full': return 'Carga completa';
    case 'paused': return 'Carga pausada';
    case 'unplugged': return '';
    case 'unknown': return 'Estado no disponible';
    default: return 'Esperando lectura';
  }
}
