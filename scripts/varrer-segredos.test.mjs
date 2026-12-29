// v1.128 (cruzamento M7): varredura de segredo reprova credencial
// conhecida e deixa passar a chave publica anon.
import { test } from "node:test";
import assert from "node:assert/strict";
import { achadosNoTexto } from "./varrer-segredos.mjs";

const jwt = (role) => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "HS256" })}.${b64({ role, exp: 9999999999, ref: "x" })}.assinatura-falsa-123`;
};

test("padroes de credencial reprovam sem expor valor", () => {
  const casos = [
    "-----BEGIN " + "RSA PRIVATE KEY-----", // montado p/ nao disparar a propria varredura
    "chave sb_secret_" + "a".repeat(20),
    "token ghp_" + "b".repeat(36),
    "aws AKIA" + "C".repeat(16),
    "resend re_" + "d".repeat(24),
  ];
  for (const texto of casos) {
    assert.equal(achadosNoTexto(texto).length, 1, texto.slice(0, 20));
  }
});

test("jwt service_role reprova, anon publico passa", () => {
  assert.equal(achadosNoTexto(jwt("service_role")).length, 1);
  assert.equal(achadosNoTexto(jwt("anon")).length, 0);
  assert.equal(achadosNoTexto("texto comum sem segredo").length, 0);
});
