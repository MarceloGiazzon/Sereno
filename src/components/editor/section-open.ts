/**
 * Se uma seção do editor está aberta depois de a prop `forceOpen` mudar (T102). Um erro novo abre a
 * seção **uma vez**, quando `force` passa de falso para verdadeiro; daí em diante a pessoa manda: digitar
 * (que apaga o erro) não fecha a seção, e recolhê-la com o erro ainda ativo vale.
 */
export function nextOpen({
  open,
  prevForce,
  force,
}: {
  open: boolean;
  prevForce: boolean;
  force: boolean;
}): boolean {
  return force && !prevForce ? true : open;
}
