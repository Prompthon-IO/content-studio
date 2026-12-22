import { ensureWrite, writeCookie, reply, failure } from "../../../../lib/auth";
export async function POST(req: Request) {
  try {
    ensureWrite(req);
    await writeCookie("session", {}, 0);
    await writeCookie("login", {}, 0);
    return reply({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
