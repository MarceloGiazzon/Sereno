// Apagar a playlist (D-006): a regra da confirmação, sem React.

/** O título como a pessoa o vê: sem espaços nas pontas e na forma composta (NFC), para "é" digitado de qualquer jeito. */
const normalize = (value: string) => value.normalize("NFC").trim();

/**
 * Pode apagar? Com título, só depois de a pessoa digitá-lo igual (maiúsculas contam: é a prova de que
 * leu o que vai perder). Um rascunho sem título não tem o que digitar nem o que perder.
 */
export function canDelete(title: string, typed: string): boolean {
  const expected = normalize(title);
  return expected === "" || normalize(typed) === expected;
}
