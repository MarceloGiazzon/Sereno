/**
 * Os fusos da lista de escolha. Vale qualquer nome IANA que o servidor aceite; estes são os comuns para
 * quem o Sereno atende (Brasil, América Latina, Portugal e vizinhos). Um fuso que não está aqui, mas já
 * está na playlist, entra na lista na hora de desenhar (`timezoneOptions`).
 */
export const TIMEZONES: readonly { id: string; city: string }[] = [
  { id: "America/Sao_Paulo", city: "Brasília" },
  { id: "America/Manaus", city: "Manaus" },
  { id: "America/Fortaleza", city: "Fortaleza" },
  { id: "America/Cuiaba", city: "Cuiabá" },
  { id: "America/Rio_Branco", city: "Rio Branco" },
  { id: "America/Noronha", city: "Fernando de Noronha" },
  { id: "America/Argentina/Buenos_Aires", city: "Buenos Aires" },
  { id: "America/Montevideo", city: "Montevidéu" },
  { id: "America/Asuncion", city: "Assunção" },
  { id: "America/Santiago", city: "Santiago" },
  { id: "America/La_Paz", city: "La Paz" },
  { id: "America/Lima", city: "Lima" },
  { id: "America/Bogota", city: "Bogotá" },
  { id: "America/Caracas", city: "Caracas" },
  { id: "America/Mexico_City", city: "Cidade do México" },
  { id: "America/New_York", city: "Nova York" },
  { id: "America/Chicago", city: "Chicago" },
  { id: "America/Denver", city: "Denver" },
  { id: "America/Los_Angeles", city: "Los Angeles" },
  { id: "America/Toronto", city: "Toronto" },
  { id: "Atlantic/Azores", city: "Açores" },
  { id: "Europe/Lisbon", city: "Lisboa" },
  { id: "Europe/London", city: "Londres" },
  { id: "Europe/Madrid", city: "Madri" },
  { id: "Europe/Paris", city: "Paris" },
  { id: "Europe/Berlin", city: "Berlim" },
  { id: "Europe/Rome", city: "Roma" },
  { id: "Africa/Luanda", city: "Luanda" },
  { id: "Africa/Maputo", city: "Maputo" },
  { id: "Asia/Tokyo", city: "Tóquio" },
  { id: "UTC", city: "UTC" },
];

export type TimezoneOption = { id: string; label: string };

/** As opções do `<select>`: os fusos da lista, mais o `current` se for outro, e sempre o `current` escolhido. */
export function timezoneOptions(current: string): TimezoneOption[] {
  const options = TIMEZONES.map(({ id, city }) => ({
    id,
    label: id === "UTC" ? "UTC" : `${city} (${id})`,
  }));
  return options.some((o) => o.id === current)
    ? options
    : [{ id: current, label: current }, ...options];
}
