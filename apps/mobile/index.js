import { registerRootComponent } from 'expo';

import App from './App';
import { registerBackgroundPushHandler } from './src/utils/pushNotifications';

// Has to run before the app registers: Android can start this JS bundle
// headless just to deliver a push, with no component ever mounted.
registerBackgroundPushHandler();

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
