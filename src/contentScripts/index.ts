import { NeoScraper, ScrapeResults } from "neo-scraper";
import { BrowserCommand } from "~/models";

// Firefox `browser.tabs.executeScript()` requires scripts return a primitive value
(() => {
  /**
   * The scraper's own `scrapeDocument(document, true)`: its engines that recognize the page,
   * in its order, then its fallback engine. Without the library's `console.dir` of the
   * results, which holds every scraped address (T-016).
   */
  function grabPost(): ScrapeResults {
    const scraper = new NeoScraper();
    const results = new ScrapeResults();
    for (const engine of scraper.engines) {
      if (engine.canImport(document.location)) results.results.push(engine.scrapeDocument(document));
    }
    if (scraper.fallbackEngine) results.results.push(scraper.fallbackEngine.scrapeDocument(document));
    return results;
  }

  /**
   * Images and videos on the page, with their natural size when loaded, and links straight
   * to image or video files, for choosing another image to import (T-014).
   */
  function listImages(): { url: string; width?: number; height?: number }[] {
    const found: { url: string; width?: number; height?: number }[] = [];
    for (const img of Array.from(document.images)) {
      const url = img.currentSrc || img.src;
      if (url) found.push({ url, width: img.naturalWidth || undefined, height: img.naturalHeight || undefined });
    }
    for (const video of Array.from(document.querySelectorAll("video"))) {
      const url = video.currentSrc || video.src;
      if (url) found.push({ url, width: video.videoWidth || undefined, height: video.videoHeight || undefined });
      for (const source of Array.from(video.querySelectorAll("source"))) {
        if (source.src) found.push({ url: source.src });
      }
    }
    for (const link of Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]"))) {
      if (/\.(jpe?g|png|gif|webp|avif|bmp|mp4|webm)([?#]|$)/i.test(link.href)) found.push({ url: link.href });
    }
    return found.slice(0, 500);
  }

  async function messageHandler(cmd: BrowserCommand): Promise<any> {
    switch (cmd.name) {
      case "grab_post":
        return grabPost();
      case "list_images":
        return listImages();
    }
  }

  browser.runtime.onMessage.addListener(messageHandler);
})();
