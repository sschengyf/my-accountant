<script lang="ts">
  import { categorize, type CategorizeResult } from '../lib/api';
  import { downloadCsv } from '../lib/download';
  import {
    busyHint,
    chosenLabel,
    csvFileName,
    fileRows,
    leftOutRows,
    savedLine,
    sourceRows,
    summaryCards,
    transfersLine,
  } from '../lib/format';
  import FileDrop from './file-drop.svelte';
  import Icon from './icon.svelte';
  import StatCards from './stat-cards.svelte';
  import { stopwatch } from '../lib/stopwatch.svelte';

  // Whether Ollama answers, from the status bar: uploads then take longer.
  type Props = { ollama: boolean };
  let { ollama }: Props = $props();

  let files = $state<File[]>([]);
  let busy = $state(false);
  let result = $state<CategorizeResult | null>(null);
  let fileName = $state('');
  const clock = stopwatch();

  async function run() {
    busy = true;
    clock.start();
    result = null;
    try {
      result = await categorize(files);
      fileName = csvFileName(new Date());
    } finally {
      busy = false;
      clock.stop();
    }
  }

  function choose(chosen: File[]) {
    files = chosen;
    result = null;
  }
</script>

<article>
  <p class="lead">
    Drop the statements of any banks, accounts and dates, keeping the names the banks gave them. You
    get one CSV to import into MoneyWiz; the statements are kept for the next history update.
  </p>

  <FileDrop
    label="Drop statements here"
    choose="choose files"
    chosen={chosenLabel(files.length, 'statement')}
    multiple
    disabled={busy}
    onfiles={choose}
    onclear={() => choose([])}
  />

  <div class="run">
    <button onclick={run} disabled={busy || files.length === 0} aria-busy={busy}>
      {busy ? 'Categorizing…' : 'Categorize'}
    </button>
    {#if busy}
      <small>{busyHint(clock.ms, ollama)}</small>
    {/if}
  </div>
</article>

<div aria-live="polite">
{#if result}
  <section class="result" aria-label="Result">
    {#if !result.ok}
      <div class="alert tone-problem"><strong>No CSV.</strong> {result.error}</div>
    {/if}
    {#if result.summary}
      {@const summary = result.summary}
      {#if result.ok}
        {@const csv = result.csv}
        <StatCards cards={summaryCards(summary)} />
        <div class="download">
          <button onclick={() => downloadCsv(csv, fileName)}>
            <Icon name="download" /> Download CSV
          </button>
          <small>{fileName}</small>
        </div>
      {/if}

      {#if summary.warnings.length > 0}
        <div class="alert tone-warn">
          <strong>Check</strong>
          <ul>
            {#each summary.warnings as warning}
              <li>{warning}</li>
            {/each}
          </ul>
        </div>
      {/if}

      <article>
        <h3>Files</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th class="num">#</th><th>Account</th><th class="num">Rows</th></tr>
            </thead>
            <tbody>
              {#each fileRows(summary.files) as row}
                <tr>
                  <td class="num">{row.position}</td>
                  {#if row.error !== undefined}
                    <td colspan="2" class="error">Not processed. {row.error}</td>
                  {:else}
                    <td>{row.account}</td>
                    <td class="num">{row.rows}</td>
                  {/if}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        {#if result.ok}
          {@const leftOut = leftOutRows(summary.leftOut)}
          <p class="transfers">
            {transfersLine(summary.transfers)}
            {#if leftOut.length > 0}
              Left out, because MoneyWiz books them from the other account's outgoing transfer:
              {leftOut.join(', ')}.
            {/if}
          </p>
          <details>
            <summary>Where the rows came from</summary>
            <table>
              <tbody>
                {#each sourceRows(summary.sources) as row}
                  <tr><td>{row.label}</td><td class="num">{row.count}</td></tr>
                {/each}
              </tbody>
            </table>
          </details>
        {/if}
      </article>

      {#if result.ok}
        <article>
          <h3>Import into MoneyWiz</h3>
          <ol class="steps">
            {#each summary.hints as hint}
              <li>{hint}</li>
            {/each}
            <li>Search for <code>[Review]</code> and set those categories.</li>
          </ol>
          <small class="saved">{savedLine(summary.saved)}</small>
        </article>
      {/if}
    {/if}
  </section>
{/if}
</div>

<style>
  .download {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: var(--pico-spacing);
  }
  .download button {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0;
  }
  .download small {
    color: var(--pico-muted-color);
    font-family: var(--pico-font-family-monospace);
  }
  .error {
    color: var(--tone-problem);
  }
  .transfers {
    margin: var(--pico-spacing) 0 0.5rem;
    font-size: 0.9rem;
    color: var(--pico-muted-color);
  }
  details {
    margin: 0;
    font-size: 0.9rem;
  }
  details table {
    margin: 0.5rem 0 0;
  }
  .steps {
    padding-left: 1.25rem;
  }
  .steps li {
    margin-bottom: 0.35rem;
  }
  .saved {
    color: var(--pico-muted-color);
  }
</style>
