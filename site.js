// Mounts the Open Agentic Web browser runtime inside AdditiveAtlas.
// Wires custom human confirmation dialog for the irreversible `seal_regulatory_certificate` action.
import { App } from "./js/app.js";

export class AssistantMount {
  static GREETING =
    "I am the AdditiveAtlas Regulatory Oracle. Ask me about any E-number or food additive across EU/EFSA, U.S./FDA, California AB 418, and WHO/JECFA, screen an ingredient list, build and seal a SHA-256 citation certificate, or consult PantryGuard Desk for live barcode and FDA recall checks.";

  static DIALOGS = {
    seal_regulatory_certificate: {
      title: "Seal this SHA-256 Regulatory Citation Certificate?",
      sentence:
        "This anchors your current additive brief and the verified SHA-256 catalog digest into a tamper-evident JSON certificate in this browser.",
      confirm: "Seal & hash certificate",
      decline: "Don't seal yet",
    },
  };

  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      AssistantMount.defaultReview = booted.engine.onActionConfirm;
      booted.engine.onActionConfirm = AssistantMount.review;
      AssistantMount.defaultConsent = booted.engine.onConsent;
      booted.engine.onConsent = AssistantMount.consent;

      const needsKey =
        !booted.engine.mockLLM &&
        (!booted.engine.byokKey || booted.engine.byokKey === "demo");
      if (status) {
        status.textContent = needsKey
          ? "Zero-key Regulatory Oracle above is live now. Add an Otari / OpenRouter / LLM key below to chat with the agent."
          : "AdditiveAtlas Regulatory Oracle connected.";
      }
      if (!needsKey) {
        const first = document.querySelector("#ns-msgs .ns-msg.bot");
        if (first) first.textContent = AssistantMount.GREETING;
      }
      return booted.engine;
    } catch (error) {
      if (status) {
        status.textContent = "The AI assistant could not load. The zero-key regulatory workbench above still works.";
      }
      console.error("AdditiveAtlas runtime boot failed", error);
      return null;
    }
  }

  static async review(items) {
    let confirmed = false;
    const pageOrigin = new URL(document.URL).origin;
    if (items.length > 1) {
      for (const item of items) {
        if (item.origin === pageOrigin && Object.hasOwn(AssistantMount.DIALOGS, item.action)) {
          throw new Error(
            `Nothing ran. "${AssistantMount.DIALOGS[item.action].confirm}" needs its own confirmation.`
          );
        }
      }
    }
    const own = items.length === 1 && items[0].origin === pageOrigin;
    if (own && Object.hasOwn(AssistantMount.DIALOGS, items[0].action)) {
      const details = AssistantMount.reviewDetails(items[0].action, items[0].arguments);
      if (details.refusal) {
        throw new Error(details.refusal);
      }
      const content = {
        ...AssistantMount.DIALOGS[items[0].action],
        details,
        exact: `${items[0].action} on ${items[0].origin} (${items[0].effect})\n${JSON.stringify(items[0].arguments, null, 2)}`,
      };
      confirmed = await new Promise(AssistantMount.openDialog.bind(null, content));
    } else {
      confirmed = await AssistantMount.defaultReview(items);
    }
    document.querySelector("#ns-in")?.focus();
    return confirmed;
  }

  static async consent(info) {
    const answer = AssistantMount.defaultConsent(info);
    AssistantMount.focusConsentCard();
    const decision = await answer;
    document.querySelector("#ns-in")?.focus();
    return decision;
  }

  static focusConsentCard() {
    const cards = document.querySelectorAll("#ns-msgs .ns-consent");
    const card = cards[cards.length - 1];
    const title = card ? card.querySelector(".ns-consent-title") : null;
    if (!title) return;
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", title.textContent);
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest("#agent-app")) return;
    title.tabIndex = -1;
    title.focus();
  }

  static reviewDetails(action, args) {
    if (action === "seal_regulatory_certificate") {
      const check = App.page.checkSealCertificate(args);
      if (!check.ok) return { refusal: check.reason };
      return {
        "Certificate Title": check.title,
        "Additives in Brief": check.codes.join(", "),
        "Brief Version": `v${check.version}`,
        "Integrity Checks": "Same-origin catalog/digest consistency and local brief content digest",
      };
    }
    return {};
  }

  static openDialog(content, resolve) {
    const dialog = document.createElement("dialog");
    dialog.className = "assistant-review";
    dialog.setAttribute("aria-labelledby", "assistant-review-title");
    const h = document.createElement("h2");
    h.id = "assistant-review-title";
    h.textContent = content.title;
    h.tabIndex = -1;
    h.autofocus = true;
    const p = document.createElement("p");
    p.textContent = content.sentence;
    dialog.append(h, p);
    const dl = document.createElement("dl");
    for (const [k, v] of Object.entries(content.details || {})) {
      const dt = document.createElement("dt");
      dt.textContent = k;
      const dd = document.createElement("dd");
      dd.textContent = String(v);
      dl.append(dt, dd);
    }
    dialog.append(dl);
    if (content.exact) {
      const exact = document.createElement("details");
      const exactLabel = document.createElement("summary");
      exactLabel.textContent = "Technical details";
      const exactText = document.createElement("pre");
      exactText.textContent = content.exact;
      exact.append(exactLabel, exactText);
      dialog.append(exact);
    }
    const btns = document.createElement("div");
    btns.className = "assistant-review-buttons";
    const no = document.createElement("button");
    no.type = "button";
    no.className = "assistant-decline";
    no.textContent = content.decline;
    const yes = document.createElement("button");
    yes.type = "button";
    yes.className = "btn-primary";
    yes.textContent = content.confirm;
    btns.append(no, yes);
    dialog.append(btns);
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      dialog.close();
      dialog.remove();
      resolve(ok);
    };
    yes.addEventListener("click", () => finish(true));
    no.addEventListener("click", () => finish(false));
    dialog.addEventListener("cancel", (e) => {
      e.preventDefault();
      finish(false);
    });
    document.body.append(dialog);
    dialog.showModal();
  }
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => AssistantMount.start());
  } else {
    AssistantMount.start();
  }
}
