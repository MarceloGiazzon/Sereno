import { cssVars } from "../shared/css";

// Os pares do protótipo (`mockup/ouvinte.html`). A capa sem imagem escolhe um deles pelo texto.
const PALETTE: readonly (readonly [string, string])[] = [
  ["#d7a47a", "#5f849b"],
  ["#a7b8a1", "#e2d4b7"],
  ["#7f9cc0", "#c9d6e3"],
  ["#b49ac2", "#e6dbe9"],
  ["#c79b8b", "#eadcd2"],
];

/** FNV-1a de 32 bits. Só espalha textos entre as cores: não é segurança, e o mesmo texto dá sempre a mesma capa. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

const initialOf = (word: string) => Array.from(word)[0] ?? "";

/**
 * Iniciais do título como no protótipo: "Luz de septiembre" → "Ls". Ignora as palavras de até duas
 * letras (de, la, of) quando sobram duas ou mais; com uma palavra só, usa as duas primeiras letras.
 */
export function initials(title: string): string {
  const all = title.split(/\s+/).filter(Boolean);
  const long = all.filter((word) => Array.from(word).length > 2);
  const words = long.length >= 2 ? long : all;
  const [first = "", second] = words;
  if (second === undefined) {
    const [a = "", b = ""] = Array.from(first);
    return a.toUpperCase() + b.toLowerCase();
  }
  return initialOf(first).toUpperCase() + initialOf(second).toLowerCase();
}

/** Capa de reserva (iniciais e cores) para uma faixa liberada. */
export function coverFallback(title: string, artist: string) {
  return {
    fallbackText: initials(title),
    colors: PALETTE[hash(`${title}\n${artist}`) % PALETTE.length]!,
  };
}

/**
 * Capa da faixa. A imagem vem de um host de terceiros: `no-referrer` para não contar a eles de qual
 * playlist veio o pedido, e só `https` (qualquer outra coisa cai no gradiente com as iniciais).
 */
export function CoverImage({
  url,
  fallbackText,
  colors,
  className,
}: {
  url: string | null;
  fallbackText: string;
  colors: readonly [string, string];
  className?: string;
}) {
  const showImage = url !== null && /^https:\/\//i.test(url);
  return (
    <span
      className={`cover${className ? ` ${className}` : ""}`}
      style={cssVars({ "--cover-a": colors[0], "--cover-b": colors[1] })}
      aria-hidden="true"
    >
      {showImage ? (
        // Não usa next/image: o host é de terceiros e não há lista de domínios para configurar.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" referrerPolicy="no-referrer" loading="lazy" />
      ) : (
        fallbackText
      )}
    </span>
  );
}
