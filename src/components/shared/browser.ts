// Acesso ao navegador que nunca lança: a aba anônima, o armazenamento bloqueado e a área de
// transferência sem permissão são casos normais, e a página tem de funcionar sem eles.

const CHANGE_EVENT = "sereno-storage";

/** `useSyncExternalStore` de um valor que não muda durante a visita (aparelho, navegador). */
export const subscribeNever = (): (() => void) => () => {};

let storageAvailable: boolean | undefined;

/**
 * O `localStorage` funciona neste navegador? (Aba anônima e dados bloqueados dizem que não.) Para
 * não confundir "não sei o que a pessoa ouviu" com "ela não ouviu nada". Medido uma vez.
 */
export function isStorageAvailable(): boolean {
  if (storageAvailable === undefined) {
    try {
      localStorage.setItem("sereno-probe", "1");
      localStorage.removeItem("sereno-probe");
      storageAvailable = true;
    } catch {
      storageAvailable = false;
    }
  }
  return storageAvailable;
}

/** Lê uma chave do `localStorage`; `null` se não existe ou se o armazenamento está indisponível. */
export function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Grava e avisa os componentes desta aba (o evento `storage` só chega às outras abas). */
export function writeStored(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Sem armazenamento a escolha vale só nesta visita.
    return;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Lê uma chave do `sessionStorage` (vale até fechar a aba); `null` se não existe ou se o armazenamento está indisponível. */
export function readSession(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Grava no `sessionStorage`. Sem armazenamento, não faz nada. */
export function writeSession(key: string, value: string): void {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    // Sem armazenamento a marca vale só nesta visita.
  }
}

/** Apaga uma chave do `sessionStorage`. */
export function removeSession(key: string): void {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // idem
  }
}

/** `subscribe` do `useSyncExternalStore` para valores do `localStorage`. */
export function subscribeStored(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/** Plano B para quem não tem `navigator.clipboard` (página sem HTTPS, navegadores antigos). */
function copyWithSelection(text: string): boolean {
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.opacity = "0";
  // O campo temporário toma o foco: devolve-o a quem o tinha (o botão, para quem usa o teclado).
  const previous = document.activeElement as HTMLElement | null;
  document.body.appendChild(field);
  try {
    field.select();
    field.setSelectionRange(0, text.length); // o iOS ignora o `select()` sozinho
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
    previous?.focus?.();
  }
}

/** Copia para a área de transferência; `false` se o navegador não deixou. */
export async function copyText(text: string): Promise<boolean> {
  if (window.isSecureContext && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Permissão negada: tenta o plano B.
    }
  }
  return copyWithSelection(text);
}
