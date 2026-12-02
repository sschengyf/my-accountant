<script lang="ts">
  import { csvFiles, ignoredLine } from '../lib/format';

  type Props = {
    label: string;
    // What is chosen so far, shown in place of the input's own text (which never sees a drop).
    chosen: string;
    multiple?: boolean;
    disabled?: boolean;
    onfiles: (files: File[]) => void;
  };
  let { label, chosen, multiple = false, disabled = false, onfiles }: Props = $props();
  // Counted, not a flag: dragleave also fires when the pointer moves onto a child element.
  let dragDepth = $state(0);
  let ignored = $state(0);

  function take(list: FileList | null | undefined) {
    const { csv, ignored: notCsv } = csvFiles([...(list ?? [])]);
    ignored = notCsv;
    if (csv.length > 0) onfiles(multiple ? csv : csv.slice(0, 1));
  }
</script>

<div
  class="drop"
  class:dragging={dragDepth > 0 && !disabled}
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
  <p>{label}</p>
  <p class="chosen"><strong>{chosen}</strong></p>
  {#if ignored > 0}
    <p class="ignored">{ignoredLine(ignored)}</p>
  {/if}
  <input
    type="file"
    accept=".csv"
    {multiple}
    {disabled}
    onchange={(event) => {
      take(event.currentTarget.files);
      event.currentTarget.value = '';
    }}
  />
</div>

<style>
  .drop {
    border: 2px dashed var(--pico-muted-border-color);
    border-radius: var(--pico-border-radius);
    padding: var(--pico-spacing);
    text-align: center;
    margin-bottom: var(--pico-spacing);
  }
  .drop.dragging {
    border-color: var(--pico-primary);
    background: var(--pico-primary-background);
    color: var(--pico-primary-inverse);
  }
  .drop input {
    margin-bottom: 0;
    /* The input's "No file chosen" is wrong after a drop: `chosen` says it instead. */
    color: transparent;
  }
  .chosen {
    margin-bottom: 0.5rem;
  }
  .ignored {
    color: var(--pico-del-color);
    margin-bottom: 0.5rem;
  }
</style>
