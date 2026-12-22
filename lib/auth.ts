import * as oidc from "openid-client";
import { EncryptJWT, jwtDecrypt } from "jose";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { Failure, member, setting, teamId } from "./db";
export function origin() {
  const u = new URL(setting("STUDIO_ORIGIN"));
  if (
    u.origin !== setting("STUDIO_ORIGIN") ||
    !(
      u.protocol === "https:" ||
      (!process.env.VERCEL && ["localhost", "127.0.0.1"].includes(u.hostname))
    )
  )
    throw new Error("Invalid origin");
  return u.origin;
}
export function ensureWrite(r: Request) {
  if (
    r.headers.get("origin") !== origin() ||
    r.headers.get("content-type")?.split(";")[0] !== "application/json" ||
    r.headers.get("x-studio") !== "1"
  )
    throw new Failure(403, "请求来源无效");
}
function key() {
  const secret = setting("STUDIO_COOKIE_SECRET");
  if (secret.length < 40) throw new Error("Invalid signing configuration");
  return createHash("sha256").update(secret).digest();
}
const cookieName = (kind: string) =>
  (origin().startsWith("https:") ? "__Host-" : "") + "studio_" + kind;
export async function seal(
  kind: string,
  props: Record<string, string>,
  ttl: number,
) {
  return new EncryptJWT({ ...props, team: teamId() })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuedAt()
    .setIssuer(origin())
    .setAudience(kind)
    .setExpirationTime(Math.floor(Date.now() / 1000) + ttl)
    .encrypt(key());
}
export async function unseal(kind: string, token: string) {
  const { payload } = await jwtDecrypt(token, key(), {
    issuer: origin(),
    audience: kind,
    keyManagementAlgorithms: ["dir"],
    contentEncryptionAlgorithms: ["A256GCM"],
    requiredClaims: ["exp", "iat"],
  });
  if (payload.team !== teamId()) throw new Error("Wrong team");
  return payload;
}
export async function writeCookie(
  kind: string,
  props: Record<string, string>,
  ttl: number,
) {
  const jar = await cookies();
  jar.set(cookieName(kind), ttl ? await seal(kind, props, ttl) : "", {
    path: "/",
    secure: origin().startsWith("https:"),
    httpOnly: true,
    sameSite: "lax",
    maxAge: ttl,
  });
}
export async function readCookie(kind: string) {
  const jar = await cookies();
  const token = jar.get(cookieName(kind))?.value;
  if (!token) throw new Failure(401, "请登录 Prompthon");
  try {
    return await unseal(kind, token);
  } catch {
    throw new Failure(401, "登录已过期，请重新登录");
  }
}
export async function current() {
  const p = await readCookie("session");
  if (!p.sub) throw new Failure(401, "请登录 Prompthon");
  return member(p.sub);
}
export async function client() {
  const secret = setting("STUDIO_CLIENT_SECRET");
  return oidc.discovery(
    new URL("https://clerk.prompthon.io"),
    setting("STUDIO_CLIENT_ID"),
    secret,
    oidc.ClientSecretBasic(secret),
    { execute: [oidc.enableNonRepudiationChecks], timeout: 8 },
  );
}
export const callback = () => origin() + "/api/session/callback";
export function reply(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
}
export function failure(err: unknown) {
  return err instanceof Failure
    ? reply({ error: err.message }, err.status)
    : reply({ error: "服务暂不可用，请检查登录配置或数据库连接" }, 503);
}
