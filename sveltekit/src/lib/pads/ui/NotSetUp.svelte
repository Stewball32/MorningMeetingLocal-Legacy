<!--
	@component
	A pad on a server without the answer pads migration (DEPLOY.md, "Answer pads"): a friendly
	card instead of the faces. The pad checks again now and then, so it comes back by itself once
	the update is done.
-->
<section class="not-set-up" data-not-set-up>
	<p class="title">Feelings answers aren't set up on this server yet.</p>
	<p>Use the board for now. This page tries again by itself.</p>
</section>

<style>
	.not-set-up {
		display: flex;
		flex: 1 1 0;
		min-height: 0;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.75rem;
		padding: 1.5rem;
		text-align: center;
		font-size: clamp(1rem, 3.5vmin, 1.4rem);
		color: #4b4639;
	}
	.title {
		font-size: 1.3em;
		font-weight: 800;
	}
</style>
