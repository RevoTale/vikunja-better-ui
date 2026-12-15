import type { Page } from "@playwright/test";
export async function fakeMicrophone(page: Page, browserName: string) {
  if (browserName === "webkit") {
    await page.context().grantPermissions(["microphone"]);
    return;
  }
  await page.addInitScript(() => {
    const media = navigator.mediaDevices;
    if (!media) return;
    const getUserMedia = async () => {
      const context = new AudioContext();
      await context.resume();
      const oscillator = context.createOscillator();
      const destination = context.createMediaStreamDestination();
      oscillator.connect(destination);
      oscillator.start();
      window.addEventListener("pagehide", () => void context.close(), { once: true });
      return destination.stream;
    };
    Object.defineProperty(media, "getUserMedia", { value: getUserMedia, writable: true });
  });
}

export async function recordedChunks(page: Page) {
  return page.evaluate(async () => {
    const databases = await indexedDB.databases();
    if (!databases.some((database) => database.name === "better-vikunja-voice")) return 0;
    return new Promise<number>((resolve, reject) => {
      const pending = indexedDB.open("better-vikunja-voice");
      pending.onerror = () => reject(pending.error);
      pending.onsuccess = () => {
        const db = pending.result;
        const request = db.transaction("chunks").objectStore("chunks").count();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        db.close();
      };
    });
  });
}
