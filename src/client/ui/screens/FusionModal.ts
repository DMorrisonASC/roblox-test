import Fusion from "@rbxts/fusion-3.0";
import { ChunkyButton } from "client/ui/components/ChunkyButton";
import { FusionSlotCard } from "client/ui/components/ItemSlotCard";
import { ModalShell } from "client/ui/components/ModalShell";
import { getFusionRecipes, getInventorySnapshot } from "client/ui/dataProvider";
import type { UiStore } from "client/ui/uiStore";
import { UI_ASSETS } from "shared/uiAssets";

// Screen 05 — Fusion Modal (Figma 7:503).
// Displays Input Slot 1 + Input Slot 2 -> Output Preview Slot + Fuse action.
// In Preview Mode clicking the input slots cycles available recipes so QA can
// verify dynamic slot updates; in Real Mode slots display empty unavailable
// states without inventing fusion recipes.
export function FusionModal(scope: Fusion.Scope<typeof Fusion>, store: UiStore): Frame {
	const visible = Fusion.Computed(scope, (use) => use(store.activeModal) === "Fusion");
	const uiAnims = store.settings.uiAnimations;
	const recipeIndex = Fusion.Value(scope, 0);

	const activeRecipe = Fusion.Computed(scope, (use) => {
		const recipes = getFusionRecipes(use(store.previewMode));
		if (recipes.isEmpty()) {
			return undefined;
		}
		return recipes[use(recipeIndex) % recipes.size()];
	});

	const input1Item = Fusion.Computed(scope, (use) => {
		const recipe = use(activeRecipe);
		if (recipe === undefined) {
			return undefined;
		}
		return getInventorySnapshot(use(store.previewMode)).find((i) => i.id === recipe.input1Id);
	});

	const input2Item = Fusion.Computed(scope, (use) => {
		const recipe = use(activeRecipe);
		if (recipe === undefined) {
			return undefined;
		}
		return getInventorySnapshot(use(store.previewMode)).find((i) => i.id === recipe.input2Id);
	});

	const cycleRecipe = (): void => {
		const recipes = getFusionRecipes(Fusion.peek(store.previewMode));
		if (recipes.isEmpty()) {
			store.notifyBackendUnavailable("Fusion");
			return;
		}
		store.settings.playUiClick();
		recipeIndex.set((Fusion.peek(recipeIndex) + 1) % recipes.size());
	};

	const fuseDisabled = Fusion.Computed(scope, (use) => use(activeRecipe) === undefined);

	return ModalShell(scope, {
		name: "FusionModal",
		title: "Fusion",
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
			Fusion.New(scope, "Frame")({
				Name: "FusionStage",
				LayoutOrder: 2,
				Size: new UDim2(1, 0, 0, 220),
				BackgroundTransparency: 1,
				[Fusion.Children]: [
					Fusion.New(scope, "UIListLayout")({
						FillDirection: Enum.FillDirection.Horizontal,
						HorizontalAlignment: Enum.HorizontalAlignment.Center,
						VerticalAlignment: Enum.VerticalAlignment.Center,
						SortOrder: Enum.SortOrder.LayoutOrder,
						Padding: new UDim(0, 22),
					}),
					FusionSlotCard(scope, {
						name: "InputSlot1",
						itemName: Fusion.Computed(scope, (use) => use(input1Item)?.name ?? "Empty Slot"),
						rarity: Fusion.Computed(scope, (use) => use(input1Item)?.rarity),
						assetKey: Fusion.Computed(scope, (use) => use(input1Item)?.assetKey),
						layoutOrder: 1,
						uiAnimations: uiAnims,
						onActivated: cycleRecipe,
					}),
					Fusion.New(scope, "ImageLabel")({
						Name: "PlusGlyph",
						LayoutOrder: 2,
						Size: UDim2.fromOffset(42, 42),
						BackgroundTransparency: 1,
						Image: UI_ASSETS.fusionPlus,
						ScaleType: Enum.ScaleType.Fit,
					}),
					FusionSlotCard(scope, {
						name: "InputSlot2",
						itemName: Fusion.Computed(scope, (use) => use(input2Item)?.name ?? "Empty Slot"),
						rarity: Fusion.Computed(scope, (use) => use(input2Item)?.rarity),
						assetKey: Fusion.Computed(scope, (use) => use(input2Item)?.assetKey),
						layoutOrder: 3,
						uiAnimations: uiAnims,
						onActivated: cycleRecipe,
					}),
					Fusion.New(scope, "ImageLabel")({
						Name: "FusionArrow",
						LayoutOrder: 4,
						Size: UDim2.fromOffset(64, 44),
						BackgroundTransparency: 1,
						Image: UI_ASSETS.fusionArrow,
						ScaleType: Enum.ScaleType.Fit,
					}),
					FusionSlotCard(scope, {
						name: "OutputSlot",
						isOutput: true,
						itemName: Fusion.Computed(scope, (use) => use(activeRecipe)?.outputName ?? "Unavailable"),
						rarity: Fusion.Computed(scope, (use) => use(activeRecipe)?.outputRarity),
						assetKey: Fusion.Computed(scope, (use) => use(activeRecipe)?.outputAssetKey),
						layoutOrder: 5,
						uiAnimations: uiAnims,
					}),
				],
			}),
			ChunkyButton(scope, {
				label: Fusion.Computed(scope, (use) =>
					use(activeRecipe) !== undefined ? "Fuse" : "Fusion Unavailable",
				),
				variant: "SuccessGreen",
				size: UDim2.fromOffset(260, 60),
				layoutOrder: 3,
				disabled: fuseDisabled,
				uiAnimations: uiAnims,
				onActivated: () => store.handleFuseClick(Fusion.peek(activeRecipe)),
			}),
		],
	});
}
