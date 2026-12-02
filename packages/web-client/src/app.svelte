<script lang="ts">
  import { getStatus, type StatusResult } from './lib/api';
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

<main class="container">
  <nav>
    <ul>
      <li><strong>My Accountant</strong></li>
    </ul>
    <ul>
      <li>
        <a href="#categorize" aria-current={page === 'categorize' ? 'page' : undefined}>Categorize</a>
      </li>
      <li>
        <a href="#history" aria-current={page === 'history' ? 'page' : undefined}>Update history</a>
      </li>
    </ul>
  </nav>

  <StatusBar result={status} onretry={loadStatus} />

  <div hidden={page !== 'categorize'}><CategorizePage /></div>
  <div hidden={page !== 'history'}><HistoryPage onrefreshed={loadStatus} /></div>
</main>
