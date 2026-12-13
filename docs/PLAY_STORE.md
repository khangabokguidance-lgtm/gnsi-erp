# Publishing the GNSI Portal app on Google Play

## One-time setup

1. **Play Console account** — https://play.google.com/console, one-time fee of US$25. Create the app
   with package name `in.guidancekhangabok.portal` (it must match exactly and can never change).
2. **Upload key** — on any computer with Java installed, run:

   ```
   keytool -genkeypair -v -keystore upload.keystore -alias upload -keyalg RSA -keysize 2048 -validity 10000
   ```

   Keep `upload.keystore` and its passwords somewhere safe and **never commit them**. If you lose the upload
   key, Google can reset it, but it takes days. Enrol in Play App Signing when Play offers it (the default).
3. **GitHub secrets** (repo → Settings → Secrets and variables → Actions):

   | Secret | Value |
   | --- | --- |
   | `ANDROID_KEYSTORE_BASE64` | output of `base64 -w0 upload.keystore` (on Mac: `base64 -i upload.keystore`) |
   | `ANDROID_KEYSTORE_PASSWORD` | the store password you chose |
   | `ANDROID_KEY_ALIAS` | `upload` |
   | `ANDROID_KEY_PASSWORD` | the key password you chose |
   | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_ADMIN_USERNAME`, `VITE_VAPID_PUBLIC_KEY` | same values as the website |

   Variable `VITE_API_BASE`: the live site address, e.g. `https://yourdomain.in`.

## Every release

1. Actions → **Android Play Store release** → Run workflow → enter the version (e.g. `1.0.1`).
2. Download `gnsi-portal-release-aab` from the finished run and unzip it.
3. Play Console → Testing → Internal testing (or Production) → Create release → upload the `.aab`.

The version code is the workflow run number, so it always rises, which Play requires.

## Play Console forms you must complete
App content: privacy policy URL (the site has one), Data safety form, content rating, target audience (this app
is for staff and parents, not children), and store listing text, icon, screenshots and feature graphic.
New personal developer accounts must run a closed test with 12+ testers for 14 days before production.
