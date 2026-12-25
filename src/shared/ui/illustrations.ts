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
		// The planet occludes the far arc. Three highlights on the near
		// arc give the tilted orbit a curve even at small thumbnail sizes.
		piece(50, 49, 96, 27, honey, -22, 1);
		piece(50, 49, 87, 19, ink, -22, 1);
		piece(50, 50, 67, 67, ink, 0, 1);
		piece(50, 49, 62, 62, palette.blue, 0, 1);
		piece(47, 44, 55, 51, palette.cyan, 0, 1);
		piece(50, 60, 63, 8, honey, -22, 1);
		piece(20, 70, 22, 7, honey, -8, 1);
		piece(82, 45, 20, 7, honey, -34, 1);
		piece(44, 60, 36, 3, cream, -22, 1);
		piece(38, 30, 17, 6, cream, -28, 1);
		for (const x of [13, 85]) {
			piece(x, x === 13 ? 25 : 78, 5, 15, cream);
			piece(x, x === 13 ? 25 : 78, 14, 5, cream);
		}
	} else if (subject === "GiantKitchen") {
		for (const x of [34, 49, 64]) piece(x, x === 49 ? 14 : 21, 5, 15, cream, 17, 1);
		piece(50, 85, 71, 11, ink, 0, 1);
		piece(50, 56, 98, 14, ink);
		piece(50, 55, 94, 8, honey);
		piece(50, 63, 76, 49, ink);
		piece(50, 62, 71, 44, palette.red);
		piece(50, 76, 65, 9, palette.orange, 0, 1);
		piece(50, 43, 80, 19, cream, 0, 1);
		piece(50, 43, 68, 11, honey, 0, 1);
		piece(40, 41, 12, 5, leaf, 12);
		piece(58, 45, 9, 4, palette.red);
		piece(25, 64, 6, 16, cream);
	} else if (subject === "Supermarket" || subject === "STORE") {
		piece(50, 85, 72, 10, ink, 0, 1);
		piece(33, 37, 20, 56, ink, -24, 1);
		piece(33, 37, 16, 52, honey, -24, 1);
		for (const y of [23, 33]) piece(y === 23 ? 27 : 32, y, 9, 4, cream, -38, 1);
		piece(62, 34, 16, 46, leaf, 35, 1);
		piece(54, 31, 15, 40, leaf, -18, 1);
		piece(73, 43, 26, 26, palette.red, 0, 1);
		piece(50, 65, 79, 47, ink);
		piece(50, 65, 73, 41, cream);
		piece(50, 48, 86, 11, honey);
		for (const x of [32, 50, 68]) piece(x, 69, 8, 19, palette.orange);
	} else if (subject === "INVENTORY") {
		piece(50, 18, 40, 26, ink);
		piece(50, 18, 30, 16, honey);
		piece(50, 55, 81, 83, ink, 0, 0.38);
		piece(50, 53, 71, 74, cream, 0, 0.36);
		piece(50, 71, 58, 36, ink);
		piece(50, 71, 50, 28, honey);
		piece(50, 65, 45, 5, palette.orange);
		piece(64, 70, 6, 12, ink);
		piece(50, 35, 20, 20, palette.orange, 45);
		piece(50, 35, 10, 10, honey, 45);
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

// Layer a small, static scene behind the hero illustration. Positions are
// fractions of the poster so the silhouettes survive the narrower list view.
// Placeholder. These illustrated backgrounds use only local shape primitives.
export function illustrateCourse(parent: Frame, subject: string): void {
	const z = parent.ZIndex + 1;
	const shape = (x: number, y: number, w: number, h: number, color: Color3, radius = 2, turn = 0) => {
		const frame = new Instance("Frame");
		frame.AnchorPoint = new Vector2(0.5, 0.5);
		frame.Position = UDim2.fromScale(x / 100, y / 100);
		frame.Size = UDim2.fromScale(w / 100, h / 100);
		frame.BackgroundColor3 = color;
		frame.BorderSizePixel = 0;
		frame.Rotation = turn;
		frame.ZIndex = z;
		frame.Parent = parent;
		if (radius > 0) {
			const corner = new Instance("UICorner");
			corner.CornerRadius = new UDim(0, radius);
			corner.Parent = frame;
		}
	};
	const tint = subject === "GiantKitchen" ? palette.orange : subject === "SpaceStation" ? palette.blue : leaf;
	const light = tint.Lerp(cream, 0.47);
	const dark = tint.Lerp(ink, 0.68);
	if (subject === "SpaceStation") {
		for (const [x, y] of [
			[9, 37],
			[24, 23],
			[66, 11],
			[77, 37],
			[90, 18],
			[33, 84],
			[82, 82],
		]) {
			shape(x, y, 2, 3, cream, 0, 45);
		}
		for (const side of [1, -1]) {
			const x = 50 + side * 37;
			shape(x, 70, 10, 43, dark);
			shape(x, 50, 14, 8, light);
			shape(x, 59, 8, 4, palette.cyan);
			shape(x, 40, 2, 13, honey);
			shape(x, 84, 22, 6, palette.violet, 3, side * 12);
		}
	} else if (subject === "Supermarket") {
		for (let i = 0; i < 9; i++) {
			shape(10 + i * 10, 13, 10, 19, i % 2 === 0 ? palette.red : cream, 6);
		}
		for (const x of [14, 86]) {
			for (const y of [51, 78]) {
				shape(x, y + 5, 21, 6, dark);
				shape(x - 5, y - 6, 6, 16, light);
				shape(x + 4, y - 4, 7, 12, honey);
			}
		}
	} else {
		for (const x of [12, 29, 71, 88]) shape(x, 40, 1, 72, dark, 0);
		for (const y of [25, 48, 71]) shape(50, y, 96, 1.5, dark, 0);
		shape(50, 78, 94, 9, light);
		for (const x of [13, 86]) {
			shape(x, 64, 11, 19, x === 13 ? palette.red : leaf);
			shape(x, 52, 8, 6, cream);
			shape(x, 64, 8, 6, honey);
		}
	}
	illustrate(parent, subject, 91, z + 1);
}
