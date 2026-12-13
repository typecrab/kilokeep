<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { prefersReducedMotion } from 'svelte/motion';
	import { fly } from 'svelte/transition';
	import {
		CALENDAR_VIEWS,
		WEEKDAYS,
		addDays,
		addMonths,
		addYears,
		calendarNotes,
		dayKey,
		fromDayKey,
		groupNotesByDay,
		longDate,
		mediumDate,
		monthCells,
		monthTitle,
		noteDot,
		noteTime,
		noteTitle,
		rangeTitle,
		startOfWeek,
		todayKey,
		weekdayNames
	} from '../calendar';
	import type { CalendarView } from '../calendar';
	import { tooltip } from '../tooltip';
	import type { Note } from '../types';

	type Props = {
		notes: Note[];
		view: CalendarView;
		anchor: string;
		weekStart?: number;
		onViewChange: (view: CalendarView) => void;
		onAnchorChange: (anchor: string) => void;
		onOpenNote: (id: number) => void;
	};

	let {
		notes,
		view,
		anchor,
		weekStart = 0,
		onViewChange,
		onAnchorChange,
		onOpenNote
	}: Props = $props();

	const weekdayInitials = $derived(weekdayNames('initial', weekStart));

	type ScheduleDay = { key: string; date: Date; items: Note[] };
	type ScheduleMonth = { key: string; label: string; count: number; days: ScheduleDay[] };

	let viewMenuOpen = $state(false);

	const anchorDate = $derived(fromDayKey(anchor));
	const today = $derived(todayKey());
	const items = $derived(calendarNotes(notes));
	const byDay = $derived(groupNotesByDay(items));
	const selectedItems = $derived(byDay.get(anchor) ?? []);
	const viewLabel = $derived(CALENDAR_VIEWS.find((entry) => entry.id === view)?.label ?? 'Months');
	const gridDates = $derived(monthCells(anchorDate, weekStart));
	const weekDates = $derived(
		Array.from({ length: 7 }, (_, index) => addDays(startOfWeek(anchorDate, weekStart), index))
	);
	const threeDayDates = $derived(
		Array.from({ length: 3 }, (_, index) => addDays(anchorDate, index))
	);
	const yearMonths = $derived(
		Array.from({ length: 12 }, (_, month) => new Date(anchorDate.getFullYear(), month, 1))
	);

	const title = $derived.by(() => {
		switch (view) {
			case 'schedule':
				return 'Schedule';
			case 'day':
				return longDate(anchorDate);
			case 'three-days':
				return rangeTitle(anchorDate, 3);
			case 'week':
				return rangeTitle(startOfWeek(anchorDate, weekStart), 7);
			case 'month':
				return monthTitle(anchorDate);
			case 'year':
				return String(anchorDate.getFullYear());
		}
	});

	const scheduleGroups = $derived.by<ScheduleMonth[]>(() => {
		const months: ScheduleMonth[] = [];

		for (const note of items) {
			const key = dayKey(fromDayKey(note.due!.slice(0, 10)));
			const monthKey = key.slice(0, 7);
			let month = months.find((entry) => entry.key === monthKey);
			if (!month) {
				month = {
					key: monthKey,
					label: monthTitle(fromDayKey(key)),
					count: 0,
					days: []
				};
				months.push(month);
			}

			let day = month.days.find((entry) => entry.key === key);
			if (!day) {
				day = { key, date: fromDayKey(key), items: [] };
				month.days.push(day);
			}

			day.items.push(note);
			month.count += 1;
		}

		return months;
	});

	function itemsFor(key: string): Note[] {
		return byDay.get(key) ?? [];
	}

	function shift(direction: number) {
		if (view === 'schedule') return;

		if (view === 'month') {
			onAnchorChange(dayKey(addMonths(anchorDate, direction)));
			return;
		}

		if (view === 'year') {
			onAnchorChange(dayKey(addYears(anchorDate, direction)));
			return;
		}

		const step = view === 'week' ? 7 : view === 'three-days' ? 3 : 1;
		onAnchorChange(dayKey(addDays(anchorDate, direction * step)));
	}

	function selectView(next: CalendarView) {
		onViewChange(next);
		viewMenuOpen = false;
	}

	function openMonth(date: Date) {
		onAnchorChange(dayKey(date));
		onViewChange('month');
	}
