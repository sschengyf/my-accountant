<script lang="ts">
  import type { StatusResult } from '../lib/api';
  import { statusBadges } from '../lib/format';
  import Icon from './icon.svelte';

  type Props = { result: StatusResult | null; onretry: () => void };
  let { result, onretry }: Props = $props();
  let open = $state(false);
</script>

<section class="status" aria-label="Server status">
  <div class="row">
    <span class="badges" aria-live="polite">
      {#if result === null}
        <span class="pill tone-muted" aria-busy="true">Checking the server…</span>
      {:else}
        {#each statusBadges(result) as badge}
          <span class="pill tone-{badge.tone}"><span class="dot"></span>{badge.text}</span>
        {/each}
      {/if}
    </span>
    <button
      class="icon"
      onclick={onretry}
      disabled={result === null}
      title="Check again"
      aria-label="Check again"><Icon name="refresh" size={16} /></button
    >
    {#if result?.ok}
      <button class="link details-toggle" aria-expanded={open} onclick={() => (open = !open)}>
        {open ? 'Hide details' : 'Details'}
      </button>
    {/if}
  </div>
  {#if open && result?.ok}
    <ul class="details">
      {#each result.status.status as line}
        <li>{line}</li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .status {
    margin-bottom: 1.25rem;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
  }
  .badges {
    display: contents;
  }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.15rem 0.65rem;
    border-radius: 999px;
    font-size: 0.8rem;
    background: var(--tone-bg);
    color: var(--tone);
  }
  .dot {
    width: 0.45rem;
    height: 0.45rem;
    border-radius: 50%;
    background: currentColor;
  }
  button.icon {
    display: inline-flex;
    padding: 0.3rem;
    margin: 0;
    width: auto;
    border-radius: 999px;
    background: transparent;
    border: 1px solid var(--pico-muted-border-color);
    color: var(--pico-muted-color);
  }
  .details-toggle {
    font-size: 0.8rem;
    color: var(--pico-muted-color);
  }
  .details {
    margin: 0.5rem 0 0;
    padding: 0.5rem 0.75rem;
    font-size: 0.8rem;
    color: var(--pico-muted-color);
    background: var(--pico-card-sectioning-background-color);
    border-radius: var(--pico-border-radius);
  }
  .details li {
    list-style: none;
    margin: 0;
  }
</style>
