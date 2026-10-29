import { describe, expect, it } from "vitest";
import { isPushEndpoint, pushSubscriptionBody, pushUnsubscribeBody } from "./push-endpoint";

const FCM = "https://fcm.googleapis.com/fcm/send/dXNlcjpwYXNz_abc-123:APA91bHk";
const MOZILLA = "https://updates.push.services.mozilla.com/wpush/v2/gAAAAABk_x-y";
const APPLE = "https://web.push.apple.com/QGv1Xb2yZ-_0k9";
const WNS = "https://wns2-par02p.notify.windows.com/w/?token=BQYAAAB%2fxyz%3d";

describe("isPushEndpoint", () => {
  it.each([
    ["FCM (Chrome, Edge, Brave, Opera, Samsung)", FCM],
    ["Mozilla (Firefox)", MOZILLA],
    ["Apple (Safari, PWA do iPhone)", APPLE],
    ["Windows (WNS, Edge)", WNS],
    ["Mozilla, host raiz", "https://push.services.mozilla.com/x"],
    ["Apple, subdomínio", "https://web.sandbox.push.apple.com/abc"],
  ])("aceita %s", (_, endpoint) => {
    expect(isPushEndpoint(endpoint)).toBe(true);
  });

  it.each([
    ["http em vez de https", "http://fcm.googleapis.com/fcm/send/abc"],
    ["IP interno", "https://127.0.0.1/fcm/send/abc"],
    ["metadados da nuvem", "https://169.254.169.254/latest/meta-data/"],
    ["localhost", "https://localhost/x"],
    ["host de rede interna", "https://redis.internal/x"],
    ["IPv6", "https://[::1]/x"],
    ["host que só começa igual", "https://fcm.googleapis.com.evil.example/fcm/send/abc"],
    ["host que só termina igual", "https://evilfcm.googleapis.com/fcm/send/abc"],
    ["outro subdomínio do Google", "https://storage.googleapis.com/fcm/send/abc"],
    ["sufixo sem o ponto", "https://xnotify.windows.com/x"],
    ["Apple, só o sufixo colado", "https://evilpush.apple.com/x"],
    ["com usuário e senha", "https://user:pass@fcm.googleapis.com/fcm/send/abc"],
    ["com usuário que esconde o host", "https://fcm.googleapis.com@evil.example/x"],
    [
      "barra invertida (o url.parse antigo lê outro host)",
      "https://fcm.googleapis.com\\@evil.example/x",
    ],
    ["com porta", "https://fcm.googleapis.com:8443/fcm/send/abc"],
    ["com porta padrão escrita", "https://fcm.googleapis.com:443/fcm/send/abc"],
    ["com fragmento", "https://fcm.googleapis.com/fcm/send/abc#x"],
    ["caminho com ponto-ponto (fora da forma normal)", "https://fcm.googleapis.com/fcm/../abc"],
    ["caminho com ponto (fora da forma normal)", "https://fcm.googleapis.com/fcm/./abc"],
    ["host em maiúsculas (fora da forma normal)", "https://FCM.googleapis.com/fcm/send/abc"],
    ["ponto final no host", "https://fcm.googleapis.com./fcm/send/abc"],
    ["com espaço", "https://fcm.googleapis.com/fcm/send/a bc"],
    ["com quebra de linha", "https://fcm.googleapis.com/fcm/send/abc\nHost: evil"],
    ["host em punycode de outro site", "https://xn--fcm-googleapis-9ya.com/x"],
    ["esquema relativo", "//fcm.googleapis.com/fcm/send/abc"],
    ["javascript:", "javascript:alert(1)"],
    ["vazio", ""],
    ["só o esquema", "https://"],
    ["muito longo", `https://fcm.googleapis.com/${"a".repeat(2100)}`],
  ])("recusa %s", (_, endpoint) => {
    expect(isPushEndpoint(endpoint)).toBe(false);
  });

  it("aceita o limite de 2048 caracteres e recusa 2049", () => {
    const prefix = "https://fcm.googleapis.com/";
    expect(isPushEndpoint(prefix + "a".repeat(2048 - prefix.length))).toBe(true);
    expect(isPushEndpoint(prefix + "a".repeat(2049 - prefix.length))).toBe(false);
  });
});

// Uma chave pública P-256 (65 bytes, começa em 0x04) e um segredo de autenticação (16 bytes).
const p256dh = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString("base64url");
const auth = Buffer.alloc(16, 9).toString("base64url");
const valid = { endpoint: FCM, keys: { p256dh, auth } };

describe("pushSubscriptionBody", () => {
  it("aceita o que `PushSubscription.toJSON()` devolve, inclusive `expirationTime: null`", () => {
    expect(pushSubscriptionBody.safeParse(valid).success).toBe(true);
    expect(pushSubscriptionBody.safeParse({ ...valid, expirationTime: null }).success).toBe(true);
    expect(
      pushSubscriptionBody.safeParse({ ...valid, expirationTime: 1767225600000 }).success,
    ).toBe(true);
  });

  it("recusa endpoint de fora da lista", () => {
    const bad = { ...valid, endpoint: "https://internal.example/x" };
    expect(pushSubscriptionBody.safeParse(bad).success).toBe(false);
  });

  it("p256dh precisa ter 65 bytes e auth, 16", () => {
    const keys = (over: object) => ({ ...valid, keys: { p256dh, auth, ...over } });
    expect(
      pushSubscriptionBody.safeParse(keys({ p256dh: Buffer.alloc(64).toString("base64url") }))
        .success,
    ).toBe(false);
    expect(
      pushSubscriptionBody.safeParse(keys({ p256dh: Buffer.alloc(66).toString("base64url") }))
        .success,
    ).toBe(false);
    expect(
      pushSubscriptionBody.safeParse(keys({ auth: Buffer.alloc(15).toString("base64url") }))
        .success,
    ).toBe(false);
    expect(
      pushSubscriptionBody.safeParse(keys({ auth: Buffer.alloc(17).toString("base64url") }))
        .success,
    ).toBe(false);
  });

  it("recusa chave com caractere fora do base64url, vazia ou ausente", () => {
    const keys = (over: object) => ({ ...valid, keys: { p256dh, auth, ...over } });
    expect(pushSubscriptionBody.safeParse(keys({ auth: "a+b/".padEnd(22, "a") })).success).toBe(
      false,
    );
    expect(pushSubscriptionBody.safeParse(keys({ auth: "" })).success).toBe(false);
    expect(pushSubscriptionBody.safeParse(keys({ p256dh: undefined })).success).toBe(false);
    expect(pushSubscriptionBody.safeParse({ endpoint: FCM }).success).toBe(false);
  });

  it("recusa campo desconhecido dentro de `keys`", () => {
    expect(
      pushSubscriptionBody.safeParse({ ...valid, keys: { p256dh, auth, extra: "x" } }).success,
    ).toBe(false);
  });
});

describe("pushUnsubscribeBody", () => {
  it("pede só o endpoint, como texto de até 2048 caracteres", () => {
    expect(pushUnsubscribeBody.safeParse({ endpoint: FCM }).success).toBe(true);
    expect(pushUnsubscribeBody.safeParse({ endpoint: "" }).success).toBe(false);
    expect(pushUnsubscribeBody.safeParse({ endpoint: "x".repeat(2049) }).success).toBe(false);
    expect(pushUnsubscribeBody.safeParse({ endpoint: FCM, extra: 1 }).success).toBe(false);
    expect(pushUnsubscribeBody.safeParse({}).success).toBe(false);
  });
});
