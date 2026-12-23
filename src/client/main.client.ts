import { startAdminPanel } from "client/adminPanel";
import { startDontSpillItClient } from "client/dontSpillIt/clientController";
import { startShopUi } from "client/shop/controller";
import { logInfo } from "shared/logger";

// The ported ClientController is the gameplay client composition root. It
// builds the DontSpillIt HUD before LockerUI (see its own startup order) and
// binds the existing place remotes/InputContext. The admin panel and the
// visual-only shop shell remain independent overlays; deciding which shop UI
// owns the player-facing store is deliberately left as a separate product
// decision rather than merging two UI stacks here.
logInfo("client up");
startDontSpillItClient();
startAdminPanel();
startShopUi();
