// Placeholder. Shared design dimensions for interactive surfaces. This
// module stays independent of Roblox instances so safe-area math is testable.
export const TICKET_ACTION = 52;
export const SECTION_CLOSE = 54;
export const RACE_ACTION = 46;
export const SHEET_ACTION = 62;
export const COMPACT_SHEET = 416;
export const WIDE_SHEET = 880;

export function sheetLayout(width: number, height: number) {
	const portrait = height > width;
	const availableWidth = width * (portrait ? 0.94 : 0.82);
	const availableHeight = height * (portrait ? 0.78 : 0.94);
	const stacked = portrait || availableWidth < WIDE_SHEET * 0.74;
	return { availableWidth, availableHeight, stacked };
}

export function sheetFit(width: number, height: number, designWidth: number, designHeight: number) {
	const bounds = sheetLayout(width, height);
	const xFit = bounds.availableWidth / designWidth;
	const yFit = bounds.availableHeight / designHeight;
	// Preserve readable controls. A tall sheet scrolls within the safe area.
	const heightLimit = yFit < 0.74 ? 0.74 : yFit > 1 ? 1 : yFit;
	const scale = xFit < heightLimit ? xFit : heightLimit;
	return { scale, scroll: designHeight * scale > bounds.availableHeight + 1, maxHeight: bounds.availableHeight };
}

export function touchDockScale(scale: number) {
	const target = 0.96 / scale;
	return target > 1 ? target : 1;
}