</script>

<svelte:window onclick={() => (viewMenuOpen = false)} />

<div class="calendar-panel">
	<div class="calendar-toolbar">
		<div class="calendar-heading">
			{#if view !== 'schedule'}
				<div class="calendar-arrows">
					<button
						type="button"
						class="calendar-arrow"
						aria-label="Previous"
						use:tooltip={'Previous period'}
						onclick={() => shift(-1)}
					>
						<ChevronLeft size={15} strokeWidth={1.9} aria-hidden="true" />
					</button>
					<button
						type="button"
						class="calendar-arrow"
						aria-label="Next"
						use:tooltip={'Next period'}
						onclick={() => shift(1)}
					>
						<ChevronRight size={15} strokeWidth={1.9} aria-hidden="true" />
					</button>
				</div>
			{/if}
			<h2>{title}</h2>
		</div>

		<div class="view-wrap">
			<button
				type="button"
				class="view-toggle"
				aria-haspopup="menu"
				aria-expanded={viewMenuOpen}
				onclick={(event) => {
					event.stopPropagation();
					viewMenuOpen = !viewMenuOpen;
				}}
			>
				<span>{viewLabel}</span>
				<ChevronDown size={13} strokeWidth={1.9} aria-hidden="true" />
			</button>

			{#if viewMenuOpen}
				<div
					class="view-menu"
					role="menu"
					transition:fly={{
						y: prefersReducedMotion.current ? 0 : -4,
						duration: prefersReducedMotion.current ? 0 : 110
					}}
				>
					{#each CALENDAR_VIEWS as option (option.id)}
						<button
							type="button"
							role="menuitemradio"
							aria-checked={view === option.id}
							onclick={() => selectView(option.id)}
						>
							<span>{option.label}</span>
							{#if view === option.id}
								<Check size={12} strokeWidth={2.6} aria-hidden="true" />
							{/if}
						</button>
					{/each}
				</div>
			{/if}
		</div>
	</div>

	<div class="calendar-body">
		{#if view === 'schedule'}
			<div class="schedule-view">
				{#each scheduleGroups as month (month.key)}
					<section class="schedule-month" aria-label={month.label}>
						<header class="schedule-month-head">
							<h3>{month.label}</h3>
							<span>{month.count}</span>
						</header>

						{#each month.days as day (day.key)}
							<div class="schedule-day">
								<div class="schedule-date" class:is-today={day.key === today}>
									<span class="schedule-dow">{WEEKDAYS[day.date.getDay()]}</span>
									<span class="schedule-num">{day.date.getDate()}</span>
								</div>

								<ul class="schedule-items">
									{#each day.items as item (item.id)}
										<li>
											<button
												type="button"
												class="agenda-row"
												class:is-done={item.kind === 'task' && item.progress >= 100}
												onclick={() => onOpenNote(item.id)}
											>
												<span class="dot" style="--dot: {noteDot(item)}"></span>
												<span class="agenda-title">{noteTitle(item)}</span>
												<span class="agenda-time">{noteTime(item)}</span>
											</button>
										</li>
									{/each}
								</ul>
							</div>
						{/each}
					</section>
				{/each}

				{#if scheduleGroups.length === 0}
					<p class="calendar-empty">Nothing scheduled yet.</p>
				{/if}
			</div>
		{:else if view === 'year'}
			<div class="year-grid">
				{#each yearMonths as month (month.getMonth())}
					<section class="year-month" aria-label={monthTitle(month)}>
						<button type="button" class="year-month-title" onclick={() => openMonth(month)}>
							{month.toLocaleDateString([], { month: 'long' })}
						</button>

						<div class="mini-weekdays" aria-hidden="true">
							{#each weekdayInitials as initial, index (index)}
								<span>{initial}</span>
							{/each}
						</div>

						<div class="mini-grid">
							{#each monthCells(month, weekStart) as date (dayKey(date))}
								{@const key = dayKey(date)}
								{@const dayItems = itemsFor(key)}
								<button
									type="button"
									class="mini-day"
									class:is-outside={date.getMonth() !== month.getMonth()}
									class:is-today={key === today}
									aria-label={`${mediumDate(date)} · ${dayItems.length} items`}
									onclick={() => openMonth(date)}
								>
									<span>{date.getDate()}</span>
									<span class="mini-dots">
										{#each dayItems.slice(0, 3) as item (item.id)}
											<span class="mini-dot" style="--dot: {noteDot(item)}"></span>
										{/each}
									</span>
								</button>
							{/each}
						</div>
					</section>
				{/each}
			</div>
		{:else if view === 'month'}
			<div class="weekdays" aria-hidden="true">
				{#each weekdayInitials as initial, index (index)}
					<span>{initial}</span>
				{/each}
			</div>

			<div class="month-grid">
				{#each gridDates as date (dayKey(date))}
					{@const key = dayKey(date)}
					{@const dayItems = itemsFor(key)}
					<div
						class="month-cell"
						class:is-outside={date.getMonth() !== anchorDate.getMonth()}
						class:is-selected={key === anchor}
						class:is-today={key === today}
					>
						<button
							type="button"
							class="cell-select"
							aria-label={`Select ${longDate(date)}`}
							onclick={() => onAnchorChange(key)}
						></button>

						<span class="cell-number" class:is-today={key === today}>{date.getDate()}</span>

						<div class="cell-list">
							{#each dayItems.slice(0, 2) as item (item.id)}
								<button
									type="button"
									class="cell-item"
									class:is-done={item.kind === 'task' && item.progress >= 100}
									use:tooltip={noteTitle(item)}
									onclick={() => onOpenNote(item.id)}
								>
									<span class="dot" style="--dot: {noteDot(item)}"></span>
									<span class="cell-item-title">{noteTitle(item)}</span>
								</button>
							{/each}

							{#if dayItems.length > 2}
								<span class="cell-more">+{dayItems.length - 2} more</span>
							{/if}
						</div>
					</div>
				{/each}
			</div>

			<section class="day-agenda" aria-label={`${longDate(anchorDate)} agenda`}>
				<header class="agenda-head">
					<h3>{longDate(anchorDate)}</h3>
					<span>
						{selectedItems.length}
						{selectedItems.length === 1 ? 'item' : 'items'}
					</span>
				</header>

				{#if selectedItems.length > 0}
					<ul class="agenda-list">
						{#each selectedItems as item (item.id)}
							<li>
								<button type="button" class="agenda-row" onclick={() => onOpenNote(item.id)}>
									<span class="dot" style="--dot: {noteDot(item)}"></span>
									<span class="agenda-title">{noteTitle(item)}</span>
									<span class="agenda-time">{noteTime(item)}</span>
								</button>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="calendar-empty">Nothing on this day.</p>
				{/if}
			</section>
		{:else if view === 'day'}
			<div class="day-view">
				<header class="day-hero">
					<span class="day-weekday">
						{anchorDate.toLocaleDateString([], { weekday: 'long' })}
					</span>
					<span class="day-big">{anchorDate.getDate()}</span>
					<span class="day-month">
						{anchorDate.toLocaleDateString([], { month: 'long', year: 'numeric' })}
					</span>
				</header>

				{#if selectedItems.length > 0}
					<ul class="agenda-list">
						{#each selectedItems as item (item.id)}
							<li>
								<button type="button" class="agenda-row" onclick={() => onOpenNote(item.id)}>
									<span class="dot" style="--dot: {noteDot(item)}"></span>
									<span class="agenda-title">{noteTitle(item)}</span>
									<span class="agenda-time">{noteTime(item)}</span>
								</button>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="calendar-empty">Nothing scheduled for this day.</p>
				{/if}
			</div>
		{:else}
			<div class="columns" style="--cols: {view === 'week' ? 7 : 3}">
				{#each view === 'week' ? weekDates : threeDayDates as date (dayKey(date))}
					{@const key = dayKey(date)}
					{@const dayItems = itemsFor(key)}
					<section class="day-column" aria-label={longDate(date)}>
						<header class="column-head">
							<span class="column-dow">{WEEKDAYS[date.getDay()]}</span>
							<span class="column-num" class:is-today={key === today}>{date.getDate()}</span>
						</header>

						<div class="column-list">
							{#each dayItems as item (item.id)}
								<button
									type="button"
									class="event-chip"
									class:is-done={item.kind === 'task' && item.progress >= 100}
									onclick={() => onOpenNote(item.id)}
								>
									<span class="dot" style="--dot: {noteDot(item)}"></span>
									<span class="event-chip-copy">
										<span class="event-chip-time">{noteTime(item)}</span>
										<span class="event-chip-title">{noteTitle(item)}</span>
									</span>
								</button>
							{/each}
						</div>
					</section>
				{/each}
			</div>
		{/if}
	</div>
</div>

<style>
	.calendar-panel {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-height: 0;
	}

	.calendar-toolbar {
		display: flex;
		flex: none;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 2px 0 14px;
	}

	.calendar-heading {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}

	.calendar-heading h2 {
		overflow: hidden;
		color: var(--text);
		font-size: 15px;
		font-weight: 600;
		letter-spacing: -0.01em;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.calendar-arrows {
		display: flex;
		flex: none;
		gap: 2px;
	}

	.calendar-arrow {
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		padding: 0;
		border: none;
		border-radius: 6px;
		background: transparent;
		color: var(--text-muted);
		cursor: pointer;
		transition:
			background-color 120ms ease,
			color 120ms ease,
			transform 120ms ease;
	}

	.calendar-arrow:hover {
		background: var(--overlay-2);
		color: var(--text);
	}

	.calendar-arrow:active {
		transform: scale(0.92);
	}

	.calendar-arrow:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 1px;
	}

	.view-wrap {
		position: relative;
		flex: none;
	}

	.view-toggle {
		display: flex;
		align-items: center;
		gap: 6px;
		height: 30px;
		padding: 0 9px;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: transparent;
		color: var(--text-soft);
		font-size: 12px;
		cursor: pointer;
		transition:
			background-color 120ms ease,
			border-color 120ms ease,
			color 120ms ease;
	}

	.view-toggle:hover {
		border-color: var(--line-strong);
		background: var(--overlay-1);
		color: var(--text);
	}

	.view-toggle:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 1px;
	}

	.view-menu {
		position: absolute;
		top: calc(100% + 6px);
		right: 0;
		z-index: 60;
		display: flex;
		flex-direction: column;
		min-width: 150px;
		padding: 4px;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: var(--bg);
		box-shadow: var(--shadow-pop);
		transform-origin: top right;
	}

	.view-menu button {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 8px 10px;
		border: none;
		border-radius: 6px;
		background: transparent;
		color: var(--text-soft);
		font-size: 12.5px;
		cursor: pointer;
		text-align: left;
	}

	.view-menu button:hover,
	.view-menu button:focus-visible {
		background: var(--overlay-2);
		color: var(--text);
	}

	.calendar-body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding-bottom: 10px;
	}

	.weekdays {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		padding-bottom: 6px;
		color: var(--text-faint);
		font-size: 10px;
		letter-spacing: 0.05em;
		text-align: center;
		text-transform: uppercase;
	}

	.month-grid {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		overflow: hidden;
		border-top: 1px solid var(--line);
		border-left: 1px solid var(--line);
		border-radius: 10px;
	}

	.month-cell {
		position: relative;
		min-height: 78px;
		padding: 6px;
		border-right: 1px solid var(--line);
		border-bottom: 1px solid var(--line);
		transition: background-color 120ms ease;
	}

	.month-cell:hover {
		background: var(--overlay-1);
	}

	.month-cell.is-selected {
		background: var(--overlay-1);
		box-shadow: inset 0 0 0 1px var(--line-strong);
	}

	.month-cell.is-outside .cell-number,
	.month-cell.is-outside .cell-list {
		opacity: 0.42;
	}

	.cell-select {
		position: absolute;
		inset: 0;
		z-index: 0;
		padding: 0;
		border: none;
		background: transparent;
		cursor: pointer;
	}

	.cell-select:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: -2px;
	}

	.cell-number {
		position: relative;
		z-index: 1;
		display: inline-grid;
		place-items: center;
		min-width: 18px;
		height: 18px;
		padding: 0 4px;
		border-radius: 999px;
		color: var(--text-muted);
		font-size: 10.5px;
		pointer-events: none;
	}

	.cell-number.is-today {
		background: var(--today);
		color: #fff;
		font-weight: 600;
	}

	.cell-list {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		gap: 1px;
		margin-top: 3px;
		pointer-events: none;
	}

	.cell-item {
		display: flex;
		align-items: center;
		gap: 4px;
		width: 100%;
		min-width: 0;
		padding: 1px 2px;
		border: none;
		border-radius: 4px;
		background: transparent;
		color: var(--text-soft);
		font-size: 9.5px;
		line-height: 1.35;
		cursor: pointer;
		pointer-events: auto;
		text-align: left;
		transition: background-color 110ms ease;
	}

	.cell-item:hover {
		background: var(--overlay-2);
	}

	.cell-item-title {
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.cell-more {
		padding-left: 9px;
		color: var(--text-faint);
		font-size: 9px;
		line-height: 1.35;
	}

	.dot {
		flex: none;
		width: 5px;
		height: 5px;
		border-radius: 50%;
		background: var(--dot, var(--text));
	}

	.day-agenda {
		margin-top: 16px;
		padding-top: 14px;
		border-top: 1px solid var(--line);
	}

	.agenda-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 10px;
		margin-bottom: 8px;
	}

	.agenda-head h3 {
		color: var(--text);
		font-size: 12.5px;
		font-weight: 600;
	}

	.agenda-head span {
		flex: none;
		color: var(--text-faint);
		font-size: 11px;
	}

	.agenda-list {
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.agenda-row {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		padding: 7px 8px;
		border: none;
		border-radius: 7px;
		background: transparent;
		color: var(--text-soft);
		cursor: pointer;
		text-align: left;
		transition: background-color 120ms ease;
	}

	.agenda-row:hover {
		background: var(--overlay-2);
	}

	.agenda-row:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 1px;
	}

	.agenda-title {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		font-size: 12px;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.agenda-row.is-done .agenda-title,
	.cell-item.is-done .cell-item-title,
	.event-chip.is-done .event-chip-title {
		color: var(--text-faint);
		text-decoration: line-through;
	}

	.agenda-time {
		flex: none;
		color: var(--text-faint);
		font-size: 10.5px;
	}

	.calendar-empty {
		padding: 10px 2px;
		color: var(--text-faint);
		font-size: 12px;
	}

	.day-view {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.day-hero {
		display: flex;
		align-items: baseline;
		gap: 10px;
		padding: 6px 0 14px;
		border-bottom: 1px solid var(--line);
	}

	.day-weekday {
		color: var(--text-muted);
		font-size: 12px;
	}

	.day-big {
		color: var(--text);
		font-size: 34px;
		font-weight: 600;
		line-height: 1;
	}

	.day-month {
		color: var(--text-faint);
		font-size: 12px;
	}

	.columns {
		display: grid;
		grid-template-columns: repeat(var(--cols, 7), minmax(0, 1fr));
		gap: 1px;
		overflow: hidden;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--line);
	}

	.day-column {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-height: 220px;
		padding: 8px 7px;
		background: var(--bg);
	}

	.column-head {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		padding-bottom: 6px;
		border-bottom: 1px solid var(--line);
	}

	.column-dow {
		color: var(--text-faint);
		font-size: 9.5px;
		letter-spacing: 0.05em;
		text-transform: uppercase;
	}

	.column-num {
		display: grid;
		place-items: center;
		width: 20px;
		height: 20px;
		border-radius: 50%;
		color: var(--text-soft);
		font-size: 11px;
	}

	.column-num.is-today {
		background: var(--today);
		color: #fff;
		font-weight: 600;
	}

	.column-list {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.event-chip {
		display: flex;
		align-items: flex-start;
		gap: 5px;
		padding: 6px 6px 6px 7px;
		border: none;
		border-radius: 6px;
		background: var(--overlay-1);
		color: var(--text-soft);
		cursor: pointer;
		text-align: left;
		transition: background-color 120ms ease;
	}

	.event-chip:hover {
		background: var(--overlay-3);
	}

	.event-chip .dot {
		margin-top: 3px;
	}

	.event-chip-copy {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}

	.event-chip-time {
		color: var(--text-faint);
		font-size: 9px;
	}

	.event-chip-title {
		overflow: hidden;
		color: var(--text-soft);
		font-size: 10.5px;
		line-height: 1.35;
	}

	.year-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
		gap: 16px 18px;
	}

	.year-month {
		min-width: 0;
	}

	.year-month-title {
		display: block;
		width: 100%;
		padding: 2px 2px 6px;
		border: none;
		background: transparent;
		color: var(--text);
		font-size: 12px;
		font-weight: 600;
		cursor: pointer;
		text-align: left;
	}

	.year-month-title:hover {
		color: var(--text-muted);
	}

	.mini-weekdays,
	.mini-grid {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
	}

	.mini-weekdays span {
		color: var(--text-faint);
		font-size: 7.5px;
		text-align: center;
	}

	.mini-day {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 1px;
		height: 19px;
		padding: 0;
		border: none;
		border-radius: 4px;
		background: transparent;
		color: var(--text-muted);
		font-size: 8.5px;
		cursor: pointer;
		transition:
			background-color 110ms ease,
			color 110ms ease;
	}

	.mini-day:hover {
		background: var(--overlay-2);
		color: var(--text);
	}

	.mini-day.is-outside {
		opacity: 0.35;
	}

	.mini-day.is-today {
		background: var(--today);
		color: #fff;
	}

	.mini-dots {
		display: flex;
		gap: 1px;
		height: 3px;
	}

	.mini-dot {
		width: 2.5px;
		height: 2.5px;
		border-radius: 50%;
		background: var(--dot, var(--text));
	}

	.schedule-view {
		display: flex;
		flex-direction: column;
		gap: 24px;
		padding-top: 2px;
	}

	.schedule-month-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 10px;
		margin-bottom: 2px;
		padding-bottom: 8px;
		border-bottom: 1px solid var(--line);
	}

	.schedule-month-head h3 {
		color: var(--text);
		font-size: 13px;
		font-weight: 600;
	}

	.schedule-month-head span {
		color: var(--text-faint);
		font-size: 11px;
	}

	.schedule-day {
		display: flex;
		gap: 12px;
		padding: 8px 0;
		border-bottom: 1px solid var(--line);
	}

	.schedule-day:last-child {
		border-bottom: none;
	}

	.schedule-date {
		display: flex;
		flex: none;
		flex-direction: column;
		align-items: center;
		gap: 1px;
		width: 34px;
	}

	.schedule-dow {
		color: var(--text-faint);
		font-size: 9px;
		letter-spacing: 0.05em;
		text-transform: uppercase;
	}

	.schedule-num {
		color: var(--text-soft);
		font-size: 15px;
		line-height: 1.2;
	}

	.schedule-date.is-today .schedule-num {
		color: var(--today);
		font-weight: 600;
	}

	.schedule-items {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	@media (max-width: 700px) {
		.month-cell {
			min-height: 54px;
			padding: 3px;
		}

		.cell-item {
			width: auto;
			padding: 0;
		}

		.cell-item-title {
			display: none;
		}

		.cell-list {
			flex-direction: row;
			flex-wrap: wrap;
			gap: 2px;
		}

		.cell-more {
			display: none;
		}

		.year-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.day-column {
			min-height: 180px;
			padding: 6px 4px;
		}

		.column-dow {
			display: none;
		}
	}
</style>
