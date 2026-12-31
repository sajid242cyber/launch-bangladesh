// Screenshot images for the GitHub README (embedded, served as JPEG).
// Guest/empty-state screenshots only — no personal data.
import { img as faq } from "./_shots/faq.js";
import { img as featured } from "./_shots/featured.js";
import { img as home } from "./_shots/home.js";
import { img as mobile } from "./_shots/mobile.js";
import { img as schedule } from "./_shots/schedule.js";

const shots: Record<string, string> = { faq, featured, home, mobile, schedule };

export default function handler(req: any, res: any) {
  const name = String(req.query?.name || "home");
  const b64 = shots[name];
  if (!b64) {
    res.status(404).send("not found");
    return;
  }
  res.setHeader("Content-Type", "image/jpeg");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  res.status(200).send(Buffer.from(b64, "base64"));
}
