/**
 * Vai a outra página **recarregando-a inteira**, não pela navegação do cliente do Next: depois de entrar, sair ou
 * apagar a conta, os Server Components precisam ler o cookie da sessão de novo, e o cache do roteador ainda guardaria
 * as páginas de antes (com o cabeçalho de quem entrou ou saiu).
 */
export function navigate(path: string): void {
  window.location.assign(path);
}
