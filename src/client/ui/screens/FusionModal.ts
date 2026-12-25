import Fusion from "@rbxts/fusion-3.0";
import { ChunkyButton } from "client/ui/components/ChunkyButton";
import { FusionSlotCard } from "client/ui/components/ItemSlotCard";
import { ModalShell } from "client/ui/components/ModalShell";
import type { UiStore } from "client/ui/uiStore";
import { UI_ASSETS } from "shared/uiAssets";

// Screen 05 — Fusion Modal (Figma 7:503).
// Displays Input Slot 1 + Input Slot 2 -> Output Preview Slot + Fuse action.
// Placeholder. Keep the artboard's empty slots until main has token ownership
// and recipes. The controls explain availability without implying a purchase
// will supply ingredients or asking the player to confirm a fictional spend.
export function FusionModal(scope: Fusion.Scope<typeof Fusion>, store: UiStore): Frame {
	const visible = Fusion.Computed(scope, (use) => use(store.activeModal) === "Fusion");
	const uiAnims = store.settings.uiAnimations;
	const unavailable = () => store.notifyBackendUnavailable("Fusion");
	return ModalShell(scope, {
		name: "FusionModal",
		title: "Fusion • Preview",
		iconKey: "fusion",
		designWidth: 980,
		designHeight: 432,
		paddingHorizontal: 28,
		paddingBottom: 28,
		bodyGap: 24,
		visible,
		uiAnimations: uiAnims,
		onClose: () => store.closeModal(),
		children: [
			Fusion.New(
				scope,
				"Frame",
			)({
				Name: "FusionStage",
				LayoutOrder: 2,
				Size: new UDim2(1, 0, 0, 220),
				BackgroundTransparency: 1,
				[Fusion.Children]: [
					Fusion.New(
						scope,
						"UIListLayout",
					)({
						FillDirection: Enum.FillDirection.Horizontal,
						HorizontalAlignment: Enum.HorizontalAlignment.Center,
						VerticalAlignment: Enum.VerticalAlignment.Center,
						SortOrder: Enum.SortOrder.LayoutOrder,
						Padding: new UDim(0, 22),
					}),
					FusionSlotCard(scope, {
						name: "InputSlot1",
						itemName: "Empty Slot",
						rarity: undefined,
						assetKey: undefined,
						layoutOrder: 1,
						uiAnimations: uiAnims,
						onActivated: unavailable,
					}),
					Fusion.New(
						scope,
						"ImageLabel",
					)({
						Name: "PlusGlyph",
						LayoutOrder: 2,
						Size: UDim2.fromOffset(42, 42),
						BackgroundTransparency: 1,
						Image: UI_ASSETS.fusionPlus,
						ResampleMode: Enum.ResamplerMode.Default,
						ScaleType: Enum.ScaleType.Fit,
					}),
					FusionSlotCard(scope, {
						name: "InputSlot2",
						itemName: "Empty Slot",
						rarity: undefined,
						assetKey: undefined,
						layoutOrder: 3,
						uiAnimations: uiAnims,
						onActivated: unavailable,
					}),
					Fusion.New(
						scope,
						"ImageLabel",
					)({
						Name: "FusionArrow",
						LayoutOrder: 4,
						Size: UDim2.fromOffset(64, 44),
						BackgroundTransparency: 1,
						Image: UI_ASSETS.fusionArrow,
						ResampleMode: Enum.ResamplerMode.Default,
						ScaleType: Enum.ScaleType.Fit,
					}),
					FusionSlotCard(scope, {
						name: "OutputSlot",
						isOutput: true,
						itemName: "Unavailable",
						rarity: undefined,
						assetKey: undefined,
						layoutOrder: 5,
						uiAnimations: uiAnims,
					}),
				],
			}),
			ChunkyButton(scope, {
				label: "Fuse",
				variant: "SuccessGreen",
				size: UDim2.fromOffset(260, 60),
				layoutOrder: 3,
				uiAnimations: uiAnims,
				onActivated: unavailable,
			}),
		],
	});
}
