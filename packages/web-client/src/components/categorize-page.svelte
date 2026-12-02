<script lang="ts">
  import { categorize, type CategorizeResult } from '../lib/api';
  import { downloadCsv } from '../lib/download';
  import {
    chosenLabel,
    csvFileName,
    fileLine,
    leftOutRows,
    rowsWritten,
    sourceRows,
    transfersLine,
  } from '../lib/format';
  import FileDrop from './file-drop.svelte';

  let files = $state<File[]>([]);
  let busy = $state(false);
  let result = $state<CategorizeResult | null>(null);
  let fileName = $state('');

  async function run() {
    busy = true;
    result = null;
    try {
      result = await categorize(files);
      fileName = csvFileName(new Date());
    } finally {
      busy = false;
    }
  }

  function choose(chosen: File[]) {
    files = chosen;
    result = null;
  }
</script>

<article>
  <header>
    <h2>Categorize</h2>
    <p>
      Bank statements (CSV, as the bank named them) to one CSV for MoneyWiz. Each statement is also
      kept for the next history update.
    </p>
  </header>

  <FileDrop
    label="Drop statements here, or choose them"
    chosen={chosenLabel(files.length, 'statement')}
    multiple
    disabled={busy}
    onfiles={choose}
  />

  <button onclick={run} disabled={busy || files.length === 0} aria-busy={busy}>
    {#if busy}
      Categorizing… (up to 3 minutes with Ollama)
    {:else if files.length === 0}
      Choose statements first
    {:else}
      Categorize
    {/if}
  </button>
</article>

{#if result}
  <article>
    {#if !result.ok}
      <p class="problem">{result.error}</p>
    {/if}
    {#if result.summary}
      {@const summary = result.summary}
      <h3>Files</h3>
      <ul>
        {#each summary.files as file, i}
          <li class:problem={'error' in file}>{fileLine(file, i)}</li>
        {/each}
      </ul>
      {#if result.ok}
        <h3>Rows in the CSV: {rowsWritten(summary.sources)}</h3>
        <table>
          <tbody>
            {#each sourceRows(summary.sources) as row}
              <tr><td>{row.label}</td><td class="count">{row.count}</td></tr>
            {/each}
          </tbody>
        </table>
        <p>
          {transfersLine(summary.transfers)}
          {#if leftOutRows(summary.leftOut).length > 0}
            Incoming transfers left out (booked from the other account): {leftOutRows(
              summary.leftOut,
            ).join(', ')}.
          {/if}
        </p>
        <p><small>Statements kept for the history: {summary.saved} new.</small></p>
      {/if}
      {#if summary.warnings.length > 0}
        <h3>Warnings</h3>
        <ul>
          {#each summary.warnings as warning}
            <li class="problem">{warning}</li>
          {/each}
        </ul>
      {/if}
      {#if result.ok}
        <h3>Importing into MoneyWiz</h3>
        <ul>
          {#each summary.hints as hint}
            <li>{hint}</li>
          {/each}
          <li>Rows to check have [Review] in the description.</li>
        </ul>
        {@const csv = result.csv}
        <button onclick={() => downloadCsv(csv, fileName)}>Download {fileName}</button>
      {/if}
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
