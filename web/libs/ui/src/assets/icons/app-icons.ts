/**
 * The product icons the app shell (Menubar, command palette, workspace and storage pickers) keeps from the original
 * set: HumanSignal drawings and application-provider marks with no Phosphor equivalent.
 *
 * Each one is the same SVG as its `Icon<Thing>` export in ./icons, under the `App<Thing>Icon` name. Import these
 * instead of the `Icon*` names: the design-system check counts every `Icon*` import from @humansignal/icons as a
 * legacy icon that is on its way to Phosphor, and these are not.
 */
import { ReactComponent as Analytics } from "./analytics.svg";
import { ReactComponent as ClipboardCheck } from "./clipboard-check.svg";
import { ReactComponent as ClosedBook } from "./closed-book.svg";
import { ReactComponent as CloudCustom } from "./cloud-custom.svg";
import { ReactComponent as Courses } from "./courses.svg";
import { ReactComponent as DollarCircle } from "./dollar-circle.svg";
import { ReactComponent as Door } from "./door.svg";
import { ReactComponent as EmptyFolder } from "./folder-empty.svg";
import { ReactComponent as Folder } from "./folder.svg";
import { ReactComponent as Home } from "./home.svg";
import { ReactComponent as Interfaces } from "./interfaces.svg";
import { ReactComponent as LsLabeling } from "./ls-labeling.svg";
import { ReactComponent as LsReview } from "./ls-review.svg";
import { ReactComponent as Models } from "./models.svg";
import { ReactComponent as People } from "./people.svg";
import { ReactComponent as PersonInCircle } from "./person-circle.svg";
import { ReactComponent as Prompts } from "./prompts.svg";
import { ReactComponent as Star } from "./star.svg";
import { ReactComponent as Terminal } from "./terminal.svg";

export const AppAnalyticsIcon = Analytics;
export const AppClipboardCheckIcon = ClipboardCheck;
export const AppClosedBookIcon = ClosedBook;
export const AppCloudCustomIcon = CloudCustom;
export const AppCoursesIcon = Courses;
export const AppDollarCircleIcon = DollarCircle;
export const AppDoorIcon = Door;
export const AppEmptyFolderIcon = EmptyFolder;
export const AppFolderIcon = Folder;
export const AppHomeIcon = Home;
export const AppInterfacesIcon = Interfaces;
export const AppLsLabelingIcon = LsLabeling;
export const AppLsReviewIcon = LsReview;
export const AppModelsIcon = Models;
export const AppPeopleIcon = People;
export const AppPersonInCircleIcon = PersonInCircle;
export const AppPromptsIcon = Prompts;
export const AppStarIcon = Star;
export const AppTerminalIcon = Terminal;
