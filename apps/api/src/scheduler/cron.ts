import cron from "node-cron";
import { checkPromotionsJob } from "../jobs/check-promotion.job.js";
import { postScheduledOffers } from "../services/offer-dispatcher.js";

let isRunning = false;
let isPosting = false;

/** Para o painel mostrar "rodando agora". */
export function isJobRunning(): boolean {
  return isRunning;
}

export function startScheduler() {
  cron.schedule("*/10 * * * *", async () => {
    if (isRunning) {
      console.warn("⏳ checkPromotionsJob ainda em execução, pulando este tick do cron.");
      return;
    }

    console.log("🔎 Checking promotions...");
    isRunning = true;

    try {
      await checkPromotionsJob();
    } catch (error) {
      console.error("❌ checkPromotionsJob failed:", error);
    } finally {
      isRunning = false;
    }
  });

  // Canais com agenda (X): a cada minuto vê se chegou um horário e posta a melhor da fila.
  cron.schedule("* * * * *", async () => {
    if (isPosting) return;
    isPosting = true;
    try {
      await postScheduledOffers();
    } catch (error) {
      console.error("❌ postScheduledOffers failed:", error);
    } finally {
      isPosting = false;
    }
  });
}
