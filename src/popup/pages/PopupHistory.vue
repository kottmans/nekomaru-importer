<script setup lang="ts">
/**
 * Recent imports and searches, kept in extension storage (T-013; ARCHITECTURE §3b,
 * REQ-024). The background page owns the history; this page reads and clears it.
 */
import { BrowserCommand } from "~/models";
import { cfg } from "~/stores";
import { getErrorMessage, getUrl } from "~/utils";
import { describeError } from "~/logging";
import { describeEntry, notesText, type HistoryEntry } from "~/history";

const entries = ref<HistoryEntry[]>([]);
const loading = ref(true);
const error = ref("");
const confirming = ref(false);

const domainOf = (instanceId: string) => cfg.value.sites.find((site) => site.id == instanceId)?.domain;

// An entry of an instance the options no longer list is not shown.
const shown = computed(() => entries.value.filter((entry) => domainOf(entry.instanceId)));

async function load() {
  try {
    entries.value = (await browser.runtime.sendMessage(new BrowserCommand("get_history"))) ?? [];
  } catch (ex) {
    console.error(`Couldn't read the history: ${describeError(ex)}`);
    error.value = `Couldn't read the history. ${getErrorMessage(ex)}`;
  } finally {
    loading.value = false;
  }
}

async function clearHistory() {
  try {
    await browser.runtime.sendMessage(new BrowserCommand("clear_history"));
    entries.value = [];
  } catch (ex) {
    // The entries are still stored; the message says so rather than showing an empty list.
    console.error(`Couldn't clear the history: ${describeError(ex)}`);
    error.value = `Couldn't clear the history; its entries are still kept. ${getErrorMessage(ex)}`;
  } finally {
    confirming.value = false;
  }
}

function postUrl(entry: HistoryEntry): string | undefined {
  const domain = domainOf(entry.instanceId);
  return domain && entry.postId ? getUrl(domain, "post", entry.postId.toString()) : undefined;
}

/** Links open in a new tab; the popup itself cannot show them. */
function open(url: string | undefined) {
  if (url) browser.tabs.create({ url });
}

const when = (time: number) => new Date(time).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** The page as the history keeps it: a link without its scheme, or the site's name alone. */
const pageText = (entry: HistoryEntry) =>
  entry.pageUrl ? entry.pageUrl.replace(/^https?:\/\//, "") : entry.site || "A page the history does not keep";

const showsRetryHint = (entry: HistoryEntry) =>
  entry.kind == "import" && (entry.state == "unknown" || entry.state == "error");

onMounted(load);
</script>

<template>
  <div class="history">
    <div class="history-header">
      <router-link to="/">Back</router-link>
      <h1>History</h1>
      <template v-if="shown.length">
        <button v-if="!confirming" @click="confirming = true">Clear history</button>
        <span v-else role="group" aria-label="Confirm clearing the history">
          Clear all {{ shown.length }} entries?
          <button class="primary" @click="clearHistory">Clear</button>
          <button @click="confirming = false">Keep</button>
        </span>
      </template>
    </div>

    <p v-if="loading">Loading…</p>
    <p v-else-if="error" class="bg-danger" role="alert">{{ error }}</p>
    <p v-else-if="!shown.length" class="history-empty">No imports or searches yet.</p>
    <ol v-else class="history-list">
      <li v-for="entry in shown" :key="entry.id" class="history-entry">
        <div class="history-line">
          <strong>{{ describeEntry(entry) }}</strong>
          <time :datetime="new Date(entry.updatedAt).toISOString()">{{ when(entry.updatedAt) }}</time>
        </div>
        <div class="history-line">
          <a v-if="entry.pageUrl" :href="entry.pageUrl" @click.prevent="open(entry.pageUrl)">{{ pageText(entry) }}</a>
          <span v-else>{{ pageText(entry) }}</span>
          <span v-if="entry.scrapedId"> (with an image you chose)</span>
        </div>
        <div v-if="postUrl(entry)" class="history-line">
          <a :href="postUrl(entry)" @click.prevent="open(postUrl(entry))">Post {{ entry.postId }}</a>
          <span> on {{ domainOf(entry.instanceId) }}</span>
        </div>
        <div v-if="notesText(entry)" class="history-error">{{ notesText(entry) }}</div>
        <div v-if="showsRetryHint(entry)" class="history-hint">
          Open the page and use Check and retry: it looks for the post before uploading again.
        </div>
      </li>
    </ol>
  </div>
</template>

<style scoped lang="scss">
.history {
  padding: 10px;
  min-width: 360px;
}

.history-header {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;

  h1 {
    flex: 1;
    font-size: 1.2em;
    margin: 0;
  }
}

.history-list {
  list-style: none;
  padding: 0;
  margin: 10px 0 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.history-entry {
  border: 1px solid var(--border-color, #8884);
  border-radius: 4px;
  padding: 6px 8px;
}

.history-line {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  overflow-wrap: anywhere;
}

.history-error {
  overflow-wrap: anywhere;
}
</style>
