<script lang="ts">
  // Inline icons (stroke paths on a 24px grid), so the page loads nothing else.
  const PATHS = {
    upload: 'M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2',
    download: 'M12 4v12m0 0-4-4m4 4 4-4M4 18v0a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2',
    refresh: 'M20 12a8 8 0 1 1-2.34-5.66M20 4v4h-4',
    check: 'M5 12.5 10 17 19 7',
  } as const;

  type Props = { name: keyof typeof PATHS; size?: number };
  let { name, size = 20 }: Props = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"><path d={PATHS[name]} /></svg
>
