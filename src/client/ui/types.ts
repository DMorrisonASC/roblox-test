// Presentation types only. Player ownership comes from PlayerProfileUpdate.

import type { PowerId } from "shared/dontSpillIt/powers";

export type UiScreenId = "LobbyHud" | "GameplayHud" | "WinnersPodium";

export type UiModalId = "None" | "MainMenu" | "Shop" | "Inventory" | "Fusion" | "Settings" | "Quests";

export type Rarity = "Common" | "Rare" | "Epic" | "Legendary";

export type InventoryCategory = "Skills" | "Cosmetics" | "Powers";

export type CosmeticEquipCategory = "Bowl" | "Soup" | "Trail" | "Emote";

export type ShopCategory = "Chests" | "Powers" | "Cosmetics" | "Gamepasses";

export type ToastKind = "Success" | "Info" | "Warning";

export type GraphicsQuality = "Low" | "Medium" | "High";

export type ButtonVariant = "PrimaryYellow" | "SecondaryPurple" | "SuccessGreen" | "DangerRed";

export type { ShopCatalogItem as ShopItem } from "shared/shopCatalog";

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
	readonly cosmeticCategory?: CosmeticEquipCategory;
	readonly kindBadge?: string;
}

export type { UIProfileData as PlayerProfileSnapshot } from "client/dontSpillIt/uiController";

export interface LeaderboardRowEntry {
	readonly userId: number;
	readonly name: string;
	readonly soup: number;
	readonly qualified: boolean;
	readonly eliminated: boolean;
}

export interface WinnerEntry {
	readonly place: number;
	readonly userId?: number;
	readonly displayName: string;
	readonly rewardText?: string;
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
