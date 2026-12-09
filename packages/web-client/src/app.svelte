<script lang="ts">
  import { getStatus, type StatusResult } from './lib/api';
  import { ollamaAnswers } from './lib/format';
  import CategorizePage from './components/categorize-page.svelte';
  import HistoryPage from './components/history-page.svelte';
  import StatusBar from './components/status-bar.svelte';

  // Two pages, chosen by the URL hash so a reload stays on the same one. Both stay mounted, so
  // switching pages while a request runs keeps its result.
  const pageFromHash = () => (location.hash === '#history' ? 'history' : 'categorize');
  let page = $state(pageFromHash());

  let status = $state<StatusResult | null>(null);
  async function loadStatus() {
    status = null;
    status = await getStatus();
  }
  $effect(() => {
    loadStatus();
  });

  // A file dropped outside a drop area would make the browser open it and leave the page.
  const keepFiles = (event: DragEvent) => event.preventDefault();
</script>

<svelte:window onhashchange={() => (page = pageFromHash())} ondragover={keepFiles} ondrop={keepFiles} />

<div class="shell">
  <header class="topbar">
    <a class="brand" href="#categorize">
      <img src="/icon.svg" alt="" width="28" height="28" />
      My Accountant
    </a>
    <nav class="tabs" aria-label="Pages">
      <a href="#categorize" aria-current={page === 'categorize' ? 'page' : undefined}>Categorize</a>
      <a href="#history" aria-current={page === 'history' ? 'page' : undefined}>Update history</a>
    </nav>
  </header>

  <StatusBar result={status} onretry={loadStatus} />

  <main>
    <div hidden={page !== 'categorize'}><CategorizePage ollama={ollamaAnswers(status)} /></div>
    <div hidden={page !== 'history'}><HistoryPage onrefreshed={loadStatus} /></div>
  </main>
</div>

<style>
  .shell {
    max-width: var(--page-width);
    margin: 0 auto;
    padding: 1.25rem 1rem 3rem;
  }
  .topbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    margin-bottom: 0.75rem;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-weight: 700;
    font-size: 1.1rem;
    /* Pico sets --pico-color to the link colour inside links. */
    color: inherit;
    text-decoration: none;
  }
  .tabs {
    display: inline-flex;
    padding: 0.2rem;
    gap: 0.2rem;
    border-radius: 999px;
    background: var(--pico-card-sectioning-background-color);
    border: 1px solid var(--pico-muted-border-color);
  }
  .tabs a {
    padding: 0.35rem 0.9rem;
    border-radius: 999px;
    font-size: 0.9rem;
    color: var(--pico-muted-color);
    text-decoration: none;
  }
  .tabs a:hover {
    color: var(--pico-contrast);
  }
  .tabs a[aria-current='page'] {
    background: var(--pico-primary-background);
    color: var(--pico-primary-inverse);
    font-weight: 600;
  }
</style>
