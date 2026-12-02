<script lang="ts">
  import { refreshHistory, type HistoryResult } from '../lib/api';
  import { accountLine, historyChanges } from '../lib/format';
  import FileDrop from './file-drop.svelte';

  type Props = { onrefreshed: () => void };
  let { onrefreshed }: Props = $props();

  let ledger = $state<File | null>(null);
  let busy = $state(false);
  let result = $state<HistoryResult | null>(null);

  async function run() {
    if (!ledger) return;
    busy = true;
    result = null;
    try {
      result = await refreshHistory(ledger);
      if (result.ok) onrefreshed();
    } finally {
      busy = false;
    }
  }

  function choose([file]: File[]) {
    ledger = file;
    result = null;
  }
</script>

<article>
  <header>
    <h2>Update history</h2>
    <p>
      After fixing and confirming the transactions in MoneyWiz, export the ledger: <strong
        >all accounts, all dates, dates as YYYY/MM/DD</strong
      >. The history then learns from it. Nothing changes unless the whole update succeeds; the
      previous ledger is kept as a backup.
    </p>
  </header>

  <FileDrop
    label="Drop the MoneyWiz export here, or choose it"
    chosen={ledger ? 'MoneyWiz export chosen' : 'No export chosen'}
    disabled={busy}
    onfiles={choose}
  />

  <button onclick={run} disabled={busy || ledger === null} aria-busy={busy}>
    {busy ? 'Updating…' : ledger ? 'Update history' : 'Choose the export first'}
  </button>
</article>

{#if result}
  <article>
    {#if result.ok}
      <h3>History updated</h3>
      <table>
        <tbody>
          {#each historyChanges(result.history.before, result.history.after) as row}
            <tr><td>{row.label}</td><td class="count">{row.value}</td></tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <p class="problem">{result.error}</p>
    {/if}
    {#if result.accounts && result.accounts.length > 0}
      <h3>Accounts</h3>
      <ul>
        {#each result.accounts as account}
          <li class:problem={'error' in account}>{accountLine(account)}</li>
        {/each}
      </ul>
    {/if}
  </article>
{/if}

<style>
  .count {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .problem {
    color: var(--pico-del-color);
  }
</style>
