import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appSettings, defaultSettings } from '#lib/settings/app-settings.svelte.ts';
import { activeSoundMap, soundSource, stopSound, updateSound } from './sounds.ts';

// The slides' sounds, with the Settings page's overrides. Audio is faked: each one records what it
// plays, and a test can make it fail to load.
class FakeAudio {
	static made: FakeAudio[] = [];
	src: string;
	paused = true;
	listeners: Record<string, (() => void)[]> = {};
	constructor(src: string) {
		this.src = src;
		FakeAudio.made.push(this);
	}
	play() {
		this.paused = false;
		return Promise.resolve();
	}
	pause() {
		this.paused = true;
	}
	addEventListener(type: string, listener: () => void) {
		(this.listeners[type] ??= []).push(listener);
	}
	fire(type: string) {
		for (const listener of this.listeners[type] ?? []) listener();
	}
}

beforeEach(() => {
	FakeAudio.made = [];
	vi.stubGlobal('Audio', FakeAudio);
	vi.spyOn(console, 'error').mockImplementation(() => {});
	Object.assign(appSettings, defaultSettings());
	activeSoundMap.clear();
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	Object.assign(appSettings, defaultSettings());
});

const played = () => FakeAudio.made.map((audio) => audio.src);

describe('soundSource', () => {
	it('gives the built-in file of each sound', () => {
		expect(soundSource('present', {})).toBe('/sounds/yay.mp3');
		expect(soundSource('absent', {})).toBe('/sounds/aww.mp3');
		expect(soundSource('bonk', {})).toBe('/sounds/bonk.mp3');
		expect(soundSource('correct', {})).toBe('/sounds/correct.mp3');
		expect(soundSource('incorrect', {})).toBe('/sounds/incorrect.mp3');
	});

	it("gives the class's own file, or nothing when it is turned off", () => {
		const overrides = { present: 'http://pb/files/cheer.mp3', absent: null };
		expect(soundSource('present', overrides)).toBe('http://pb/files/cheer.mp3');
		expect(soundSource('absent', overrides)).toBeNull();
		expect(soundSource('correct', overrides)).toBe('/sounds/correct.mp3');
	});

	it('plays the built-in file for an empty override, and nothing for an unknown sound', () => {
		expect(soundSource('correct', { correct: '' })).toBe('/sounds/correct.mp3');
		expect(soundSource('fanfare', {})).toBeNull();
	});

	it('follows appSettings by default', () => {
		appSettings.sounds = { incorrect: null };
		expect(soundSource('incorrect')).toBeNull();
		appSettings.sounds = {};
		expect(soundSource('incorrect')).toBe('/sounds/incorrect.mp3');
	});
});

describe('updateSound', () => {
	it('plays the built-in sound, as before', () => {
		updateSound('one-guess', 'correct');
		expect(played()).toEqual(['/sounds/correct.mp3']);
		expect(activeSoundMap.has('one-guess')).toBe(true);
	});

	it("plays the class's own file instead", () => {
		appSettings.sounds = { present: 'http://pb/files/cheer.mp3' };
		updateSound('person1', 'present');
		expect(played()).toEqual(['http://pb/files/cheer.mp3']);
	});

	it('plays nothing for a sound that is off, and stops what played on that id', () => {
		updateSound('person1', 'present');
		const first = FakeAudio.made[0];
		appSettings.sounds = { absent: null };
		updateSound('person1', 'absent');
		expect(played()).toEqual(['/sounds/yay.mp3']);
		expect(first.paused).toBe(true);
		expect(activeSoundMap.has('person1')).toBe(false);
	});

	it("falls back to the built-in sound when the class's file can't be loaded", () => {
		appSettings.sounds = { correct: 'http://pb/files/gone.mp3' };
		updateSound('find-day', 'correct');
		FakeAudio.made[0].fire('error');
		expect(played()).toEqual(['http://pb/files/gone.mp3', '/sounds/correct.mp3']);
		expect(activeSoundMap.get('find-day')?.src).toBe('/sounds/correct.mp3');
	});

	it('stops with an empty sound, and on stopSound', () => {
		updateSound('person1', 'present');
		updateSound('person1', '');
		expect(FakeAudio.made[0].paused).toBe(true);
		updateSound('person2', 'absent');
		stopSound('person2');
		expect(FakeAudio.made[1].paused).toBe(true);
		expect(activeSoundMap.size).toBe(0);
	});

	it('leaves a sound that ended out of the playing ones (and a newer one on its id alone)', () => {
		updateSound('a', 'correct');
		const first = FakeAudio.made[0];
		updateSound('a', 'incorrect');
		first.fire('ended');
		expect(activeSoundMap.get('a')?.src).toBe('/sounds/incorrect.mp3');
		FakeAudio.made[1].fire('ended');
		expect(activeSoundMap.has('a')).toBe(false);
	});
});
