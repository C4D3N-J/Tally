// Use at your own risk: a one-time "Before you start" sheet that has to be accepted before using Tally, and the links to
// the Terms of Use and Privacy Policy (on the website). Bump TERMS_VERSION when the terms change to ask again.
import { sheet } from "./ui.js";
import { pop } from "./fx.js";

export const TERMS_URL = "https://c4d3n-j.github.io/Tally/terms.html";
export const PRIVACY_URL = "https://c4d3n-j.github.io/Tally/privacy.html";
const KEY = "tally-terms";
const TERMS_VERSION = "2026-12-03";

export function termsAccepted() {
  try { return localStorage.getItem(KEY) === TERMS_VERSION; } catch { return false; }
}

// Opened in the phone's browser (Capacitor sends links off the app to the system browser).
const link = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;

function ask() {
  const s = sheet(`
    <div class="terms-gate">
      <div class="terms-ic" aria-hidden="true">⚠️</div>
      <h2>Before you start</h2>
      <p>Tally is free and provided <b>as is</b>, without any warranty. By using it you agree that:</p>
      <ul>
        <li>you use Tally <b>at your own risk</b>;</li>
        <li>it isn't financial advice, and its figures and projections can be wrong, so check important numbers with your bank;</li>
        <li>you're responsible for your own data and backups;</li>
        <li>it's for personal use only: you may not spin off, copy or rebrand it to make money;</li>
        <li>the author isn't liable for any loss, including lost data or money, and you'll cover the author for claims arising from your use of Tally.</li>
      </ul>
      <p class="fine">Read the full ${link(TERMS_URL, "Terms of Use")} and ${link(PRIVACY_URL, "Privacy Policy")}.</p>
      <div class="entry-actions"><button class="btn btn-primary btn-big grow" data-agree>I agree</button></div>
    </div>`);
  s.el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-agree]");
    if (!b) return;
    pop(b);
    try { localStorage.setItem(KEY, TERMS_VERSION); } catch { /* private mode: we'll ask again next time */ }
    s.close(true);
  });
  return s.done;
}

/** Ask until accepted. Closing the sheet any other way (back button, swipe, tapping outside) just shows it again. */
export async function requireTerms() {
  while (!termsAccepted()) {
    const ok = await ask();
    if (ok) return;
  }
}
