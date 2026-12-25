// Shared TypeScript view-model types for the Don't Spill It! UI layer.
// Defining these interfaces in one place decouples Fusion screens and reusable
// components from whether live server backends or Admin QA preview fixtures
// supply the values.

import type { PowerId } from "shared/dontSpillIt/powers";

export type UiScreenId = "LobbyHud" | "GameplayHud" | "WinnersPodium";

export type UiModalId = "None" | "MainMenu" | "Shop" | "Inventory" | "Fusion" | "Settings" | "Quests";

export type Rarity = "Common" | "Rare" | "Epic" | "Legendary";

export type InventoryCategory = "Skills" | "Cosmetics" | "Powers";

export type CosmeticEquipCategory = "Bowl" | "Soup" | "Trail" | "Emote";

export type ShopCategory = "Chests" | "Powers" | "Cosmetics" | "Gamepasses";

export type CurrencyKind = "Coins" | "Gems" | "Robux";

export type ToastKind = "Success" | "Info" | "Warning";

export type GraphicsQuality = "Low" | "Medium" | "High";

export type ButtonVariant = "PrimaryYellow" | "SecondaryPurple" | "SuccessGreen" | "DangerRed";

export type ButtonVisualState = "Default" | "Hover" | "Pressed" | "Selected" | "Disabled" | "Active";

export interface ShopItem {
	readonly id: string;
	readonly name: string;
	readonly category: ShopCategory;
	readonly rarity: Rarity;
	readonly assetKey: import("shared/uiAssets").UiAssetKey;
	readonly price: number;
	readonly currency: CurrencyKind;
	readonly quantityLabel: string;
	readonly description: string;
	readonly comingSoon?: boolean;
}

export interface InventoryItem {
	readonly id: string;
	readonly name: string;
	readonly rarity: Rarity;
	readonly assetKey: import("shared/uiAssets").UiAssetKey;
	readonly description: string;
	readonly equipped: boolean;
	readonly quantity: number;
	readonly category?: InventoryCategory;
	readonly powerId?: PowerId;
	readonly tokenId?: string;
	readonly cosmeticCategory?: CosmeticEquipCategory;
	readonly kindBadge?: string;
}

export interface PlayerProfileSnapshot {
	readonly EquippedBowlSkin?: string;
	readonly EquippedSoupStyle?: string;
	readonly EquippedTrail?: string;
	readonly EquippedEmote?: string;
	readonly UnlockedBowls?: Record<string, boolean>;
	readonly UnlockedSoups?: Record<string, boolean>;
	readonly UnlockedTrails?: Record<string, boolean>;
	readonly UnlockedEmotes?: Record<string, boolean>;
	readonly Achievements?: Record<string, boolean>;
	readonly Wins?: number;
	readonly Qualifications?: number;
	readonly TournamentsCompleted?: number;
}

export interface LeaderboardRowEntry {
	readonly userId: number;
	readonly name: string;
	readonly soup: number;
	readonly qualified: boolean;
	readonly eliminated: boolean;
}

export interface FusionRecipePreview {
	readonly input1Id: string;
	readonly input2Id: string;
	readonly outputName: string;
	readonly outputRarity: Rarity;
	readonly outputAssetKey: import("shared/uiAssets").UiAssetKey;
	readonly successPercent?: number;
}

export interface WinnerEntry {
	readonly place: number;
	readonly userId?: number;
	readonly displayName: string;
	readonly rewardText?: string;
	readonly isPreview?: boolean;
}

export interface ToastMessage {
	readonly id: number;
	readonly kind: ToastKind;
	readonly title: string;
	readonly subtitle: string;
}

export interface ConfirmDialogRequest {
	readonly title: string;
	readonly message: string;
	readonly confirmLabel: string;
	readonly cancelLabel: string;
	readonly onConfirm: () => void;
	readonly onCancel?: () => void;
}

export interface PlayerCurrencySnapshot {
	readonly coins?: number;
	readonly gems?: number;
}

export interface PlayerXpSnapshot {
	readonly level?: number;
	readonly currentXp?: number;
	readonly nextLevelXp?: number;
}

export interface SettingsState {
	readonly musicVolume: number;
	readonly sfxVolume: number;
	readonly cameraShake: boolean;
	readonly uiAnimations: boolean;
	readonly graphicsQuality: GraphicsQuality;
}
