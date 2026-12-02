<script lang="ts">
  import type { StatusResult } from '../lib/api';
  import { ollamaBadge } from '../lib/format';

  type Props = { result: StatusResult | null; onretry: () => void };
  let { result, onretry }: Props = $props();
</script>

<section class="status" aria-live="polite">
  {#if result === null}
    <small aria-busy="true">Checking the server…</small>
  {:else if !result.ok}
    <small class="problem">{result.error}</small>
    <button class="outline secondary" onclick={onretry}>Retry</button>
  {:else}
    {@const badge = ollamaBadge(result.status)}
    <small>
      <mark class:problem={!badge.ok}>{badge.text}</mark>
      {#each result.status.status as line}
        <span>{line}</span>
      {/each}
    </small>
    <button class="outline secondary" onclick={onretry}>Refresh</button>
  {/if}
</section>

<style>
  .status {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: var(--pico-spacing);
  }
  .status small {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 1rem;
  }
  .status button {
    padding: 0.2rem 0.6rem;
    width: auto;
    margin: 0;
  }
  .problem {
    color: var(--pico-del-color);
  }
  mark.problem {
    background: transparent;
  }
</style>
