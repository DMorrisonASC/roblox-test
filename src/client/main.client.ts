import { startAdminPanel } from "client/adminPanel";
import { startShopUi } from "client/shop/controller";
import { logInfo } from "shared/logger";

logInfo("client up");
startAdminPanel();
startShopUi();
