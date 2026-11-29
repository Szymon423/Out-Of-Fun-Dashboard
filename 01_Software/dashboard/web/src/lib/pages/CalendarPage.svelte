<!-- Calendars: day, week or month view of the sources that are switched on. The chips under
     the title turn sources on and off (also for the summary widget). -->
<script lang="ts">
  import ChevronLeft from '@lucide/svelte/icons/chevron-left';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import RefreshCw from '@lucide/svelte/icons/refresh-cw';
  import {
    addDays,
    calView,
    setMode,
    startOfWeek,
    step,
    today,
    toggleSource,
    visibleEvents,
    type CalendarMode,
  } from '../calendarView.svelte';
  import MonthGrid from '../components/calendar/MonthGrid.svelte';
  import TimeGrid from '../components/calendar/TimeGrid.svelte';
  import PageFrame from '../components/PageFrame.svelte';
  import Segmented from '../components/Segmented.svelte';
  import { longDate } from '../format';
  import { dash, refreshCalendars } from '../state.svelte';

  const MODES: { value: CalendarMode; label: string }[] = [
    { value: 'day', label: 'Dzień' },
    { value: 'week', label: 'Tydzień' },
    { value: 'month', label: 'Miesiąc' },
  ];

  const monthFmt = new Intl.DateTimeFormat('pl-PL', { month: 'long', year: 'numeric' });
  const dayMonthFmt = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'long' });

  const events = $derived(visibleEvents());
  const weekDays = $derived(Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(calView.anchor), i)));

  const period = $derived.by(() => {
    const a = calView.anchor;
    if (calView.mode === 'day') return longDate(a);
    if (calView.mode === 'month') {
      const s = monthFmt.format(a);
      return s.charAt(0).toUpperCase() + s.slice(1);
    }
    const first = weekDays[0];
    const last = weekDays[6];
    return first.getMonth() === last.getMonth()
      ? `${first.getDate()}–${dayMonthFmt.format(last)}`
      : `${dayMonthFmt.format(first)} – ${dayMonthFmt.format(last)}`;
  });

  // The refresh button: spins while the server reads the calendars, red for a while when one
  // of them could not be read (its last events stay).
  let refresh = $state<'idle' | 'busy' | 'failed'>('idle');
  async function runRefresh(): Promise<void> {
    refresh = 'busy';
    const ok = await refreshCalendars();
    refresh = ok ? 'idle' : 'failed';
    if (!ok) setTimeout(() => refresh === 'failed' && (refresh = 'idle'), 4000);
  }
</script>

<PageFrame title="Kalendarz" subtitle={period}>
  {#snippet actions()}
    <div class="nav">
      <button aria-label="Wstecz" onclick={() => step(-1)}><ChevronLeft size={22} /></button>
      <button class="today" onclick={today}>Dziś</button>
      <button aria-label="Dalej" onclick={() => step(1)}><ChevronRight size={22} /></button>
    </div>
    <Segmented options={MODES} value={calView.mode} onchange={setMode} />
    <button
      class="refresh"
      class:busy={refresh === 'busy'}
      class:failed={refresh === 'failed'}
      aria-label="Odśwież kalendarze"
      disabled={refresh === 'busy'}
      onclick={runRefresh}
    >
      <RefreshCw size={20} strokeWidth={2.2} />
    </button>
  {/snippet}

  <div class="layout">
    <div class="sources" data-interactive>
      {#each dash.calendars ?? [] as c (c.id)}
        <button class="source" class:off={calView.hidden.includes(c.id)} style:--cal={c.color} onclick={() => toggleSource(c.id)}>
          <i></i>{c.name}
        </button>
      {/each}
    </div>
    <div class="view">
      {#if calView.mode === 'month'}
        <MonthGrid month={calView.anchor} {events} />
      {:else if calView.mode === 'week'}
        <TimeGrid onselect={(e) => (calView.selected = e)} days={weekDays} {events} />
      {:else}
        <TimeGrid onselect={(e) => (calView.selected = e)} days={[calView.anchor]} {events} header={false} />
      {/if}
    </div>
  </div>
</PageFrame>

<style>
  .layout {
    display: flex;
    flex-direction: column;
    gap: 14px;
    height: 100%;
  }

  .nav {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 3px;
    border-radius: 12px;
    background: var(--fill-strong);
  }

  .nav button {
    display: grid;
    place-items: center;
    min-width: 40px;
    height: 40px;
    border-radius: 9px;
    color: var(--text);
  }

  .nav .today {
    padding: 0 14px;
    font-size: 15px;
    font-weight: 600;
    color: var(--red);
  }

  .refresh {
    display: grid;
    place-items: center;
    width: 46px;
    height: 46px;
    border-radius: 12px;
    background: var(--fill-strong);
    color: var(--text);
    transition: color 0.2s ease;
  }

  .refresh:active {
    transform: scale(0.94);
  }

  .refresh :global(svg) {
    will-change: transform;
  }

  .refresh.busy :global(svg) {
    animation: spin 0.9s linear infinite;
  }

  .refresh.failed {
    color: var(--red);
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  .nav button:active {
    background: var(--card-solid);
  }

  .sources {
    display: flex;
    gap: 10px;
  }

  .source {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 38px;
    padding: 0 16px 0 12px;
    border-radius: 999px;
    font-size: 15px;
    font-weight: 600;
    background: color-mix(in srgb, var(--cal) 20%, transparent);
    box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--cal) 55%, transparent) inset;
    transition: opacity 0.2s ease;
  }

  .source i {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--cal);
  }

  .source.off {
    background: transparent;
    box-shadow: 0 0 0 1.5px var(--line) inset;
    color: var(--faint);
  }

  .source.off i {
    background: transparent;
    box-shadow: 0 0 0 1.5px var(--faint) inset;
  }

  .view {
    flex: 1;
    min-height: 0;
  }
</style>
