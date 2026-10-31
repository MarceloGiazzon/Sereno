/** Os grupos são tamanhos positivos que somam exatamente as fichas? Só então a tela agrupa. */
export function groupsFit(count: number, groups: number[] | null): groups is number[] {
  return (
    groups !== null &&
    groups.every((size) => Number.isInteger(size) && size > 0) &&
    groups.reduce((sum, size) => sum + size, 0) === count
  );
}

/**
 * Como o bilhete embaralhado se divide na tela. No modo palavras cada ficha é uma palavra, solta. No
 * modo letras (`groups`) as fichas são letras e cada grupo é uma palavra: as letras de um grupo ficam
 * coladas, e os grupos se separam por espaço (os espaços não se mexem, só as letras).
 *
 * Um `groups` que não fecha com as fichas (resposta de outra versão) é ignorado: cada ficha fica solta.
 */
export function chunkTokens<T>(tokens: T[], groups: number[] | null): T[][] {
  if (!groupsFit(tokens.length, groups)) return tokens.map((token) => [token]);
  const out: T[][] = [];
  let at = 0;
  for (const size of groups as number[]) {
    out.push(tokens.slice(at, at + size));
    at += size;
  }
  return out;
}
