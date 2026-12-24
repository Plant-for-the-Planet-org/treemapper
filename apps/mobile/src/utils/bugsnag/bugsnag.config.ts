import { Config } from "@bugsnag/expo";
import * as Application from 'expo-application'

// Your own debug build and the staging app report nothing.
const isReleased = !__DEV__ && process.env.EXPO_PUBLIC_APP_ENV !== 'staging'

const BugSnagConfig: Config = {
    apiKey: process.env.EXPO_PUBLIC_BUGSNAG_API,
    appVersion: Application.nativeApplicationVersion,
    releaseStage: isReleased ? 'production' : 'development',
    enabledReleaseStages: ['production'],
    // The steps before a crash. 'log' and 'request' stay out: console lines hold
    // field data and request URLs hold record ids and signed upload links.
    enabledBreadcrumbTypes: ['error', 'manual', 'navigation', 'process', 'state', 'user'],
    onError: (event) => {
        // Left empty, Bugsnag fills in the IP address the report came from.
        event.request.clientIp = '[NOT COLLECTED]'
    },
}

export default BugSnagConfig
