<!--
	@component
	A child's pad while they aren't on today's list (marked absent, or left unmarked while others in
	their group were marked here): the pad can't answer, and says so kindly. As soon as the board
	marks them here, the question shows by itself.
-->
<script lang="ts">
	let { name }: { name: string } = $props();
</script>

<section class="away" data-away-card>
	<p class="hi">Hi <strong>{name}</strong>!</p>
	<p>You're marked <em>not here</em> today.</p>
	<p>If you're here, tell your teacher!</p>
</section>

<style>
	.away {
		display: flex;
		flex: 1 1 0;
		min-height: 0;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.75rem;
		padding: 1.5rem;
		text-align: center;
		font-size: clamp(1.4rem, 5vmin, 2.5rem);
		line-height: 1.2;
	}
	.hi {
		font-size: 1.3em;
	}
</style>
