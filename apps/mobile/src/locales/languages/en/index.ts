import InitialScreen from './static/initialScreen.json';
import Permission from './static/permission.json';
import WelcomeScreen from './static/welcomeScreen.json';
import DownloadMap from './user/downloadMap.json';
import EditUserProfile from './user/editUserProfilelabels.json';
import InventoryOverview from './user/inventoryOverview.json';
import LocateTree from './user/locateTree.json';
import Logs from './user/logs.json';
import ManageUser from './user/manageUser.json';
import RegisterTree from './user/registerTreeslabels.json';
import SavedAreas from './user/savedAreas.json';
import SelectSpecies from './user/selectSpecies.json';
import MapMarking from './user/mapMarking.json';
import TreeInventory from './user/treeInventory.json';
import Review from './user/treeReview.json';
import SampleTrees from './user/sampleTrees.json';
import SpeciesSyncError from './user/speciesSyncError.json';
import AdditionalData from './user/additionalData.json';
import Projects from './user/projects.json';
import Intervention from './user/intervention.json'
import CommonStrings from './user/commonData.json'
import Plots from './monitoringPlots/plots.json'
import Other from './user/other.json'
import Tour from './user/tour.json'
import Analytics from './user/analytics.json'
import SimpleMode from './user/simpleMode.json'
import Patrol from './user/patrol.json'
import SiteGrid from './user/siteGrid.json'
import Notifications from './user/notifications.json'
import Remeasurement from './user/remeasurement.json'
import OfflineSites from './user/offlineSites.json'
import OfflineMaps from './user/offlineMaps.json'
export default {
  ...WelcomeScreen,
  ...RegisterTree,
  ...LocateTree,
  ...TreeInventory,
  ...EditUserProfile,
  ...InventoryOverview,
  ...DownloadMap,
  ...ManageUser,
  ...SavedAreas,
  ...Permission,
  ...Review,
  ...SelectSpecies,
  ...InitialScreen,
  ...Logs,
  ...SampleTrees,
  ...MapMarking,
  ...SpeciesSyncError,
  ...AdditionalData,
  ...Projects,
  ...Intervention,
  ...CommonStrings,
  ...Plots,
  ...Other,
  ...Tour,
  ...Analytics,
  ...SimpleMode,
  ...Patrol,
  ...SiteGrid,
  ...Notifications,
  ...Remeasurement,
  ...OfflineSites,
  ...OfflineMaps,
};
