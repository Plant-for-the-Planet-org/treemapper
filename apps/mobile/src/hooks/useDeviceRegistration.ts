import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useSelector } from 'react-redux';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { v4 as uuid } from 'uuid';
import * as Device from 'expo-device';
import * as Application from 'expo-application';
import * as Localization from 'expo-localization';
import NetInfo from '@react-native-community/netinfo';
import Bugsnag from '@bugsnag/expo';
import { registerUserDevice } from '../api/api.fetch';
import { DeviceRegistrationParams } from '../types/type/device.type';
import { collectDeviceTelemetry } from '../utils/helpers/deviceTelemetry';
import store, { RootState } from 'src/store';
import {
  getPushToken,
  hasPushPermission,
  subscribeToPushTokenRefresh,
} from '../utils/pushNotifications';

const DEVICE_ID_KEY = 'device-id';

const getOrCreateDeviceId = async (): Promise<string> => {
  let deviceId = await AsyncStorage.getItem(DEVICE_ID_KEY);
  if (!deviceId) {
    deviceId = uuid();
    await AsyncStorage.setItem(DEVICE_ID_KEY, deviceId);
  }
  return deviceId;
};

const getPushData = async (): Promise<{ fcmToken: string | null; hasPermission: boolean }> => {
  const [fcmToken, hasPermission] = await Promise.all([getPushToken(), hasPushPermission()]);
  return { fcmToken, hasPermission };
};

// True while a logout runs. The logout opens a browser, and coming back from it
// counts as opening the app, which used to register the phone as active again
// for the person who was just leaving.
let signingOut = false;
let registering: Promise<boolean> | null = null;

const settled = (work: Promise<unknown>, ms: number) =>
  Promise.race([work.catch(() => undefined), new Promise(resolve => setTimeout(resolve, ms))]);

export const beginSignOut = async (): Promise<void> => {
  signingOut = true;
  // One already on its way must not arrive after the device was signed out.
  if (registering) await settled(registering, 5000);
};

// Call when the logout is over, however it ended.
export const endSignOut = (): void => {
  signingOut = false;
};

// Marks this device inactive so the dashboard stops treating a signed-out
// phone as a live push target. Must run while the access token is still in the
// store, so call it before clearing the session.
//
// Best-effort by design: a device that logs out with no connection stays marked
// active until someone signs in on it again. Failing the logout over this would
// be worse than a stale flag.
export const deactivateCurrentDevice = async (): Promise<boolean> => {
  try {
    const net = await NetInfo.fetch();
    if (!net.isConnected) {
      return false;
    }

    const deviceId = await AsyncStorage.getItem(DEVICE_ID_KEY);
    // Never registered on this install, so there is nothing to deactivate.
    if (!deviceId) {
      return false;
    }

    // Only isActive is sent. The OS notification permission has not changed
    // just because the user signed out, and an inactive device is already
    // excluded from every send.
    const { success } = await registerUserDevice({ deviceId, isActive: false });
    return success;
  } catch (error) {
    Bugsnag.notify(error as Error);
    return false;
  }
};

// nativeBuildVersion is a string on both platforms ("421", "1.2.3" on some
// Android setups). Only a clean integer is sent; the dashboard needs it to be
// comparable.
const getAppBuild = (): number | undefined => {
  const raw = Application.nativeBuildVersion;
  if (!raw) return undefined;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const mayRegister = () => !signingOut && store.getState().appState.isLoggedIn;

const sendRegistration = async (): Promise<boolean> => {
  try {
    // No internet: skip silently. The next app-open will retry.
    const net = await NetInfo.fetch();
    if (!net.isConnected) {
      return false;
    }

    const deviceId = await getOrCreateDeviceId();
    const { fcmToken, hasPermission } = await getPushData();

    const params: DeviceRegistrationParams = {
      deviceId,
      fcmToken: fcmToken || undefined,
      deviceOs: Device.osName || undefined,
      deviceName: Device.deviceName || undefined,
      deviceModel: Device.modelName || undefined,
      osVersion: Device.osVersion || undefined,
      appVersion: Application.nativeApplicationVersion || undefined,
      appBuild: getAppBuild(),
      locale: Localization.getLocales()[0]?.languageTag || undefined,
      timezone: Localization.getCalendars()[0]?.timeZone || undefined,
      notificationPermission: hasPermission,
      isActive: true,
      ...collectDeviceTelemetry(net, store.getState().appState.lastSyncDate),
    };

    // Asked again, because all of the above takes a moment.
    if (!mayRegister()) {
      return false;
    }
    const { success } = await registerUserDevice(params);
    return success;
  } catch (error) {
    // Silent for the user; reported for us.
    Bugsnag.notify(error as Error);
    return false;
  }
};

// Calls that come close together (login and foreground) share one request. Also
// used after a logout that did not go through.
export const registerDevice = (): Promise<boolean> => {
  if (!mayRegister()) return Promise.resolve(false);
  registering ??= sendRegistration().finally(() => {
    registering = null;
  });
  return registering;
};

const useDeviceRegistration = () => {
  const isLoggedIn = useSelector((state: RootState) => state.appState.isLoggedIn);

  // Run once after login (and on a cold start while already logged in), then
  // again every time the app returns to the foreground. The internet check
  // lives inside registerDevice, so offline opens are skipped quietly.
  useEffect(() => {
    if (!isLoggedIn) {
      return;
    }

    registerDevice();

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        registerDevice();
      }
    });

    // FCM can rotate the token while the app is open. Without this the server
    // would keep sending to the old one until the next foreground.
    // After a request already on its way, which may carry the old token.
    const unsubscribeTokenRefresh = subscribeToPushTokenRefresh(async () => {
      await registering;
      registerDevice();
    });

    return () => {
      subscription.remove();
      unsubscribeTokenRefresh();
    };
  }, [isLoggedIn]);
};

export default useDeviceRegistration;
