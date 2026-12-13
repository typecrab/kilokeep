<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import Check from '@lucide/svelte/icons/check';
	import FileText from '@lucide/svelte/icons/file-text';
	import Keyboard from '@lucide/svelte/icons/keyboard';
	import HardDrive from '@lucide/svelte/icons/hard-drive';
	import Search from '@lucide/svelte/icons/search';
	import SquareCheckBig from '@lucide/svelte/icons/square-check-big';
	import logo from '#lib/assets/logo-dark.svg';
	import Keycap from '#lib/components/Keycap.svelte';
	import { resolve } from '$app/paths';

	const repo = 'https://github.com/typecrab/kilokeep';
	const openApp = resolve('/default/[[id]]', {});

	const features = [
		{
			icon: FileText,
			title: 'Markdown notes',
			copy: 'Write in plain markdown. The preview hides the syntax until your cursor lands on it.'
		},
		{
			icon: SquareCheckBig,
			title: 'Tasks with progress',
			copy: 'A checkbox for done, or drag the rounded square to 25, 50, or 75 percent'
		},
		{
			icon: CalendarDays,
			title: 'Events and calendar',
			copy: 'An event carries a start, an end, and an optional muted color'
		},
		{
			icon: Search,
			title: 'Search and tags',
			copy: 'Search titles, bodies, and tags. Tab accepts the tag you were about to type'
		},
		{
			icon: HardDrive,
			title: 'Local vault',
			copy: 'Everything lives in IndexedDB on this device. No account, no server, and no sync spinner'
		},
		{
			icon: Keyboard,
			title: 'Keyboard-first',
			copy: 'Search, create, tag, find, and open the cheat sheet without leaving the keys'
		}
	];

	const calendarFacts = [
		{ lead: 'Schedule', copy: 'Every task and event, including the ones behind you' },
		{ lead: 'Six views', copy: 'Schedule, Today, 3-Days, Weeks, Months, and Years' },
		{
			lead: 'Marks',
			copy: 'A rounded square for tasks, a dot for events, a filled circle for today'
		},
		{ lead: 'Today', copy: 'Jump back without closing the note you were reading' }
	];

	const privacyFacts = [
		'Every note stays in this browser’s IndexedDB',
		'Nothing is sent to a server, because there is no server',
		'No account, no sign-in, no cloud sync',
		'Exports are readable JSON files you keep'
	];

	const vaultRows = [
		{ term: 'Storage', detail: 'IndexedDB' },
		{ term: 'Account', detail: 'Not required' },
		{ term: 'Cloud sync', detail: 'None' },
		{ term: 'Analytics', detail: 'None' },
		{ term: 'Backup file', detail: '.kilokeepvault' },
		{ term: 'Format', detail: 'Plain JSON' }
	];

	const shortcuts = [
		{ label: 'Search the vault', keys: ['ctrl', 'space'] },
		{ label: 'New note, task, or event', keys: ['ctrl', 'alt', 'n'] },
		{ label: 'Edit the open item’s tags', keys: ['ctrl', 'g'] },
		{ label: 'Find inside a note', keys: ['ctrl', 'shift', 'k'] },
		{ label: 'Keyboard cheat sheet', keys: ['ctrl', '/'] },
		{ label: 'Close a menu or item', keys: ['esc'] }
	];

	const weekdays = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

	type PreviewDay = {
		label: number;
		outside?: boolean;
		today?: boolean;
		task?: boolean;
		event?: boolean;
	};

	const marks: Record<number, { task?: boolean; event?: boolean }> = {
		3: { task: true },
		8: { event: true },
		11: { task: true, event: true },
		17: { event: true },
		22: { task: true },
		26: { event: true }
	};

	const previewDays: PreviewDay[] = [
		{ label: 29, outside: true },
		{ label: 30, outside: true },
		...Array.from({ length: 31 }, (_, index) => ({
			label: index + 1,
			today: index + 1 === 11,
			...(marks[index + 1] ?? {})
		})),
		{ label: 1, outside: true },
		{ label: 2, outside: true }
	];
</script>

