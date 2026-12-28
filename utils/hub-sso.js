/**
 * Unified login through NAIOSH Hub (authorization code + PKCE).
 *
 * The hub owns registration and passwords; this system keeps its own session, roles and data.
 * - hub account already linked  -> signed in directly
 * - email exists here, not linked -> owner enters that account's password once to link it
 *   (the hub does not verify email ownership, so a matching email alone is not proof)
 * - new person -> this system's own signup form, with the hub identity in a signed cookie
 */
import crypto from "node:crypto";

const HUB_BASE = (process.env.HUB_SSO_BASE_URL?.trim() || "https://www.naioshhub.com").replace(/\/+$/, "");
const FLOW_COOKIE = "hub_sso_flow";
const PENDING_COOKIE = "hub_sso_pending";
const FLOW_TTL_SEC = 30 * 60;
const PENDING_TTL_SEC = 2 * 60 * 60;
const CALLBACK_PATH = "/auth/hub/callback";

export class HubSsoRefused extends Error {}

const mac = (payload, purpose, secret) =>
  crypto.createHmac("sha256", secret).update(`hub-sso:${purpose}:${payload}`).digest("base64url");

function seal(data, purpose, secret, ttlSec) {
  const payload = Buffer.from(JSON.stringify({ ...data, exp: Date.now() + ttlSec * 1000 })).toString("base64url");
  return `${payload}.${mac(payload, purpose, secret)}`;
}

function unseal(value, purpose, secret) {
  const [payload, sig] = String(value || "").split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(mac(payload, purpose, secret));
  const given = Buffer.from(sig);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
}

/** Same-origin path only: blocks open redirects. */
export function safeNext(raw) {
  const next = typeof raw === "string" ? raw : "";
  return /^\/(?![/\\])[^\s\\]*$/.test(next) ? next : "";
}

