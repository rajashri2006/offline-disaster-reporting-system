# Offline Disaster Reporting and Emergency Communication System

**Live app:** https://mini-project-5d70a.web.app
**Rescue dashboard:** https://mini-project-5d70a.web.app/dashboard.html (login required, accounts are created by the project owner)

An offline-first Progressive Web App that lets victims report emergencies without internet and syncs to Firebase when connectivity returns.

Offline-first PWA. Victims report with no internet; reports are saved in IndexedDB and uploaded to Firebase Firestore when connectivity returns. Rescue teams see everything live.


## Pages
| Page | Who | What |
|---|---|---|
| `/` | Victims (no login) | Report form, live GPS sharing, status of own reports |
| `/dashboard.html` | Rescue team (login) | Live report list, victim GPS + rescue team GPS on one map, assign / mark rescued |
| `/unrescued.html` | Rescue team (login) | Map of only unrescued victims; a marker disappears when marked rescued |
| `/stats.html` | Rescue team (login) | Rescued vs unrescued rate, priority and disaster-type charts, average rescue time |

## Setup (about 20 minutes, all free - Spark plan, no card needed)

### 1. Create the Firebase project
1. Go to https://console.firebase.google.com and click **Create a project** (disable Google Analytics).
2. **Build > Authentication > Get started > Sign-in method**: enable **Email/Password** and **Anonymous**.
3. **Build > Firestore Database > Create database**: choose a region near you (e.g. `asia-south1` Mumbai), start in **production mode**.
4. **Project settings (gear) > Your apps > Web (</>)**: register an app (no hosting needed here). Copy the `firebaseConfig` values.
5. Paste them into `public/js/firebase-config.js`.

### 2. Create rescue team accounts
1. **Authentication > Users > Add user**: enter an email and password. Copy the user's **UID**.
2. **Firestore > Start collection** named `users`. Document ID = that **UID**. Add fields:
   - `role` (string) = `rescue`
   - `name` (string) = `Rescue Team A`
3. Repeat for each rescue member. Nobody can create this document from the app, so nobody can make themselves rescue staff.

### 3. Deploy (live public URL)
Open a terminal in this folder:
```
npm install -g firebase-tools
firebase login
```
Edit `.firebaserc` and replace `YOUR_FIREBASE_PROJECT_ID` with your project id, then:
```
firebase deploy
```
This publishes the website (Hosting) and the security rules. You get `https://YOUR_PROJECT_ID.web.app`. HTTPS is automatic, which GPS and the service worker require.

### 4. Test locally first (optional)
```
npx serve public
```
Open the printed `http://localhost:...` address.

## Test checklist
1. Phone: open the site, allow location, reload once (caches the app). Turn on airplane mode.
2. Submit a report: "Saved on device - waiting for internet". Turn internet on: it becomes "Sent to rescue team".
3. Laptop: log in at `/dashboard.html`. The report appears; tap "Share my team location" to see your team dot appear beside the victim's dot.
4. Victim taps "Share live GPS location" and walks: the dot moves on the dashboard.
5. `/unrescued.html` shows the victim. Click **Mark rescued** on the dashboard: the dot vanishes from the map and the victim's phone shows "Marked rescued".
6. `/stats.html` shows the rescued percentage rising.

Test the victim page and the rescue pages in different browsers (or one normal and one incognito window). Signing in as rescue replaces the anonymous victim session of that browser.

## Security design
- Victims: anonymous Firebase accounts; they can create a validated report and later update only the location of their own report.
- Rescue: email/password plus a `users/{uid}` role document; only they can list reports, see team locations, and change status.
- Rules are in `firestore.rules`. The Firebase web config is public by design; never commit service-account JSON files.

## Known limitations
- Phones throttle GPS when the screen is locked or the browser is in the background, so live tracking is best with the page open.
- Priority is calculated on the device; with a paid plan a Cloud Function could recompute it on the server.
- Two phones with zero connectivity cannot message each other from a browser (needs a local Wi-Fi relay or Bluetooth mesh).
- Free-tier limits: 50,000 reads and 20,000 writes per day on Firestore. Enough for a demo and small trials.

## Screenshots

### Victim page
<img width="1892" height="976" alt="Screenshot 2026-12-12 215426" src="https://github.com/user-attachments/assets/6c113af1-ff45-4a8e-b591-fa7f5e71d494" />


### Rescue dashboard
<img width="1917" height="976" alt="Screenshot 2026-12-12 215939" src="https://github.com/user-attachments/assets/ec9ae623-2b41-4a52-b2ad-306e67531aa4" />


### Unrescued victims map
<img width="1917" height="975" alt="Screenshot 2026-12-12 220008" src="https://github.com/user-attachments/assets/9001f5fe-8480-4013-9c4c-06a21510d003" />


### Statistics
<img width="1917" height="981" alt="Screenshot 2026-12-12 220016" src="https://github.com/user-attachments/assets/d57ad63d-793f-4cc8-aa6a-5f0430dfb267" />


### Offline mode
<img width="1917" height="808" alt="image" src="https://github.com/user-attachments/assets/8cba3878-353e-4436-b25d-216a4cc52faa" />

