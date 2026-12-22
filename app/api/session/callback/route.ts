import * as oidc from "openid-client";
import { NextResponse } from "next/server";
import {
  callback,
  client,
  origin,
  readCookie,
  writeCookie,
} from "../../../../lib/auth";
import { member, Failure } from "../../../../lib/db";
export async function GET(req: Request) {
  try {
    origin();
  } catch {
    return NextResponse.json(
      { error: "请先配置 Studio 登录地址" },
      { status: 503 },
    );
  }
  try {
    const { state, nonce, verifier } = await readCookie("login");
    await writeCookie("login", {}, 0);
    if (
      typeof state !== "string" ||
      typeof nonce !== "string" ||
      typeof verifier !== "string"
    )
      throw new Error();
    const cfg = await client();
    const result = await oidc.authorizationCodeGrant(
      cfg,
      new URL(callback() + new URL(req.url).search),
      {
        expectedState: state,
        expectedNonce: nonce,
        pkceCodeVerifier: verifier,
        idTokenExpected: true,
      },
    );
    const sub = result.claims()?.sub;
    if (!sub) throw new Error();
    await member(sub);
    await writeCookie("session", { sub }, 3600);
    return NextResponse.redirect(origin());
  } catch (e) {
    return NextResponse.redirect(
      origin() +
        "/?error=" +
        (e instanceof Failure && e.status === 403 ? "member" : "login"),
    );
  }
}
