<script lang="ts">
  import { csvFiles, ignoredLine } from '../lib/format';
  import Icon from './icon.svelte';

  type Props = {
    label: string;
    choose: string;
    // What is chosen so far; empty when nothing is.
    chosen: string;
    multiple?: boolean;
    disabled?: boolean;
    onfiles: (files: File[]) => void;
    onclear: () => void;
  };
  let { label, choose, chosen, multiple = false, disabled = false, onfiles, onclear }: Props =
    $props();
  // Counted, not a flag: dragleave also fires when the pointer moves onto a child element.
  let dragDepth = $state(0);
  let ignored = $state(0);
  let input: HTMLInputElement | undefined = $state();

  // The Clear button goes away with the choice; focus moves to the file input instead.
  function clear() {
    ignored = 0;
    onclear();
    input?.focus();
  }

  function take(list: FileList | null | undefined) {
    const { csv, ignored: notCsv } = csvFiles([...(list ?? [])]);
    ignored = notCsv;
    if (csv.length > 0) onfiles(multiple ? csv : csv.slice(0, 1));
  }
</script>

<div
  class="drop"
  class:dragging={dragDepth > 0 && !disabled}
  class:chosen={chosen !== ''}
  class:disabled
  role="region"
  aria-label={label}
  ondragenter={() => dragDepth++}
  ondragleave={() => (dragDepth = Math.max(0, dragDepth - 1))}
  ondragover={(event) => event.preventDefault()}
  ondrop={(event) => {
    event.preventDefault();
    dragDepth = 0;
    if (!disabled) take(event.dataTransfer?.files);
  }}
>
  <span class="glyph"><Icon name={chosen ? 'check' : 'upload'} size={28} /></span>
  <p class="title">{chosen || label}</p>
  <p class="actions">
    {#if !chosen}or{/if}
    <label class="choose"
      ><input
        bind:this={input}
        type="file"
        accept=".csv"
        {multiple}
        {disabled}
        onchange={(event) => {
          take(event.currentTarget.files);
          event.currentTarget.value = '';
        }}
      />{chosen ? 'Choose again' : choose}</label
    >
    {#if chosen}
      <span aria-hidden="true">·</span>
      <button class="link" onclick={clear} {disabled}>Clear</button>
    {/if}
  </p>
  {#if ignored > 0}
    <p class="ignored">{ignoredLine(ignored)}</p>
  {/if}
</div>

<style>
  .drop {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.35rem;
    padding: 2rem 1rem;
    margin-bottom: var(--pico-spacing);
    text-align: center;
    border: 2px dashed var(--pico-muted-border-color);
    border-radius: var(--radius);
    background: var(--pico-card-sectioning-background-color);
    transition:
      border-color 0.15s,
      background 0.15s;
  }
  .drop.dragging {
    border-color: var(--pico-primary);
    background: var(--pico-primary-focus);
  }
  .drop.chosen {
    border-style: solid;
    border-color: var(--tone-ok);
  }
  .drop.disabled {
    opacity: 0.6;
  }
  .glyph {
    display: inline-flex;
    padding: 0.6rem;
    border-radius: 50%;
    color: var(--pico-primary);
    background: var(--pico-primary-focus);
  }
  .chosen .glyph {
    color: var(--tone-ok);
    background: var(--tone-ok-bg);
  }
  p {
    margin: 0;
  }
  .title {
    font-weight: 600;
  }
  .actions {
    color: var(--pico-muted-color);
    font-size: 0.9rem;
  }
  .choose {
    position: relative;
    display: inline;
    margin: 0;
    color: var(--pico-primary);
    text-decoration: underline;
    cursor: pointer;
  }
  /* Hidden but focusable; Pico's input styles (full width, padding) must not apply. */
  .choose input {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: 0;
    border: 0;
    overflow: hidden;
    clip: rect(0 0 0 0);
    opacity: 0;
  }
  .choose:focus-within {
    outline: 2px solid var(--pico-primary);
    outline-offset: 2px;
  }
  .disabled .choose {
    cursor: default;
  }
  .ignored {
    color: var(--tone-warn);
    font-size: 0.85rem;
  }
</style>
