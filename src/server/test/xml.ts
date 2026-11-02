// Um leitor de XML mínimo e estrito, só para os testes do feed (o projeto não tem parser de XML e
// não vai ganhar dependência por isso). Recusa o que um leitor de feed recusaria: tag sem fechar,
// fechamento trocado, `<` ou `&` soltos, entidade desconhecida e caractere fora do XML 1.0.

export interface XmlElement {
  name: string;
  attrs: Record<string, string>;
  children: XmlElement[];
  text: string; // o texto direto do elemento, já sem as entidades
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decode(raw: string, where: string): string {
  if (raw.includes("<")) throw new Error(`"<" solto em ${where}`);
  return raw.replace(/&([^;]*);?/g, (match, name: string) => {
    if (!match.endsWith(";")) throw new Error(`"&" solto em ${where}`);
    if (name in ENTITIES) return ENTITIES[name]!;
    const num = /^#(x[0-9a-fA-F]+|[0-9]+)$/.exec(name);
    if (num)
      return String.fromCodePoint(Number(name[1] === "x" ? `0${name.slice(1)}` : name.slice(1)));
    throw new Error(`entidade desconhecida &${name}; em ${where}`);
  });
}

function checkChars(xml: string) {
  for (const ch of xml) {
    const c = ch.codePointAt(0)!;
    const ok =
      c === 0x09 ||
      c === 0x0a ||
      c === 0x0d ||
      (c >= 0x20 && c <= 0xd7ff) ||
      (c >= 0xe000 && c <= 0xfffd) ||
      c >= 0x10000;
    if (!ok) throw new Error(`caractere proibido U+${c.toString(16).padStart(4, "0")}`);
  }
}

/** Lê o documento e devolve o elemento raiz; lança erro se não for XML bem formado. */
export function parseXml(xml: string): XmlElement {
  checkChars(xml);
  const body = xml.replace(/^<\?xml[^?]*\?>\s*/, "");
  const stack: XmlElement[] = [];
  let root: XmlElement | null = null;
  const tag = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+="[^"]*")*)\s*(\/?)>/g;
  let last = 0;
  for (let m = tag.exec(body); m; m = tag.exec(body)) {
    const between = body.slice(last, m.index);
    if (stack.length === 0) {
      if (between.trim()) throw new Error("texto fora do elemento raiz");
    } else stack.at(-1)!.text += decode(between, stack.at(-1)!.name);
    last = tag.lastIndex;

    const [, closing, name, rawAttrs, selfClosing] = m;
    if (closing) {
      const open = stack.pop();
      if (!open || open.name !== name) throw new Error(`fechou </${name}> sem abrir`);
      continue;
    }
    const attrs: Record<string, string> = {};
    for (const a of rawAttrs!.matchAll(/([\w:.-]+)="([^"]*)"/g)) {
      if (a[1]! in attrs) throw new Error(`atributo repetido ${a[1]}`);
      attrs[a[1]!] = decode(a[2]!, `${name}@${a[1]}`);
    }
    const element: XmlElement = { name: name!, attrs, children: [], text: "" };
    if (stack.length) stack.at(-1)!.children.push(element);
    else if (root) throw new Error("dois elementos raiz");
    else root = element;
    if (!selfClosing) stack.push(element);
  }
  if (body.slice(last).trim()) throw new Error("texto depois do elemento raiz");
  if (stack.length) throw new Error(`<${stack.at(-1)!.name}> sem fechar`);
  if (!root) throw new Error("documento vazio");
  return root;
}

/** Os filhos com um nome. */
export const childrenNamed = (el: XmlElement, name: string) =>
  el.children.filter((child) => child.name === name);
