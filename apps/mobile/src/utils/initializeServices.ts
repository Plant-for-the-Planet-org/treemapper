import Bugsnag from '@bugsnag/expo'
import BugSnagConfig from 'src/utils/bugsnag/bugsnag.config'

// Imported first in App.tsx, so a fault while the database opens is reported too.
//
// Push (Firebase) needs no init call here: @react-native-firebase/app configures
// itself natively from google-services.json / GoogleService-Info.plist, and the
// permission prompt and listeners run as a startup task (useAppStartup).
try {
  Bugsnag.start(BugSnagConfig)
} catch (error) {
  console.error('Error initializing app services:', error)
}
