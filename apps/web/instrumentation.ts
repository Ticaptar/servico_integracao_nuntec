export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startNuntecScheduler } = await import("./lib/services/nuntec-scheduler");
    startNuntecScheduler();
  }
}
