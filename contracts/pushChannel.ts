// Capability is stored with the token so an APK downgrade/re-registration
// automatically replaces it, without a production schema migration.
export const ANDROID_ALERT_CHANNEL = "rapidy_alerts_v2";
export const ANDROID_ALERT_SOUND = "rapidy_alert";
const PREFIX = "rapidy-android-v2|";

export function storePushToken(token: string, alertChannelV2: boolean) {
  return alertChannelV2 ? PREFIX + token : token;
}

export function resolvePushToken(stored: string) {
  return stored.startsWith(PREFIX)
    ? { token: stored.slice(PREFIX.length), channelId: ANDROID_ALERT_CHANNEL, sound: ANDROID_ALERT_SOUND }
    : { token: stored, channelId: "default_channel", sound: "default" };
}