{#snippet githubIcon(size = 16)}
	<svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
		<path
			d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z"
		/>
	</svg>
{/snippet}

<svelte:head>
	<title>KiloKeep — notes, tasks, and events in one local vault</title>
	<meta
		name="description"
		content="KiloKeep keeps notes, tasks, and events in one local-first vault stored in your browser. No account, no cloud sync."
	/>
	<meta property="og:title" content="KiloKeep — notes, tasks, and events in one local vault" />
	<meta
		property="og:description"
		content="One vault for notes, tasks, and events. Local-first and built for the keyboard."
	/>
	<meta property="og:type" content="website" />
</svelte:head>

<div class="landing">
	<header class="site-header">
		<div class="wrap header-inner">
			<a class="brand" href={resolve('/')} aria-label="KiloKeep home">
				<img src={logo} alt="" width="22" height="22" />
				<span>KiloKeep</span>
			</a>

			<nav class="site-nav" aria-label="Sections">
				<a href="#features">Features</a>
				<a href="#calendar">Calendar</a>
				<a href="#privacy">Privacy</a>
				<a href="#shortcuts">Shortcuts</a>
			</nav>

			<div class="header-actions">
				<a class="github" href={repo} target="_blank" rel="noreferrer">
					{@render githubIcon(15)}
					<span class="github-name">typecrab/kilokeep</span>
				</a>

				<a class="button button-primary" href={openApp}>
					Open App
					<ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
				</a>
			</div>
		</div>
	</header>

	<main>
		<section class="hero wrap">
			<div class="hero-copy">
				<p class="kicker">
					<span class="dot" aria-hidden="true"></span>Local-first, no account
				</p>

				<h1>Keep a thousand small things.</h1>

				<p class="lede">
					Notes, tasks, and events in one vault that lives in your browser. Stored on this device,
					and quiet enough to forget until you need it.
				</p>

				<div class="hero-actions">
					<a class="button button-primary button-large" href={openApp}>
						Open App
						<ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
					</a>
					<a class="button button-quiet button-large" href="#features">See what’s inside</a>
				</div>

				<p class="hero-note">IndexedDB · .kilokeepvault backups · no account</p>
			</div>

			<div class="hero-visual" aria-hidden="true">
				<div class="app-window">
					<div class="app-bar">
						<span class="traffic">
							<i class="is-red"></i><i class="is-amber"></i><i class="is-green"></i>
						</span>
						<span class="app-address">kilokeep / default</span>
						<span class="app-lock"><HardDrive size={11} strokeWidth={1.75} />Local</span>
					</div>

					<div class="app-grid">
						<div class="app-side">
							<div class="side-head">
								<span class="side-brand">
									<img src={logo} alt="" width="14" height="14" />
									<span>KiloKeep</span>
								</span>
								<span class="side-vault">Default</span>
							</div>

							<div class="side-search">
								<Search size={11} strokeWidth={1.75} />
								<span>Search</span>
								<span class="side-keys">
									<Keycap value="ctrl" />
									<Keycap value="space" />
								</span>
							</div>

							<div class="side-card">
								<div class="side-card-head">
									<span>This week</span>
									<CalendarDays size={11} strokeWidth={1.75} />
								</div>
								<div class="side-row">
									<span class="mini-square is-done"><Check size={8} strokeWidth={3} /></span>
									<span class="side-row-title is-done">Draft the launch note</span>
									<span class="side-row-meta">Today</span>
								</div>
								<div class="side-row">
									<span class="mini-square">
										<span class="mini-fill" style="height: 50%"></span>
									</span>
									<span class="side-row-title">Review the calendar</span>
									<span class="side-row-meta">Fri</span>
								</div>
								<div class="side-row">
									<span class="mini-event"></span>
									<span class="side-row-title">Design sync</span>
									<span class="side-row-meta">09:30</span>
								</div>
							</div>

							<p class="side-label">Notes</p>

							<div class="side-note is-active">
								<span class="side-note-copy">
									<span class="side-note-title">Ship the homepage</span>
									<span class="side-note-preview">A quiet place for the work that matters</span>
								</span>
								<span class="tag">work</span>
							</div>

							<div class="side-note">
								<span class="side-note-copy">
									<span class="side-note-title">Reading list</span>
									<span class="side-note-preview">Designing for calm, local-first software</span>
								</span>
								<span class="tag">ideas</span>
							</div>
						</div>

						<div class="app-main">
							<div class="main-bar">
								<span class="traffic">
									<i class="is-red"></i><i class="is-amber"></i><i class="is-green"></i>
								</span>
								<span class="main-when">Edited just now</span>
							</div>

							<h3>Ship the homepage</h3>

							<div class="main-tags">
								<span class="tag">work</span>
								<span class="tag">design</span>
								<span class="tag-add">+</span>
							</div>

							<p class="main-copy">
								Markdown stays out of the way. Formatting appears only when the cursor needs it.
							</p>

							<div class="main-lines">
								<span style="width: 86%"></span>
								<span style="width: 70%"></span>
								<span style="width: 44%"></span>
							</div>

							<div class="main-agenda">
								<div class="main-agenda-head">
									<span>Friday, 11 December</span>
									<span>3 items</span>
								</div>
								<div class="main-agenda-row">
									<span class="mini-event"></span>
									<span>Design sync</span>
									<span class="main-time">09:30</span>
								</div>
								<div class="main-agenda-row">
									<span class="mini-event is-sage"></span>
									<span>Deep work</span>
									<span class="main-time">11:00 – 13:00</span>
								</div>
								<div class="main-agenda-row">
									<span class="mini-square is-done"><Check size={8} strokeWidth={3} /></span>
									<span class="is-done">Finish the launch note</span>
									<span class="main-time">16:00</span>
								</div>
							</div>
						</div>
					</div>
				</div>
			</div>
		</section>

		<section class="section wrap" id="features">
			<header class="section-head">
				<p class="section-label">What it does</p>
				<h2>One vault for the three things you keep.</h2>
				<p class="section-lede">
					Most tools split writing, doing, and scheduling into three products. KiloKeep keeps them
					on the same page, in the same vault.
				</p>
			</header>

			<ol class="spec-list">
				{#each features as feature, index (feature.title)}
					{@const Icon = feature.icon}
					<li class="spec-row">
						<span class="spec-index">{String(index + 1).padStart(2, '0')}</span>
						<h3 class="spec-title">
							<Icon size={16} strokeWidth={1.75} aria-hidden="true" />
							<span>{feature.title}</span>
						</h3>
						<p class="spec-copy">{feature.copy}</p>
					</li>
				{/each}
			</ol>
		</section>

		<section class="section wrap" id="calendar">
			<div class="split">
				<div class="split-copy">
					<p class="section-label">Calendar</p>
					<h2>The month, printed.</h2>
					<p class="section-lede">
						Every task and event lands on a date. Open the calendar from the schedule card and step
						back a year or into a single day.
					</p>

					<ul class="ruled-list">
						{#each calendarFacts as fact (fact.lead)}
							<li>
								<span class="ruled-lead">{fact.lead}</span>
								<span class="ruled-copy">{fact.copy}</span>
							</li>
						{/each}
					</ul>

					<a class="text-link" href={openApp}>
						Open the calendar
						<ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
					</a>
				</div>

				<div class="calendar-sheet" aria-hidden="true">
					<div class="sheet-head">
						<span class="sheet-month">December 2026</span>
						<span class="sheet-view">Months</span>
					</div>

					<div class="sheet-weekdays">
						{#each weekdays as weekday, index (index)}
							<span>{weekday}</span>
						{/each}
					</div>

					<div class="sheet-grid">
						{#each previewDays as day (day.label + (day.outside ? 'o' : 'i'))}
							<div class="sheet-day" class:is-outside={day.outside} class:is-today={day.today}>
								<span class="sheet-number">{day.label}</span>
								<span class="sheet-marks">
									{#if day.task}
										<span class="mark is-task"></span>
									{/if}
									{#if day.event}
										<span class="mark is-event"></span>
									{/if}
								</span>
							</div>
						{/each}
					</div>

					<div class="sheet-agenda">
						<div class="sheet-agenda-head">
							<span>Today</span>
							<span>2 items</span>
						</div>
						<div class="sheet-agenda-row">
							<span class="mark is-task"></span>
							<span>Review the launch note</span>
							<span class="sheet-time">10:00</span>
						</div>
						<div class="sheet-agenda-row">
							<span class="mark is-event"></span>
							<span>Design sync</span>
							<span class="sheet-time">09:30</span>
						</div>
					</div>
				</div>
			</div>
		</section>

		<section class="section wrap" id="privacy">
			<div class="split">
				<div class="split-copy">
					<p class="section-label">Privacy</p>
					<h2>The server is your laptop.</h2>
					<p class="section-lede">
						KiloKeep has no server to send your notes to. The vault lives in your browser and stays
						there.
					</p>

					<ul class="ruled-list">
						{#each privacyFacts as fact, index (index)}
							<li>
								<span class="ruled-lead">{String(index + 1).padStart(2, '0')}</span>
								<span class="ruled-copy">{fact}</span>
							</li>
						{/each}
					</ul>

					<a class="text-link" href={openApp}>
						Open your vault
						<ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
					</a>
				</div>

				<article class="receipt" aria-label="Vault details">
					<div class="receipt-head">
						<span class="receipt-brand">
							<img src={logo} alt="" width="16" height="16" />
							<span>KiloKeep</span>
						</span>
						<span class="receipt-no">No. 0001</span>
					</div>

					<p class="receipt-title">Vault receipt</p>

					<dl class="receipt-rows">
						{#each vaultRows as row (row.term)}
							<div>
								<dt>{row.term}</dt>
								<dd>{row.detail}</dd>
							</div>
						{/each}
					</dl>

					<div class="receipt-total">
						<span>Leaves this device</span>
						<strong>Nothing</strong>
					</div>

					<p class="receipt-foot">
						<HardDrive size={11} strokeWidth={1.75} aria-hidden="true" />
						Stored in this browser
					</p>
				</article>
			</div>
		</section>

		<section class="section wrap" id="shortcuts">
			<header class="section-head">
				<p class="section-label">Keyboard</p>
				<h2>Six chords cover most of it.</h2>
				<p class="section-lede">
					The things you reach for most are one chord away. The full sheet is inside the app.
				</p>
			</header>

			<ul class="shortcut-list">
				{#each shortcuts as shortcut (shortcut.label)}
					<li>
						<span>{shortcut.label}</span>
						<span class="shortcut-keys">
							{#each shortcut.keys as key (key)}
								<Keycap value={key} />
							{/each}
						</span>
					</li>
				{/each}
			</ul>

			<p class="shortcut-note">
				Use <Keycap value="command" /> and <Keycap value="option" /> on macOS. Tags also open with
				<Keycap value="ctrl" />
				<Keycap value="d" />.
			</p>
		</section>

		<section class="closing wrap">
			<div class="closing-copy">
				<p class="section-label">Start here</p>
				<h2>Open the vault.</h2>
				<p class="closing-lede">No sign-up. The first note saves itself.</p>

				<div class="closing-actions">
					<a class="button button-primary button-large" href={openApp}>
						Open App
						<ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
					</a>
					<a class="github" href={repo} target="_blank" rel="noreferrer">
						{@render githubIcon(15)}
						<span>typecrab/kilokeep</span>
					</a>
				</div>
			</div>

			<img class="closing-mark" src={logo} alt="" width="96" height="96" />
		</section>
	</main>

	<footer class="site-footer">
		<div class="wrap footer-inner">
			<a class="brand" href={resolve('/')} aria-label="KiloKeep home">
				<img src={logo} alt="" width="18" height="18" />
				<span>KiloKeep</span>
			</a>

			<p class="footer-note">Local-first, yours</p>

			<nav class="footer-nav" aria-label="Footer">
				<a class="github" href={repo} target="_blank" rel="noreferrer">
					{@render githubIcon(14)}
					<span>typecrab/kilokeep</span>
				</a>
				<a href={openApp}>Open App</a>
			</nav>
		</div>
	</footer>
</div>

<style>
	.landing {
		/* Warm graphite for the page; the app keeps its own neutral ramp. */
		--bg: #0b0a09;
		--panel: #121110;
		--raised: #1a1816;
		--line: #272420;
		--line-strong: #3a3530;
		--text: #f2eee6;
		--text-soft: #d2ccc1;
		--text-muted: #a19a8f;
		--text-faint: #8a8377;
		--overlay-1: rgba(255, 255, 255, 0.04);
		--overlay-2: rgba(255, 255, 255, 0.07);
		--overlay-3: rgba(255, 255, 255, 0.11);
		--shadow-pop: 0 16px 40px rgba(0, 0, 0, 0.5);
		--shadow-dialog: 0 32px 80px rgba(0, 0, 0, 0.6);
		--today: #2f6fed;
		--accent-ink: #a8c4ff;
		--display:
			'Geist Sans', 'Inter', ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont,
			'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
		--mono: 'Geist Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;

		min-height: 100dvh;
		background: var(--bg);
		color: var(--text);
		font-family: var(--display);
		--font: var(--display);
	}

	:global(:root[data-theme='light']) .landing {
		--bg: #f5f1e6;
		--panel: #fffdf6;
		--raised: #efe9da;
		--line: #e0d9c9;
		--line-strong: #c9c0ac;
		--text: #14120c;
		--text-soft: #3d3830;
		--text-muted: #5f584b;
		--text-faint: #6f6758;
		--overlay-1: rgba(20, 18, 12, 0.035);
		--overlay-2: rgba(20, 18, 12, 0.06);
		--overlay-3: rgba(20, 18, 12, 0.1);
		--shadow-pop: 0 16px 40px rgba(28, 24, 16, 0.1);
		--shadow-dialog: 0 32px 80px rgba(28, 24, 16, 0.14);
		--accent-ink: #2445a8;
	}

	.wrap {
		width: min(1160px, 100%);
		margin: 0 auto;
		padding-inline: clamp(20px, 4vw, 40px);
	}

	/* Header */

	.site-header {
		position: sticky;
		top: 0;
		z-index: 20;
		border-bottom: 1px solid var(--line);
		background: var(--bg);
		background: color-mix(in srgb, var(--bg) 86%, transparent);
		backdrop-filter: blur(16px);
	}

	.header-inner {
		display: flex;
		align-items: center;
		gap: 32px;
		height: 64px;
	}

	.brand {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 10px;
		color: var(--text);
		font-family: var(--display);
		font-size: 18px;
		font-weight: 600;
		letter-spacing: -0.01em;
		text-decoration: none;
	}

	.brand img {
		border-radius: 5px;
	}

	.site-nav {
		display: flex;
		align-items: center;
		gap: 24px;
	}

	.site-nav a {
		color: var(--text-muted);
		font-size: 13px;
		text-decoration: none;
		transition: color 140ms ease;
	}

	.site-nav a:hover {
		color: var(--text);
	}

	.header-actions {
		display: flex;
		align-items: center;
		gap: 16px;
		margin-left: auto;
	}

	.github {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		color: var(--text-muted);
		font-family: var(--mono);
		font-size: 12px;
		text-decoration: none;
		transition: color 140ms ease;
	}

	.github:hover {
		color: var(--text);
	}

	.github:focus-visible,
	.site-nav a:focus-visible,
	.footer-nav a:focus-visible,
	.brand:focus-visible,
	.text-link:focus-visible {
		outline: 1px solid var(--accent-ink);
		outline-offset: 4px;
		border-radius: 2px;
	}

	/* Buttons */

	.button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		height: 36px;
		padding: 0 16px;
		border: 1px solid transparent;
		border-radius: 8px;
		font-family: inherit;
		font-size: 13px;
		font-weight: 500;
		line-height: 1;
		text-decoration: none;
		white-space: nowrap;
		cursor: pointer;
		transition:
			background-color 140ms ease,
			border-color 140ms ease,
			color 140ms ease,
			transform 140ms ease;
	}

	.button:active {
		transform: scale(0.98);
	}

	.button:focus-visible {
		outline: 1px solid var(--accent-ink);
		outline-offset: 2px;
	}

	.button-primary {
		background: var(--text);
		color: var(--bg);
	}

	.button-primary:hover {
		background: var(--text-soft);
	}

	.button-quiet {
		border-color: var(--line-strong);
		color: var(--text-soft);
	}

	.button-quiet:hover {
		border-color: var(--text-faint);
		color: var(--text);
	}

	.button-large {
		height: 40px;
		padding: 0 20px;
		font-size: 14px;
	}

	/* Hero */

	.hero {
		display: grid;
		grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.05fr);
		align-items: center;
		gap: clamp(40px, 4vw, 64px);
		min-height: calc(100svh - 64px);
		padding-block: clamp(48px, 6vw, 80px);
	}

	.hero-copy {
		max-width: 520px;
		animation: rise 520ms cubic-bezier(0.2, 0, 0, 1) both;
	}

	.hero-visual {
		min-width: 0;
		animation: rise 560ms cubic-bezier(0.2, 0, 0, 1) 60ms both;
	}

	.kicker {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		color: var(--text-faint);
		font-family: var(--mono);
		font-size: 11px;
		letter-spacing: 0.02em;
	}

	.dot {
		width: 5px;
		height: 5px;
		border-radius: 50%;
		background: var(--today);
	}

	.hero h1 {
		max-width: none;
		margin-top: 24px;
		font-family: var(--display);
		font-size: clamp(44px, 4.9vw, 64px);
		font-weight: 600;
		letter-spacing: -0.04em;
		line-height: 1.02;
	}

	.lede {
		max-width: 46ch;
		margin-top: 24px;
		color: var(--text-muted);
		font-size: 16px;
		line-height: 1.6;
	}

	.hero-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 32px;
	}

	.hero-note {
		margin-top: 20px;
		color: var(--text-faint);
		font-family: var(--mono);
		font-size: 11px;
	}

	/* App preview */

	.app-window {
		overflow: hidden;
		border: 1px solid var(--line);
		border-radius: 14px;
		background: var(--panel);
		box-shadow: var(--shadow-dialog);
	}

	.app-bar {
		display: flex;
		align-items: center;
		gap: 12px;
		height: 40px;
		padding: 0 16px;
		border-bottom: 1px solid var(--line);
		background: var(--overlay-1);
	}

	.traffic {
		display: inline-flex;
		flex: none;
		gap: 6px;
	}

	.traffic i {
		display: block;
		width: 8px;
		height: 8px;
		border-radius: 50%;
	}

	.traffic i.is-red {
		background: #f26b5e;
	}

	.traffic i.is-amber {
		background: #e8b04b;
	}

	.traffic i.is-green {
		background: #61b26a;
	}

	.app-address {
		color: var(--text-faint);
		font-family: var(--mono);
		font-size: 11px;
	}

	.app-lock {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		margin-left: auto;
		color: var(--text-faint);
		font-family: var(--mono);
		font-size: 11px;
	}

	.app-grid {
		display: grid;
		grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr);
		min-height: 432px;
	}

	.app-side {
		display: flex;
		flex-direction: column;
		gap: 12px;
		min-width: 0;
		padding: 16px 14px;
		border-right: 1px solid var(--line);
	}

	.side-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}

	.side-brand {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 12px;
		font-weight: 500;
	}

	.side-brand img {
		border-radius: 3px;
	}

	.side-vault {
		color: var(--text-faint);
		font-family: var(--mono);
		font-size: 11px;
	}

	.side-search {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 30px;
		padding: 0 8px;
		border: 1px solid var(--line);
		border-radius: 7px;
		color: var(--text-faint);
		font-size: 12px;
	}

	.side-keys {
		display: inline-flex;
		gap: 3px;
		margin-left: auto;
		transform: scale(0.78);
		transform-origin: right center;
	}

	.side-card {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 10px 10px 8px;
		border: 1px solid var(--line);
		border-radius: 9px;
	}

	.side-card-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding-bottom: 6px;
		color: var(--text-muted);
		font-size: 11px;
		font-weight: 500;
	}

	.side-row {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		padding-block: 3px;
	}

	.side-row-title {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		color: var(--text-soft);
		font-size: 12px;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.side-row-title.is-done {
		color: var(--text-faint);
		text-decoration: line-through;
	}

	.side-row-meta {
		flex: none;
		color: var(--text-faint);
		font-family: var(--mono);
		font-size: 11px;
	}

	.mini-square {
		position: relative;
		display: inline-grid;
		flex: none;
		place-items: center;
		overflow: hidden;
		width: 12px;
		height: 12px;
		border: 1px solid var(--line-strong);
		border-radius: 3px;
		color: var(--bg);
	}

	.mini-square.is-done {
		border-color: var(--text-muted);
		background: var(--text);
	}

	.mini-fill {
		position: absolute;
		right: 0;
		bottom: 0;
		left: 0;
		background: var(--text);
	}

	.mini-event {
		flex: none;
		width: 6px;
		height: 6px;
		margin-inline: 3px;
		border-radius: 50%;
		background: var(--text-muted);
	}

	.mini-event.is-sage {
		background: #7f9d88;
	}

	.side-label {
		padding-top: 4px;
		color: var(--text-faint);
		font-size: 11px;
		font-weight: 500;
	}

	.side-note {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		padding: 7px 8px;
		border-radius: 7px;
	}

	.side-note.is-active {
		background: var(--overlay-2);
	}

	.side-note-copy {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.side-note-title {
		overflow: hidden;
		color: var(--text-soft);
		font-size: 12px;
		font-weight: 500;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.side-note-preview {
		overflow: hidden;
		color: var(--text-faint);
		font-size: 11px;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.tag {
		flex: none;
		padding: 2px 7px;
		border: 1px solid var(--line);
		border-radius: 999px;
		color: var(--text-faint);
		font-size: 11px;
		line-height: 1.4;
	}

	.app-main {
		display: flex;
		flex-direction: column;
		min-width: 0;
		padding: 16px 20px 20px;
	}

	.main-bar {
		display: flex;
		align-items: center;
		gap: 12px;
		padding-bottom: 20px;
	}

	.main-when {
		color: var(--text-faint);
		font-family: var(--mono);
		font-size: 11px;
	}

	.app-main h3 {
		font-family: var(--display);
		font-size: 24px;
		font-weight: 600;
		letter-spacing: -0.02em;
		line-height: 1.15;
	}

	.main-tags {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px;
		margin-top: 12px;
	}

	.tag-add {
		display: inline-grid;
		place-items: center;
		width: 18px;
		height: 18px;
		border-radius: 50%;
		color: var(--text-faint);
		font-size: 11px;
	}

	.main-copy {
		max-width: 38ch;
		margin-top: 16px;
		color: var(--text-muted);
		font-size: 12px;
		line-height: 1.6;
	}

	.main-lines {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin-top: 16px;
	}

	.main-lines span {
		height: 3px;
		border-radius: 999px;
		background: var(--overlay-3);
	}

	.main-agenda {
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin-top: auto;
		padding: 10px 12px;
		border: 1px solid var(--line);
		border-radius: 9px;
	}

	.main-agenda-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding-bottom: 6px;
		color: var(--text-muted);
		font-family: var(--mono);
		font-size: 11px;
	}

	.main-agenda-head span:last-child {
		color: var(--text-faint);
	}

	.main-agenda-row {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		padding-block: 4px;
		color: var(--text-soft);
		font-size: 12px;
	}

	.main-agenda-row > span:nth-child(2) {
		flex: 1;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.main-agenda-row .is-done {
		color: var(--text-faint);
		text-decoration: line-through;
	}

	.main-time {
		flex: none;
		color: var(--text-faint);
		font-family: var(--mono);
		font-size: 11px;
	}

	/* Sections */

	.section {
		padding-block: clamp(64px, 8vw, 112px) 0;
		scroll-margin-top: 80px;
	}

	.section-head {
		max-width: 640px;
	}

	.section-label {
		color: var(--text-faint);
		font-family: var(--mono);
		font-size: 11px;
		letter-spacing: 0.04em;
	}

	.section h2 {
		margin-top: 16px;
		font-family: var(--display);
		font-size: clamp(30px, 3.8vw, 46px);
		font-weight: 600;
		letter-spacing: -0.035em;
		line-height: 1.08;
	}

	.section-lede {
		margin-top: 16px;
		color: var(--text-muted);
		font-size: 15px;
		line-height: 1.65;
	}

	/* Feature spec list */

	.spec-list {
		margin: 48px 0 0;
		padding: 0;
		border-bottom: 1px solid var(--line);
		list-style: none;
	}

	.spec-row {
		display: grid;
		grid-template-columns: 48px minmax(0, 0.9fr) minmax(0, 1.4fr);
		gap: 24px;
		align-items: baseline;
		padding-block: 20px;
		border-top: 1px solid var(--line);
		transition: background-color 140ms ease;
	}

	.spec-row:hover {
		background: var(--overlay-1);
	}

	.spec-index {
		color: var(--text-faint);
		font-family: var(--mono);
		font-size: 11px;
	}

	.spec-title {
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: 15px;
		font-weight: 500;
		letter-spacing: -0.01em;
	}

	.spec-title :global(svg) {
		flex: none;
		color: var(--text-muted);
	}

	.spec-copy {
		max-width: 58ch;
		color: var(--text-muted);
		font-size: 14px;
		line-height: 1.55;
	}

	/* Split sections */

	.split {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		align-items: center;
		gap: clamp(40px, 5vw, 80px);
	}

	.split-copy {
		max-width: 480px;
	}

	.ruled-list {
		margin: 32px 0 0;
		padding: 0;
		border-bottom: 1px solid var(--line);
		list-style: none;
	}

	.ruled-list li {
		display: grid;
		grid-template-columns: 104px minmax(0, 1fr);
		gap: 16px;
		align-items: baseline;
		padding-block: 12px;
		border-top: 1px solid var(--line);
	}

	.ruled-lead {
		color: var(--text-faint);
		font-family: var(--mono);
		font-size: 11px;
	}

	.ruled-copy {
		color: var(--text-soft);
		font-size: 14px;
		line-height: 1.55;
	}

	.text-link {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		margin-top: 28px;
		color: var(--text);
		font-size: 13px;
		font-weight: 500;
		text-decoration: none;
		transition: color 140ms ease;
	}

	.text-link:hover {
		color: var(--text-muted);
	}

	/* Calendar sheet */

	.calendar-sheet {
		width: 100%;
		max-width: 440px;
		justify-self: end;
		padding: 24px;
		border: 1px solid var(--line);
		border-radius: 16px;
		background: var(--panel);
		box-shadow: var(--shadow-pop);
	}

	.sheet-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 12px;
		padding-bottom: 20px;
	}

	.sheet-month {
		font-family: var(--display);
		font-size: 22px;
		font-weight: 600;
		letter-spacing: 0;
	}

	.sheet-view {
		padding: 3px 8px;
		border: 1px solid var(--line);
		border-radius: 6px;
		color: var(--text-muted);
		font-family: var(--mono);
		font-size: 11px;
	}

	.sheet-weekdays {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		padding-bottom: 8px;
		color: var(--text-faint);
		font-family: var(--mono);
		font-size: 11px;
		text-align: center;
	}

	.sheet-grid {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		overflow: hidden;
		border-top: 1px solid var(--line);
		border-left: 1px solid var(--line);
		border-radius: 8px;
	}

	.sheet-day {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 3px;
		min-height: 44px;
		padding: 6px 2px 4px;
		border-right: 1px solid var(--line);
		border-bottom: 1px solid var(--line);
	}

	.sheet-day.is-outside {
		color: var(--text-faint);
		opacity: 0.5;
	}

	.sheet-number {
		display: grid;
		place-items: center;
		width: 20px;
		height: 20px;
		border-radius: 50%;
		color: var(--text-muted);
		font-family: var(--mono);
		font-size: 11px;
	}

	.sheet-day.is-today .sheet-number {
		background: var(--today);
		color: #fff;
	}

	.sheet-marks {
		display: flex;
		gap: 3px;
		height: 5px;
	}

	.mark {
		display: block;
		flex: none;
		width: 5px;
		height: 5px;
	}

	.mark.is-task {
		border-radius: 1px;
		background: var(--text-soft);
	}

	.mark.is-event {
		border-radius: 50%;
		background: var(--text-faint);
	}

	.sheet-agenda {
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin-top: 20px;
	}

	.sheet-agenda-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding-bottom: 6px;
		color: var(--text-faint);
		font-family: var(--mono);
		font-size: 11px;
	}

	.sheet-agenda-row {
		display: flex;
		align-items: center;
		gap: 10px;
		padding-block: 6px;
		border-top: 1px solid var(--line);
		color: var(--text-soft);
		font-size: 12px;
	}

	.sheet-agenda-row > span:nth-child(2) {
		flex: 1;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.sheet-time {
		color: var(--text-faint);
		font-family: var(--mono);
		font-size: 11px;
	}

	/* Receipt */

	.receipt {
		width: 100%;
		max-width: 400px;
		justify-self: end;
		padding: 24px;
		border: 1px solid var(--line);
		border-radius: 12px;
		background: var(--panel);
		box-shadow: var(--shadow-pop);
		font-family: var(--mono);
		font-variant-numeric: tabular-nums;
	}

	.receipt-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}

	.receipt-brand {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		font-family: var(--display);
		font-size: 14px;
		font-weight: 600;
		letter-spacing: -0.01em;
	}

	.receipt-brand img {
		border-radius: 4px;
	}

	.receipt-no {
		color: var(--text-faint);
		font-size: 11px;
	}

	.receipt-title {
		margin-top: 20px;
		font-family: var(--display);
		font-size: 22px;
		font-weight: 600;
		letter-spacing: 0;
	}

	.receipt-rows {
		margin: 20px 0 0;
		border-bottom: 1px dashed var(--line-strong);
	}

	.receipt-rows > div {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 16px;
		padding-block: 8px;
		border-top: 1px dashed var(--line-strong);
		font-size: 12px;
	}

	.receipt-rows dt {
		color: var(--text-faint);
	}

	.receipt-rows dd {
		margin: 0;
		color: var(--text-soft);
		text-align: right;
	}

	.receipt-total {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 16px;
		padding-block: 16px 12px;
		font-size: 12px;
	}

	.receipt-total span {
		color: var(--text-faint);
	}

	.receipt-total strong {
		color: var(--text);
		font-size: 13px;
		font-weight: 500;
	}

	.receipt-foot {
		display: flex;
		align-items: center;
		gap: 8px;
		padding-top: 12px;
		border-top: 1px solid var(--line);
		color: var(--text-faint);
		font-size: 11px;
		line-height: 1.5;
	}

	.receipt-foot :global(svg) {
		flex: none;
	}

	/* Shortcuts */

	.shortcut-list {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		column-gap: 48px;
		margin: 48px 0 0;
		padding: 0;
		border-bottom: 1px solid var(--line);
		list-style: none;
	}

	.shortcut-list li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		padding-block: 14px;
		border-top: 1px solid var(--line);
		color: var(--text-soft);
		font-size: 14px;
	}

	.shortcut-keys {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 4px;
	}

	.shortcut-note {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
		margin-top: 20px;
		color: var(--text-faint);
		font-size: 12px;
		line-height: 2;
	}

	/* Closing */

	.closing {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 48px;
		margin-top: clamp(72px, 9vw, 120px);
		padding-block: clamp(56px, 7vw, 80px) clamp(56px, 7vw, 88px);
		border-top: 1px solid var(--line);
	}

	.closing-copy {
		max-width: 560px;
	}

	.closing h2 {
		margin-top: 16px;
		font-family: var(--display);
		font-size: clamp(40px, 5.4vw, 64px);
		font-weight: 600;
		letter-spacing: -0.04em;
		line-height: 1.04;
	}

	.closing-lede {
		margin-top: 16px;
		color: var(--text-muted);
		font-size: 15px;
	}

	.closing-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 24px;
		margin-top: 32px;
	}

	.closing-mark {
		flex: none;
		border-radius: 20px;
		box-shadow: var(--shadow-pop);
	}

	/* Footer */

	.site-footer {
		border-top: 1px solid var(--line);
	}

	.footer-inner {
		display: flex;
		align-items: center;
		gap: 24px;
		padding-block: 24px 40px;
	}

	.footer-note {
		color: var(--text-faint);
		font-family: var(--mono);
		font-size: 11px;
	}

	.footer-nav {
		display: flex;
		align-items: center;
		gap: 24px;
		margin-left: auto;
	}

	.footer-nav a {
		color: var(--text-faint);
		font-size: 12px;
		text-decoration: none;
		transition: color 140ms ease;
	}

	.footer-nav a:hover {
		color: var(--text);
	}

	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(8px);
		}
	}

	@media (max-width: 1080px) {
		.site-nav {
			gap: 20px;
		}

		.github-name {
			display: none;
		}
	}

	@media (max-width: 960px) {
		.hero {
			grid-template-columns: minmax(0, 1fr);
			gap: 48px;
			min-height: 0;
			padding-top: 64px;
		}

		.hero-copy {
			max-width: 620px;
		}

		.hero-visual {
			max-width: 640px;
			width: 100%;
		}

		.split {
			grid-template-columns: minmax(0, 1fr);
			gap: 48px;
		}

		.split-copy {
			max-width: 620px;
		}

		.calendar-sheet,
		.receipt {
			justify-self: start;
			max-width: 480px;
		}

		.closing-mark {
			width: 72px;
			height: 72px;
			border-radius: 16px;
		}
	}

	@media (max-width: 760px) {
		.site-nav {
			display: none;
		}

		.header-inner {
			height: 60px;
			gap: 16px;
		}

		.spec-row {
			grid-template-columns: 40px minmax(0, 1fr);
			gap: 16px;
		}

		.spec-copy {
			grid-column: 2;
		}

		.shortcut-list {
			grid-template-columns: minmax(0, 1fr);
			column-gap: 0;
		}

		.shortcut-list li {
			padding-block: 12px;
		}

		.closing {
			flex-direction: column;
			align-items: flex-start;
			gap: 32px;
		}

		.closing-mark {
			display: none;
		}
	}

	@media (max-width: 560px) {
		.app-grid {
			grid-template-columns: minmax(0, 1fr);
			min-height: 0;
		}

		.app-side {
			border-right: none;
			border-bottom: 1px solid var(--line);
		}

		.side-card,
		.side-note:last-child {
			display: none;
		}

		.main-copy {
			font-size: 13px;
		}

		.sheet-day {
			min-height: 40px;
		}

		.ruled-list li {
			grid-template-columns: 1fr;
			gap: 4px;
		}

		.hero h1 {
			font-size: 44px;
		}

		.hero-note {
			font-size: 11px;
			line-height: 1.6;
		}

		.footer-inner {
			flex-wrap: wrap;
			gap: 16px;
		}

		.footer-nav {
			width: 100%;
			margin-left: 0;
		}
	}
</style>