function readCookie(req, name) {
  for (const part of String(req.headers.cookie || "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return undefined;
}

function setCookie(res, name, value, maxAgeSec) {
  res.cookie(name, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: maxAgeSec * 1000,
  });
}

function publicOrigin(req) {
  const first = (name) =>
    String(req.headers[name] || "")
      .split(",")[0]
      .trim();
  const host = first("x-forwarded-host") || first("host");
  const proto = first("x-forwarded-proto") || req.protocol;
  return `${proto}://${host}`;
}

const escapeHtml = (value) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function linkPageHtml(opts) {
  const label = escapeHtml(opts.label);
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ربط حسابك | ${label}</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f4f4f5;color:#18181b;font-family:Cairo,Tahoma,sans-serif}
main{width:min(26rem,calc(100% - 2rem));box-sizing:border-box;background:#fff;border:1px solid #e4e4e7;border-radius:1rem;padding:2rem}
h1{margin:0 0 .75rem;font-size:1.35rem}p{margin:0 0 1rem;line-height:1.8;color:#3f3f46}
label{display:block;font-weight:700;margin-bottom:.4rem}
input{width:100%;box-sizing:border-box;padding:.8rem;border:1px solid #a1a1aa;border-radius:.6rem;font:inherit}
button{width:100%;margin-top:1rem;padding:.85rem;border:0;border-radius:.6rem;background:#18181b;color:#fff;font:inherit;font-weight:700;cursor:pointer}
.err{background:#fef2f2;color:#b91c1c;border-radius:.6rem;padding:.7rem .9rem}a{color:inherit}
</style></head><body><main>
<h1>عندك حساب سابق في ${label}</h1>
<p>البريد <bdi>${escapeHtml(opts.email)}</bdi> مسجّل هنا من قبل. أدخل كلمة مرور حسابك في ${label} مرة واحدة لربطه بحساب نايوش هوب، وبعدها تدخل مباشرة.</p>
${opts.error ? `<p class="err" role="alert">${escapeHtml(opts.error)}</p>` : ""}
<form method="post" action="/auth/hub/link">
<label for="password">كلمة المرور في ${label}</label>
<input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
<button type="submit">ربط الحساب والدخول</button></form>
<p style="margin:1rem 0 0"><a href="${escapeHtml(opts.loginPath)}">الرجوع لصفحة الدخول</a></p>
</main></body></html>`;
}

async function redeem(opts, req) {
  const flow = unseal(readCookie(req, FLOW_COOKIE), "flow", opts.secret);
  const { code, state } = req.query;
  if (!flow || typeof code !== "string" || typeof state !== "string" || state !== flow.state) return null;
  const response = await fetch(`${HUB_BASE}/api/hub/sso/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      code,
      code_verifier: flow.verifier,
      system: opts.system,
      redirect_uri: publicOrigin(req) + CALLBACK_PATH,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.ok || !data.user?.sub || !data.user?.email) return null;
  return {
    sub: String(data.user.sub),
    email: String(data.user.email).trim().toLowerCase(),
    name: String(data.user.name || "").trim(),
    phone: String(data.user.phone || "").trim(),
    next: flow.next,
  };
}

/** Hub identity waiting for this system's signup form. The signature makes it trustworthy. */
export function readHubPending(req, secret) {
  return unseal(readCookie(req, PENDING_COOKIE), "pending", secret);
}

export function clearHubPending(res) {
  setCookie(res, PENDING_COOKIE, "", 0);
}

/**
 * @param app Express app
 * @param opts
 *   system, label, loginPath, secret
 *   signupPath   path, or (next) => path
 *   isTenant     (req) => boolean, tenant sites keep their own login
 *   findLinked   (hubSub) => user | null
 *   findByEmail  (email) => user | null
 *   verifyPassword (req, email, password) => { user } | { error }
 *   link         (hubSub, user)
 *   signIn       (req, res, user, next): start the local session and redirect;
 *                throw HubSsoRefused(message) to refuse
 */
export function registerHubSso(app, opts) {
  const fail = (res, reason) => res.redirect(303, `${opts.loginPath}?reason=${encodeURIComponent(reason)}`);

  const handled = (work) => async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      if (opts.isTenant(req)) return res.redirect(303, opts.loginPath);
      await work(req, res);
    } catch (error) {
      if (error instanceof HubSsoRefused) return fail(res, error.message);
      console.error("[hub-sso]", error);
      if (!res.headersSent) fail(res, "تعذّر الاتصال بنايوش هوب، حاول مرة أخرى");
    }
  };

  const signIn = async (req, res, user, next) => {
    clearHubPending(res);
    await opts.signIn(req, res, user, safeNext(next));
  };

  const sendLinkPage = (res, email, error) =>
    res
      .status(error ? 401 : 200)
      .setHeader("X-Frame-Options", "DENY")
      .type("html")
      .send(linkPageHtml({ label: opts.label, loginPath: opts.loginPath, email, error }));

  app.get(
    "/auth/hub/start",
    handled(async (req, res) => {
      const flow = {
        state: crypto.randomBytes(24).toString("base64url"),
        verifier: crypto.randomBytes(32).toString("base64url"),
        next: safeNext(req.query.next),
      };
      const query = new URLSearchParams({
        system: opts.system,
        redirect_uri: publicOrigin(req) + CALLBACK_PATH,
        state: flow.state,
        code_challenge: crypto.createHash("sha256").update(flow.verifier).digest("base64url"),
        mode: req.query.mode === "register" ? "register" : "login",
      });
      setCookie(res, FLOW_COOKIE, seal(flow, "flow", opts.secret, FLOW_TTL_SEC), FLOW_TTL_SEC);
      res.redirect(303, `${HUB_BASE}/sso/authorize?${query}`);
    }),
  );

  app.get(
    CALLBACK_PATH,
    handled(async (req, res) => {
      const identity = await redeem(opts, req);
      setCookie(res, FLOW_COOKIE, "", 0);
      if (!identity) return fail(res, "انتهت محاولة الدخول، حاول مرة أخرى");

      const linked = await opts.findLinked(identity.sub);
      if (linked) return signIn(req, res, linked, identity.next);

      setCookie(res, PENDING_COOKIE, seal(identity, "pending", opts.secret, PENDING_TTL_SEC), PENDING_TTL_SEC);
      const existing = await opts.findByEmail(identity.email);
      const signupPath = typeof opts.signupPath === "function" ? opts.signupPath(identity.next) : opts.signupPath;
      res.redirect(303, existing ? "/auth/hub/link" : signupPath);
    }),
  );

  app.get(
    "/auth/hub/link",
    handled(async (req, res) => {
      const identity = readHubPending(req, opts.secret);
      if (!identity) return fail(res, "انتهت محاولة الدخول، حاول مرة أخرى");
      sendLinkPage(res, identity.email);
    }),
  );

  app.post(
    "/auth/hub/link",
    handled(async (req, res) => {
      const identity = unseal(readCookie(req, PENDING_COOKIE), "pending", opts.secret);
      if (!identity) return fail(res, "انتهت محاولة الدخول، حاول مرة أخرى");
      const result = await opts.verifyPassword(req, identity.email, String(req.body?.password || ""));
      if (!result.user) return sendLinkPage(res, identity.email, result.error || "كلمة المرور غير صحيحة");
      await opts.link(identity.sub, result.user);
      await signIn(req, res, result.user, identity.next);
    }),
  );

  /** For the signup page: who is signing up, and whether this site signs up through the hub. */
  app.get("/auth/hub/pending", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (opts.isTenant(req)) return res.json({ required: false, identity: null });
    const identity = readHubPending(req, opts.secret);
    res.json({
      required: true,
      identity: identity && { email: identity.email, name: identity.name, phone: identity.phone },
    });
  });
}
