export const AUES_COORDS = {
  lat: 43.2377,
  lng: 76.9317,
};

export function getDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function guessAlmatyArea(lat: number, lng: number): string {
  const distToAues = getDistanceMeters(lat, lng, AUES_COORDS.lat, AUES_COORDS.lng);
  if (distToAues < 450) {
    return "Район кампуса AUES (ул. Байтурсынова / Сатпаева)";
  }
  if (lat > 43.25 && lng > 76.93) {
    return "Медеуский / Алмалинский район, Алматы";
  }
  if (lat < 43.23 && lng < 76.92) {
    return "Бостандыкский район, Алматы";
  }
  if (lng < 76.89) {
    return "Ауэзовский район, Алматы";
  }
  return "г. Алматы (Бостандыкский / Алмалинский район)";
}
