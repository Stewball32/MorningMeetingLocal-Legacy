import { appSettings, type AppSettings } from '#lib/settings/app-settings.svelte.ts';

/**
 * A map for sound effects used in the app: the built-in file of each sound. The Settings page can
 * give a sound a file of the class's own, or turn it off (appSettings.sounds).
 */
export const soundMap = new Map<string, string>([
	['present', '/sounds/yay.mp3'],
	['absent', '/sounds/aww.mp3'],
	['bonk', '/sounds/bonk.mp3'],
	['correct', '/sounds/correct.mp3'],
	['incorrect', '/sounds/incorrect.mp3']
]);

/**
 * The file a sound plays: the class's own file from the Settings page, else the built-in one;
 * null when it is turned off there, or when there is no such sound.
 */
export function soundSource(
	sound: string,
	overrides: AppSettings['sounds'] = appSettings.sounds
): string | null {
	const override = (overrides as Record<string, string | null | undefined>)[sound];
	if (override === null) return null;
	if (typeof override === 'string' && override) return override;
	return soundMap.get(sound) ?? null;
}

// map of the sounds currently playing
export const activeSoundMap = new Map<string, HTMLAudioElement>();

/**
 * Plays a file on `id` (stopping what played there). If it can't be loaded (e.g. the class's own
 * file is gone), `fallback` plays instead.
 */
export const playFile = (id: string, src: string, fallback?: string | null) => {
	stopSound(id);
	const audio = new Audio(src);
	activeSoundMap.set(id, audio);
	audio.play().catch((error) => {
		console.error(`Error playing sound: ${error}`);
	});
	audio.addEventListener('ended', () => {
		if (activeSoundMap.get(id) === audio) activeSoundMap.delete(id);
	});
	if (fallback && fallback !== src) {
		audio.addEventListener('error', () => {
			if (activeSoundMap.get(id) !== audio) return;
			console.error(`Couldn't load the sound ${src}; playing the built-in one instead.`);
			playFile(id, fallback);
		});
	}
	return audio;
};

const playSound = (id: string, sound: string) => {
	if (!soundMap.has(sound)) {
		console.error(`Sound ${sound} not found in soundMap.`);
		return;
	}
	const src = soundSource(sound);
	if (!src) return; // turned off on the Settings page
	playFile(id, src, soundMap.get(sound));
};

export const updateSound = (id: string, sound: string) => {
	if (!sound) return stopSound(id); // stop sound on id if empty string
	if (activeSoundMap.has(id)) stopSound(id); // stop sound on id if already playing
	playSound(id, sound); // play sound on id
};

export const stopSound = (id: string) => {
	const audio = activeSoundMap.get(id);
	if (audio) {
		audio.pause();
		activeSoundMap.delete(id);
	}
};
