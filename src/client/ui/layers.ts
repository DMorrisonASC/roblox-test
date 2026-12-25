// Centralized ScreenGui layer registry for Don't Spill It!.
// Keeping all DisplayOrder and ScreenInsets contracts in one module prevents
// individual screen builders from inventing conflicting z-orders or inset modes.
//
// DisplayOrder hierarchy:
//   10 - DontSpillItHudGui     (CoreUISafeInsets: lobby & gameplay HUD edges)
//   15 - DontSpillItScreenGui  (full-bleed Winners Podium)
//   18 - DontSpillItOverlayGui (full-bleed ballot and toasts)
//   20 - AdminPanelGui         (developer controls during gameplay and voting)
//   21 - DontSpillItOverlayGui while a menu or modal owns input. The admin
//        chip can otherwise overlap the close button on a narrow viewport.

export interface UiLayerSet {
	readonly hudGui: ScreenGui;
	readonly screenGui: ScreenGui;
	readonly overlayGui: ScreenGui;
	readonly setModalOpen: (open: boolean) => void;
}

export function createUiLayers(playerGui: PlayerGui): UiLayerSet {
	const hudGui = new Instance("ScreenGui");
	hudGui.Name = "DontSpillItHudGui";
	hudGui.ResetOnSpawn = false;
	hudGui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling;
	// CoreUISafeInsets keeps the HUD clear of Roblox's top-left menu/chat
	// buttons and device hardware notches while still filling the playable area.
	hudGui.ScreenInsets = Enum.ScreenInsets.CoreUISafeInsets;
	hudGui.DisplayOrder = 10;

	const screenGui = new Instance("ScreenGui");
	screenGui.Name = "DontSpillItScreenGui";
	screenGui.ResetOnSpawn = false;
	screenGui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling;
	// Full-screen menu and winners backdrops must reach the physical screen
	// edges without leaving letterboxed bars behind the top bar or notches.
	screenGui.IgnoreGuiInset = true;
	screenGui.ScreenInsets = Enum.ScreenInsets.None;
	screenGui.DisplayOrder = 15;

	const overlayGui = new Instance("ScreenGui");
	overlayGui.Name = "DontSpillItOverlayGui";
	overlayGui.ResetOnSpawn = false;
	overlayGui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling;
	overlayGui.IgnoreGuiInset = true;
	overlayGui.ScreenInsets = Enum.ScreenInsets.None;
	overlayGui.DisplayOrder = 18;

	// Parent after configuration so Roblox does not run an incomplete layout pass.
	hudGui.Parent = playerGui;
	screenGui.Parent = playerGui;
	overlayGui.Parent = playerGui;

	return {
		hudGui,
		screenGui,
		overlayGui,
		setModalOpen: (open) => {
			overlayGui.DisplayOrder = open ? 21 : 18;
		},
	};
}
