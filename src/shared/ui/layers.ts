// Layer contracts for the chunky shop. The sheet layer is intentionally above
// splashes and below the round wipe/toast layers used by other systems; keep
// the name, DisplayOrder and inset contract here so a second screen cannot
// create a competing ScreenGui with a different draw order.

export const SHEET_GUI_NAME = "SheetGui";
export const SHEET_DISPLAY_ORDER = 37;

export function getSheetScreenGui(): ScreenGui {
	const players = game.GetService("Players");
	const playerGui = players.LocalPlayer.WaitForChild("PlayerGui");
	if (!playerGui.IsA("PlayerGui")) {
		warn(`[Shop] expected PlayerGui, got ${playerGui.ClassName}; sheet UI may not render`);
	}

	const existing = playerGui.FindFirstChild(SHEET_GUI_NAME);
	if (existing !== undefined && existing.IsA("ScreenGui")) {
		existing.ScreenInsets = Enum.ScreenInsets.CoreUISafeInsets;
		existing.DisplayOrder = SHEET_DISPLAY_ORDER;
		existing.ResetOnSpawn = false;
		existing.ZIndexBehavior = Enum.ZIndexBehavior.Sibling;
		existing.Enabled = true;
		return existing;
	}

	const gui = new Instance("ScreenGui");
	gui.Name = SHEET_GUI_NAME;
	gui.ScreenInsets = Enum.ScreenInsets.CoreUISafeInsets;
	gui.DisplayOrder = SHEET_DISPLAY_ORDER;
	gui.ResetOnSpawn = false;
	// Sibling ordering keeps each sheet's internal ZIndex ladder local to the
	// sheet. Under Global ordering two visible sheets with the same base ZIndex
	// can interleave: a blank later surface paints over an earlier sheet's face
	// while the earlier sheet's higher-ZIndex labels still draw on top.
	gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling;
	gui.Enabled = true;
	gui.Parent = playerGui;
	return gui;
}
