<!--
	@component
	Where the faces go while today's answers are still on their way (a few milliseconds; longer on
	a busy Pi or a slow Wi-Fi). No faces yet, so nothing can be tapped: a tap before the saved picks
	are known would replace them. Quiet: nothing for a moment, then three soft dots.
-->
<div class="answers-loading" data-answers-loading role="status" aria-label="Loading">
	<span></span>
	<span></span>
	<span></span>
</div>

<style>
	.answers-loading {
		display: flex;
		flex: 1 1 0;
		min-height: 0;
		width: 100%;
		align-items: center;
		justify-content: center;
		gap: 14px;
		opacity: 0;
		animation: appear 0.3s ease-out 0.6s forwards;
	}
	span {
		width: 16px;
		height: 16px;
		border-radius: 9999px;
		background: #d8d2c4;
		animation: soft 1.2s ease-in-out infinite;
	}
	span:nth-child(2) {
		animation-delay: 0.2s;
	}
	span:nth-child(3) {
		animation-delay: 0.4s;
	}
	@keyframes appear {
		to {
			opacity: 1;
		}
	}
	@keyframes soft {
		50% {
			background: #b9b4a8;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		span {
			animation: none;
		}
	}
</style>
