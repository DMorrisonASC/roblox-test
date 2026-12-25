import Fusion from "@rbxts/fusion-3.0";
import { ModalShell } from "client/ui/components/ModalShell";
import { SliderControl, StepperControl, ToggleSwitch } from "client/ui/components/SettingsControls";
import { COLORS, FONT_FACE, RADIUS, STROKE, TYPE } from "client/ui/theme";
import type { GraphicsQuality } from "client/ui/types";
import type { UiStore } from "client/ui/uiStore";
import { UI_ASSETS } from "shared/uiAssets";

const GRAPHICS_OPTIONS: ReadonlyArray<GraphicsQuality> = ["Low", "Medium", "High"];

function createSettingRow(
	scope: Fusion.Scope<typeof Fusion>,
	name: string,
	label: string,
	layoutOrder: number,
	controlChildren: Array<Fusion.Child>,
): Frame {
	return Fusion.New(scope, "Frame")({
		Name: name,
		LayoutOrder: layoutOrder,
		Size: new UDim2(1, 0, 0, 48),
		BackgroundTransparency: 1,
		[Fusion.Children]: [
			Fusion.New(scope, "UIListLayout")({
				FillDirection: Enum.FillDirection.Horizontal,
				HorizontalFlex: Enum.UIFlexAlignment.SpaceBetween,
				VerticalAlignment: Enum.VerticalAlignment.Center,
				SortOrder: Enum.SortOrder.LayoutOrder,
			}),
			Fusion.New(scope, "TextLabel")({
				Name: "RowLabel",
				LayoutOrder: 1,
				Size: UDim2.fromScale(0, 1),
				AutomaticSize: Enum.AutomaticSize.X,
				BackgroundTransparency: 1,
				FontFace: FONT_FACE,
				Text: label,
				TextColor3: COLORS.textPrimary,
				TextSize: TYPE.headingCard,
				TextXAlignment: Enum.TextXAlignment.Left,
			}),
			Fusion.New(scope, "Frame")({
				Name: "ControlGroup",
				LayoutOrder: 2,
				Size: UDim2.fromScale(0, 1),
				AutomaticSize: Enum.AutomaticSize.X,
				BackgroundTransparency: 1,
				[Fusion.Children]: [
					Fusion.New(scope, "UIListLayout")({
						FillDirection: Enum.FillDirection.Horizontal,
						VerticalAlignment: Enum.VerticalAlignment.Center,
						SortOrder: Enum.SortOrder.LayoutOrder,
						Padding: new UDim(0, 14),
					}),
					...controlChildren,
				],
			}),
		],
	});
}

// Screen 08 — Settings Modal (Figma 8:528).
// Every control is bound to SettingsController and updates live game audio
// volumes, client camera-shake/UI-animation flags, and Lighting quality.
export function SettingsModal(scope: Fusion.Scope<typeof Fusion>, store: UiStore): Frame {
	const visible = Fusion.Computed(scope, (use) => use(store.activeModal) === "Settings");
	const settings = store.settings;

	return ModalShell(scope, {
		name: "SettingsModal",
		title: "Settings",
		iconKey: "settings",
		designWidth: 720,
		paddingHorizontal: 26,
		paddingBottom: 26,
		visible,
		uiAnimations: settings.uiAnimations,
		onClose: () => store.closeModal(),
		children: [
			Fusion.New(scope, "Frame")({
				Name: "SettingsRowsContainer",
				LayoutOrder: 2,
				Size: new UDim2(1, 0, 0, 0),
				AutomaticSize: Enum.AutomaticSize.Y,
				BackgroundColor3: COLORS.slotSurface,
				BorderSizePixel: 0,
				[Fusion.Children]: [
					Fusion.New(scope, "UICorner")({
						CornerRadius: new UDim(0, RADIUS.tile),
					}),
					Fusion.New(scope, "UIStroke")({
						ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
						Color: COLORS.outlineHeavy,
						Thickness: STROKE.standard,
					}),
					Fusion.New(scope, "UIPadding")({
						PaddingTop: new UDim(0, 18),
						PaddingBottom: new UDim(0, 18),
						PaddingLeft: new UDim(0, 24),
						PaddingRight: new UDim(0, 24),
					}),
					Fusion.New(scope, "UIListLayout")({
						FillDirection: Enum.FillDirection.Vertical,
						SortOrder: Enum.SortOrder.LayoutOrder,
						Padding: new UDim(0, 12),
					}),
					createSettingRow(scope, "RowMusic", "Music", 1, [
						Fusion.New(scope, "ImageLabel")({
							LayoutOrder: 1,
							Size: UDim2.fromOffset(26, 26),
							BackgroundTransparency: 1,
							Image: UI_ASSETS.speaker,
							ScaleType: Enum.ScaleType.Fit,
						}),
						SliderControl(scope, {
							value: settings.musicVolume,
							layoutOrder: 2,
							onChanged: (v) => settings.setMusicVolume(v),
						}),
					]),
					createSettingRow(scope, "RowSfx", "SFX", 2, [
						Fusion.New(scope, "ImageLabel")({
							LayoutOrder: 1,
							Size: UDim2.fromOffset(26, 26),
							BackgroundTransparency: 1,
							Image: UI_ASSETS.speaker,
							ScaleType: Enum.ScaleType.Fit,
						}),
						SliderControl(scope, {
							value: settings.sfxVolume,
							layoutOrder: 2,
							onChanged: (v) => settings.setSfxVolume(v),
						}),
					]),
					createSettingRow(scope, "RowCameraShake", "Camera Shake", 3, [
						ToggleSwitch(scope, {
							value: settings.cameraShake,
							uiAnimations: settings.uiAnimations,
							onChanged: (enabled) => {
								settings.setCameraShake(enabled);
								settings.playUiClick();
							},
						}),
					]),
					createSettingRow(scope, "RowUiAnimations", "UI Animations", 4, [
						ToggleSwitch(scope, {
							value: settings.uiAnimations,
							uiAnimations: settings.uiAnimations,
							onChanged: (enabled) => {
								settings.setUiAnimations(enabled);
								settings.playUiClick();
							},
						}),
					]),
					createSettingRow(scope, "RowGraphics", "Graphics", 5, [
						StepperControl(scope, {
							options: GRAPHICS_OPTIONS,
							value: settings.graphicsQuality,
							onChanged: (quality) => {
								settings.setGraphicsQuality(quality);
								settings.playUiClick();
								store.pushToast("Info", "Graphics Updated", `Quality set to ${quality}.`);
							},
						}),
					]),
				],
			}),
		],
	});
}
