// Small, self-contained illustrations in a square design space. Each drawing
// scales with its own host, so the prize header and the large chest preview use
// identical artwork without uploading image assets or stretching a screenshot.
import { chunkyDarkTheme } from "shared/ui/theme";

const palette = chunkyDarkTheme().colors;
const cream = palette.textPrimary;
const ink = palette.outline;
const honey = palette.gold;
const leaf = palette.green;

export function illustrate(parent: GuiObject, subject: string, size: number, z: number, token?: Color3): void {
	const canvas = new Instance("Frame");
	canvas.Name = "Illustration";
	canvas.Size = UDim2.fromOffset(size, size);
	canvas.AnchorPoint = new Vector2(0.5, 0.5);
	canvas.Position = UDim2.fromScale(0.5, 0.5);
	canvas.BackgroundTransparency = 1;
	canvas.ZIndex = z;
	canvas.Parent = parent;

	// Each piece is centred on its local coordinates. Rotation about that
	// centre keeps the planet ring aligned and the pot handles symmetrical.
	const piece = (x: number, y: number, w: number, h: number, color: Color3, angle = 0, radius = 0.25) => {
		const shape = new Instance("Frame");
		shape.AnchorPoint = new Vector2(0.5, 0.5);
		shape.Position = UDim2.fromScale(x / 100, y / 100);
		shape.Size = UDim2.fromScale(w / 100, h / 100);
		shape.BackgroundColor3 = color;
		shape.BorderSizePixel = 0;
		shape.Rotation = angle;
		shape.ZIndex = z;
		shape.Parent = canvas;
		const corner = new Instance("UICorner");
		corner.CornerRadius = new UDim(radius, 0);
		corner.Parent = shape;
	};
	if (token !== undefined) {
		// A dark mark on the pale catalogue colours keeps the silhouette
		// readable without a second outline around every tiny shape.
		const paint = token.G > 0.62 ? ink : cream;
		switch (subject) {
			case "speed_boost":
			case "quick_dash":
				for (const x of subject === "speed_boost" ? [31, 62] : [58]) {
					piece(x, 36, 50, 16, paint, 45);
					piece(x, 64, 50, 16, paint, -45);
				}
				if (subject === "quick_dash") piece(38, 50, 58, 14, paint);
				break;
			case "shield":
				piece(50, 41, 65, 51, paint);
				piece(50, 59, 48, 48, paint, 45);
				piece(50, 43, 14, 40, token);
				break;
			case "lucky_charm":
				for (const x of [33, 67]) for (const y of [33, 67]) piece(x, y, 39, 39, paint, 0, 1);
				piece(50, 50, 14, 14, token, 45);
				break;
			case "steady_feet":
				for (const x of [30, 70]) {
					piece(x, 40, 24, 46, paint, x === 30 ? -12 : 12, 1);
					piece(x, 76, 20, 16, paint, 0, 1);
				}
				break;
			case "slow_field":
				for (const x of [34, 66]) piece(x, 50, 19, 66, paint);
				break;
			case "blink":
				piece(50, 50, 86, 52, paint, 0, 1);
				piece(50, 50, 34, 34, token, 0, 1);
				break;
			case "second_wind":
				piece(50, 50, 72, 23, paint);
				piece(50, 50, 23, 72, paint);
				break;
			case "time_freeze":
				piece(50, 50, 77, 77, paint, 0, 1);
				piece(50, 38, 10, 32, token);
				piece(60, 54, 30, 10, token, 30);
				break;
			case "golden_glow":
				for (const angle of [0, 45, 90, 135]) piece(50, 50, 84, 14, paint, angle);
				piece(50, 50, 50, 50, paint, 0, 1);
				break;
		}
	} else if (subject === "SpaceStation") {
		piece(50, 50, 61, 61, palette.violet, 0, 1);
		piece(49, 45, 55, 50, Color3.fromRGB(208, 161, 255), 0, 1);
		piece(50, 54, 100, 10, honey, -22, 1);
		piece(40, 34, 20, 7, cream, -22, 1);
		for (const x of [13, 85]) {
			piece(x, x === 13 ? 25 : 78, 5, 15, cream);
			piece(x, x === 13 ? 25 : 78, 14, 5, cream);
		}
	} else if (subject === "GiantKitchen") {
		for (const x of [34, 49, 64]) piece(x, x === 49 ? 14 : 21, 5, 15, cream, 17, 1);
		piece(50, 56, 96, 10, honey);
		piece(50, 63, 72, 45, palette.red);
		piece(50, 43, 80, 19, cream, 0, 1);
		piece(50, 43, 68, 11, honey, 0, 1);
		piece(40, 41, 12, 5, leaf, 12);
		piece(58, 45, 9, 4, palette.red);
		piece(25, 64, 6, 16, cream);
	} else if (subject === "Supermarket" || subject === "STORE") {
		piece(33, 37, 17, 54, honey, -24, 1);
		piece(62, 34, 16, 46, leaf, 35, 1);
		piece(54, 31, 15, 40, leaf, -18, 1);
		piece(73, 43, 26, 26, palette.red, 0, 1);
		piece(50, 65, 74, 43, cream);
		piece(50, 48, 86, 11, honey);
		for (const x of [32, 50, 68]) piece(x, 69, 8, 19, palette.orange);
	} else if (subject === "INVENTORY") {
		piece(50, 20, 36, 21, honey);
		piece(50, 54, 72, 77, cream, 0, 0.38);
		piece(50, 69, 56, 32, honey);
		piece(50, 36, 18, 18, palette.orange, 45);
	} else {
		const paint = subject === "premium" ? palette.violet : palette.orange;
		piece(50, 83, 89, 9, ink, 0, 1);
		piece(50, 55, 82, 60, paint);
		piece(50, 38, 88, 30, paint.Lerp(cream, 0.22));
		for (const x of [22, 78]) piece(x, 54, 9, 61, honey);
		piece(50, 51, 90, 10, ink);
		piece(50, 48, 90, 6, honey);
		piece(50, 53, 24, 24, cream, 45);
		piece(50, 53, 14, 14, subject === "premium" ? palette.cyan : honey, 45);
		piece(80, 18, 4, 18, cream);
		piece(80, 18, 17, 4, cream);
	}
}
