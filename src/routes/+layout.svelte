<script lang="ts">
	import '../app.css';
	import logoLight from '#lib/assets/logo-light.svg';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={logoLight} />
	<link rel="apple-touch-icon" href={logoLight} />
</svelte:head>

{@render children()}
