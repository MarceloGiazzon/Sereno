import { randomString, type RandomSource } from "./random";

/** Sem `l`, `o`, `0` e `1`: o slug às vezes é lido em voz alta ou digitado. */
const SLUG_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";

export function slugify(title: string): string {
  return title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

/** "doze-cancoes-para-atravessar-dezembro-k7qx9m2p". O sufixo aleatório impede adivinhar. */
export function makeSlug(title: string, rnd: RandomSource): string {
  const base = slugify(title) || "playlist";
  return `${base}-${randomString(8, rnd, SLUG_ALPHABET)}`;
}
