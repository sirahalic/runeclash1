# RuneClash Android test APK

## Build
The GitHub Actions workflow `.github/workflows/android-apk.yml` builds a debug APK from the current branch and uploads the artifact `runeclash-debug-apk`.

1. Open the repository on GitHub.
2. Select **Actions**.
3. Open the latest successful **Android APK** run for `security/phase-1-lockdown`.
4. Under **Artifacts**, download `runeclash-debug-apk`.
5. Unzip it and locate `app-debug.apk`.

The APK is a debug build, not a Play Store release. APK files install only on Android; they cannot be installed on an iPhone. iPhone testing requires a separate iOS build and TestFlight/App Store signing.

## Configure online services before a real two-phone match

In GitHub repository **Settings → Secrets and variables → Actions → Variables**, add:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

These are the public client settings. Never put the Supabase service-role key in Vite variables or inside the APK.

The Supabase project must have all migrations applied and the Edge Functions in `supabase/config.toml` deployed. Enable Anonymous Sign-Ins in Supabase Auth. Keep `SUPABASE_SERVICE_ROLE_KEY` only as a server-side Supabase Edge Function secret.

The current repository has not been deployed to a live Supabase project. Also, Spojnice and Asocijacije remain blocked by their 500-task content readiness gates; the existing seed pools are not yet sufficient and active. Therefore a successful APK build alone does not mean a full online match is ready.

## Install on two Android phones

1. Download the same APK artifact on both phones.
2. Open the APK on each phone.
3. If Android asks, allow installation from the browser or file manager used to open it.
4. Install RuneClash on both phones.
5. Open the app on both devices and check that the lobby loads.

## Test a friend invitation once the backend and content gates are ready

1. On phone A, tap **Igraj sa prijateljem**.
2. Tap **Napravi kod za prijatelja**.
3. Copy the 10-character code and send it to the friend.
4. On phone B, open **Igraj sa prijateljem**, enter the code and tap **Prihvati pozivnicu**.
5. Both phones should enter the same server-created match.
6. Play all six disciplines and verify that the server-confirmed score is the same on both devices.

If the app reports missing Supabase configuration or says a discipline is not ready, do not treat that as a successful multiplayer test. It means the backend configuration or approved content pool still needs to be completed.
