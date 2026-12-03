// Keeping the window's scrollbar from moving a page sideways.

/**
 * Keeps the place of the window's scrollbar while a page is open (`scrollbar-gutter: stable` on
 * <html>), until the returned function is called. A page that gets just taller than the window
 * (the Icons page's room for Select's bar, a short filter, an icon added live) then never gets
 * narrower when its scrollbar appears, so nothing in it moves sideways. Where scrollbars take no
 * room (phones, tablets, overlay scrollbars) it changes nothing. The dialogs' scroll lock (zag)
 * sees it and leaves the page's padding alone, so a dialog doesn't move the page either.
 *
 * ```ts
 * onMount(() => keepScrollbarPlace());
 * ```
 */
export function keepScrollbarPlace(root: HTMLElement = document.documentElement): () => void {
	const style = root.style;
	const before = style.getPropertyValue('scrollbar-gutter');
	const priority = style.getPropertyPriority('scrollbar-gutter');
	style.setProperty('scrollbar-gutter', 'stable');
	return () => {
		if (before) style.setProperty('scrollbar-gutter', before, priority);
		else style.removeProperty('scrollbar-gutter');
	};
}
