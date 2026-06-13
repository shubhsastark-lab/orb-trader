# ORB Trader — Mobile PWA

Nifty Opening Range Breakout trading dashboard.
AlgoTest × Shoonya integration companion.

## Deploy to GitHub Pages (10 minutes)

### Step 1 — Create GitHub account
Go to https://github.com and sign up (free).

### Step 2 — Create new repository
1. Click the **+** button top right → New repository
2. Name it exactly: `orb-trader`
3. Set to **Public**
4. Click **Create repository**

### Step 3 — Upload files
1. On the repository page, click **uploading an existing file**
2. Drag and drop ALL 4 files:
   - `index.html`
   - `manifest.json`
   - `sw.js`
   - `README.md`
3. Scroll down → click **Commit changes**

### Step 4 — Enable GitHub Pages
1. Click **Settings** tab (top of repository)
2. Scroll down to **Pages** in left sidebar
3. Under **Source** → select **Deploy from a branch**
4. Branch: **main** / folder: **/ (root)**
5. Click **Save**

### Step 5 — Get your URL
Wait 2 minutes, then your app is live at:
`https://YOUR-GITHUB-USERNAME.github.io/orb-trader`

### Step 6 — Install on Android
1. Open Chrome on your Android phone
2. Go to your URL above
3. Tap the **three dots** menu (top right)
4. Tap **Add to Home screen**
5. Tap **Add**

The app now appears on your home screen like a native app.
Works offline. Saves your trades locally on the device.

## Features
- Dashboard: P&L curve, daily bar chart, kill-switch monitor
- Trades: Log trades, auto-calculates net P&L after STT + exchange charges
- Risk: Position sizer (1% risk rule), 4 risk gauges
- Goal: GNFC 1% stake progress + growth projection

## Data
All trade data is saved in your phone's browser storage.
It persists across sessions. Clear only via the "Clear all trades" button.

## Icons (optional)
Add square PNG icons named `icon-192.png` and `icon-512.png`
to the folder for a custom home screen icon.
Use any free icon generator: https://favicon.io
