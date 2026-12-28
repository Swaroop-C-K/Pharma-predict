import { config } from "../config.js";
import { HttpError } from "./errors.js";

// CAPTCHA is abuse control, not proof of identity or authorisation. Always verified server-side; fails closed.
export type CaptchaVerifier = (token: string, ip?: string) => Promise<boolean>;

export const turnstileVerifier: CaptchaVerifier = async (token, ip) => {
  if (!config.TURNSTILE_SECRET) throw new HttpError(503, "CAPTCHA_UNAVAILABLE", "CAPTCHA is not configured");
  try {
    const body = new URLSearchParams({ secret: config.TURNSTILE_SECRET, response: token });
    if (ip) body.set("remoteip", ip);
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST", body, signal: AbortSignal.timeout(5000),
    });
    const j = (await r.json()) as { success?: boolean };
    return j.success === true;
  } catch {
    throw new HttpError(503, "CAPTCHA_UNAVAILABLE", "CAPTCHA verification is temporarily unavailable");
  }
};
