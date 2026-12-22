import * as oidc from "openid-client";
import { NextResponse } from "next/server";
import { client, callback, writeCookie, origin } from "../../../../lib/auth";
export async function GET() {
  try {
    origin();
  } catch {
    return NextResponse.json(
      { error: "请先配置 Studio 登录地址" },
      { status: 503 },
    );
  }
  try {
    const state = oidc.randomState(),
      nonce = oidc.randomNonce(),
      verifier = oidc.randomPKCECodeVerifier();
    const url = oidc.buildAuthorizationUrl(await client(), {
      response_type: "code",
      redirect_uri: callback(),
      scope: "openid profile",
      state,
      nonce,
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      code_challenge_method: "S256",
    });
    await writeCookie("login", { state, nonce, verifier }, 600);
    return NextResponse.redirect(url);
  } catch {
    return NextResponse.redirect(origin() + "/?error=config");
  }
}
