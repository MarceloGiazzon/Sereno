// Roda uma vez quando o servidor sobe (Next.js). O trabalho fica em `instrumentation-node.ts`, que só
// é importado no runtime Node: o build também compila este arquivo para o Edge, onde `process.exit`
// não existe.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { registerNode } = await import("./instrumentation-node");
  await registerNode();
}
