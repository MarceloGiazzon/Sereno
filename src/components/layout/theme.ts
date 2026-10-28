// Compartilhado entre o layout (servidor) e o ThemeToggle (cliente). Fica fora do ThemeToggle
// porque uma constante exportada de um módulo "use client" não chega como valor ao servidor.

export const THEME_STORAGE_KEY = "sereno-theme";

/**
 * Roda no `<head>`, antes da hidratação, para a página nascer no tema salvo e não piscar.
 * Só aceita `light` e `dark`: qualquer outro valor deixa o tema automático.
 */
export const THEME_INIT_SCRIPT = `try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;
