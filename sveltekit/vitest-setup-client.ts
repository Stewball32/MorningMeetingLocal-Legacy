import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';

// required for svelte5 + jsdom as jsdom does not support matchMedia
Object.defineProperty(window, 'matchMedia', {
	writable: true,
	enumerable: true,
	value: vi.fn().mockImplementation((query) => ({
		matches: false,
		media: query,
		onchange: null,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn(),
		dispatchEvent: vi.fn()
	}))
});

// jsdom has no Web Animations: Svelte's transitions (e.g. a dialog's fade) finish at once
if (!Element.prototype.animate) {
	Element.prototype.animate = function () {
		const animation = {
			onfinish: null as (() => void) | null,
			cancel: () => {},
			finish: () => {},
			currentTime: 0,
			playState: 'finished'
		};
		queueMicrotask(() => animation.onfinish?.());
		return animation as unknown as Animation;
	};
}

// add more mocks here if you need them
