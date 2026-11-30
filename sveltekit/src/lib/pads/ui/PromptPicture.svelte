<!--
	@component
	The question's picture (PadQuestion.picture: the Question of the Day's), drawn small at the
	start of the prompt on a pad. Nothing without one, and nothing when it doesn't load (never a
	broken image).
-->
<script lang="ts">
	interface Props {
		/** the picture's URL, if the question has one */
		src?: string;
	}

	let { src }: Props = $props();

	/** the URL that didn't load (a new picture tries again) */
	let failed = $state('');
</script>

{#if src && failed !== src}
	<img
		class="prompt-picture"
		{src}
		alt=""
		draggable={false}
		data-prompt-picture
		onerror={() => (failed = src ?? '')}
	/>
{/if}

<style>
	.prompt-picture {
		display: inline-block;
		width: auto;
		max-width: 3.2em;
		height: 1.9em;
		margin-right: 0.3em;
		border-radius: 0.3em;
		object-fit: contain;
		vertical-align: middle;
		pointer-events: none;
	}
</style>
