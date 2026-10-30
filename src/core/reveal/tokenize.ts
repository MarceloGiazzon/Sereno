/**
 * Divide o texto em palavras, colando a pontuação:
 * vírgula e ponto vão para a palavra anterior; aspas de abertura, para a seguinte.
 * Quebras de linha viram espaço (o texto original, com quebras, é exibido depois da liberação).
 */
export function tokenize(text: string, lang = "pt"): string[] {
  const out: string[] = [];
  let pending = "";
  let afterSpace = true;
  const segmenter = new Intl.Segmenter(lang, { granularity: "word" });
  // O segmentador cola o U+202F e o U+FEFF (ambos `\s` no JS) numa palavra vizinha, e o token sairia com
  // um espaço dentro. Trocar todo `\s` por um espaço comum garante que nenhum token tenha espaço (D-011).
  for (const s of segmenter.segment(text.replace(/\s/g, " "))) {
    if (s.isWordLike) {
      out.push(pending + s.segment);
      pending = "";
      afterSpace = false;
    } else if (/\S/.test(s.segment)) {
      const punct = s.segment.replace(/\s+/g, "");
      if (out.length > 0 && !afterSpace) out[out.length - 1] += punct;
      else pending += punct;
      if (/\s$/.test(s.segment)) afterSpace = true;
    } else {
      afterSpace = true;
    }
  }
  if (pending) {
    if (out.length > 0) out[out.length - 1] += pending;
    else out.push(pending); // texto só de pontuação
  }
  return out;
}
