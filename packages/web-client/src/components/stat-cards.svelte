<script lang="ts">
  import type { Card } from '../lib/format';

  type Props = { cards: Card[] };
  let { cards }: Props = $props();
</script>

<div class="cards">
  {#each cards as card}
    <div class="card {card.tone ? `tone-${card.tone}` : ''}">
      <span class="label">{card.label}</span>
      <span class="value">{card.value}</span>
      {#if card.note}<span class="note">{card.note}</span>{/if}
    </div>
  {/each}
</div>

<style>
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
    gap: 0.75rem;
    margin-bottom: var(--pico-spacing);
  }
  .card {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    padding: 0.75rem 1rem;
    border-radius: var(--radius);
    background: var(--pico-card-background-color);
    box-shadow: var(--pico-card-box-shadow);
    border-top: 3px solid transparent;
  }
  .card[class*='tone-'] {
    border-top-color: var(--tone);
  }
  .label {
    font-size: 0.8rem;
    color: var(--pico-muted-color);
  }
  .value {
    font-size: 1.6rem;
    font-weight: 700;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
  }
  .card[class*='tone-'] .value {
    color: var(--tone);
  }
  .note {
    font-size: 0.8rem;
    color: var(--pico-muted-color);
  }
</style>
