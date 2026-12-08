// Mounts the Open Agentic Web browser runtime inside AdditiveAtlas.
export class AssistantMount {
  static GREETING =
    "I am the AdditiveAtlas Regulatory Oracle. Ask me about any E-number or food additive across EU/EFSA, U.S./FDA, California AB 418, and WHO/JECFA, screen an ingredient list, or ask me to consult PantryGuard Desk for live barcode and FDA recall checks.";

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
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => AssistantMount.start());
  } else {
    AssistantMount.start();
  }
}
