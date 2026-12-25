import { startAdminPanel } from "client/adminPanel";
import { startDontSpillItClient } from "client/dontSpillIt/clientController";
import { logInfo } from "shared/logger";

// The gameplay composition root mounts Fusion once and supplies the same
// actions used by the place's InputContext. The separate admin drawer keeps
// its existing access gate. Starting the old shop or locker here would stack
// two sets of controls and leave competing modal backdrops in PlayerGui.
logInfo("client up");
startDontSpillItClient();
startAdminPanel();
