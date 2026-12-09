<script lang="ts">
  import { refreshHistory, type HistoryResult } from '../lib/api';
  import { accountRows, elapsed, historyCards } from '../lib/format';
  import { stopwatch } from '../lib/stopwatch.svelte';
  import FileDrop from './file-drop.svelte';
  import StatCards from './stat-cards.svelte';

  type Props = { onrefreshed: () => void };
  let { onrefreshed }: Props = $props();

  let ledger = $state<File | null>(null);
  let busy = $state(false);
  let result = $state<HistoryResult | null>(null);
  const clock = stopwatch();

  async function run() {
    if (!ledger) return;
    busy = true;
    clock.start();
    result = null;
    try {
      result = await refreshHistory(ledger);
      if (result.ok) onrefreshed();
    } finally {
      busy = false;
      clock.stop();
    }
  }

  function choose([file]: File[]) {
    ledger = file ?? null;
    result = null;
  }
</script>

<article>
  <p class="lead">
    After fixing and confirming the transactions in MoneyWiz, export the ledger and drop it here. The
    history learns from it, so the next CSV knows your corrections.
  </p>
  <p class="export">
    <span>Export with</span>
    <span class="chip">All accounts</span>
    <span class="chip">All dates</span>
    <span class="chip">Dates as YYYY/MM/DD</span>
  </p>

  <FileDrop
    label="Drop the MoneyWiz export here"
    choose="choose the file"
    chosen={ledger ? 'MoneyWiz export chosen' : ''}
    disabled={busy}
    onfiles={choose}
    onclear={() => choose([])}
  />

  <div class="run">
    <button onclick={run} disabled={busy || ledger === null} aria-busy={busy}>
      {busy ? 'Updating…' : 'Update history'}
    </button>
    {#if busy}
      <small>{elapsed(clock.ms)}</small>
    {:else}
      <small>Nothing changes unless the whole update succeeds; the old ledger is kept as a backup.</small>
    {/if}
  </div>
</article>

<div aria-live="polite">
{#if result}
  <section class="result" aria-label="Result">
    {#if result.ok}
      <div class="alert tone-ok"><strong>History updated.</strong></div>
      <StatCards cards={historyCards(result.history.before, result.history.after)} />
    {:else}
      <div class="alert tone-problem"><strong>Nothing changed.</strong> {result.error}</div>
    {/if}
    {#if result.accounts && result.accounts.length > 0}
      <article>
        <h3>Accounts</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Account</th>
                <th class="num">Rows</th>
                <th class="num">Matched</th>
                <th class="num">Unmatched</th>
              </tr>
            </thead>
            <tbody>
              {#each accountRows(result.accounts) as row}
                <tr class="tone-{row.tone}">
                  <td>{row.account}</td>
                  {#if row.note !== undefined}
                    <td colspan="3" class="note">{row.note}</td>
                  {:else}
                    <td class="num">{row.rows}</td>
                    <td class="num">
                      {row.matched}
                      {#if row.near > 0}<small class="near">{row.near} within 3 days</small>{/if}
                    </td>
                    <td class="num unmatched">{row.unmatched}</td>
                  {/if}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </article>
    {/if}
  </section>
{/if}
</div>

<style>
  .export {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.9rem;
  }
  .chip {
    padding: 0.1rem 0.6rem;
    border-radius: 999px;
    font-weight: 600;
    background: var(--pico-primary-focus);
    color: var(--pico-primary);
  }
  .near {
    display: block;
    color: var(--pico-muted-color);
  }
  .note,
  tr.tone-warn .unmatched {
    color: var(--tone);
  }
</style>
