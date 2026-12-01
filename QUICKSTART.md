# 🚀 Quick Start Guide

Get Discipline Tracker running in 5 minutes!

## Prerequisites Checklist

- [ ] Node.js installed (v22.13+)
- [ ] npm installed
- [ ] Expo Go app on your phone ([iOS](https://apps.apple.com/app/expo-go/id982107779) | [Android](https://play.google.com/store/apps/details?id=host.exp.exponent))
- [ ] Supabase project (for account sign-in)

## 5-Minute Setup

### 1️⃣ Install Dependencies (1 min)
```bash
cd discipline-tracker-app
npm install
```

### 2️⃣ Configure Supabase
Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` in your local
`.env` file. See [README.md](./README.md#supabase-email-signup-codes) for
authentication setup. Keep `.env` private.

### 3️⃣ Start the App (1 min)
```bash
npm start
```

### 4️⃣ Open on Your Phone (1 min)
- Scan QR code with Expo Go (Android) or Camera (iOS)
- App should load in 10-30 seconds

## First Time Using?

1. **Create an account** or click "Continue as Guest"
2. **Add your first discipline** using the + button in Tracker tab
3. **Check it off** by tapping the checkbox
4. **View your stats** in the Dashboard and Statistics tabs

## Common Issues

### "Metro Bundler error"
```bash
npx expo start --clear
```

### "Module not found"
```bash
rm -rf node_modules
npm install
```

### "Missing Supabase environment variables"
- Add the Supabase URL and anon/publishable key to `.env`
- Restart Expo after changing `.env`

### "Project is incompatible with this version of Expo Go"
- Update dependencies with `npm install`
- Make sure you are running the current project version, which uses Expo SDK 58

### "Can't connect to development server"
- Make sure phone and computer are on same WiFi
- Try using tunnel mode: `npx expo start --tunnel`

## Project Structure

```
discipline-tracker-app/
├── App.js                     # Main navigation
├── src/
│   ├── config/
│   │   └── firebase.js        # 🔥 Add your config here
│   └── screens/
│       ├── DashboardScreen.js
│       ├── TrackerScreen.js
│       ├── StatisticsScreen.js
│       ├── ProfileScreen.js
│       └── AuthScreen.js
└── README.md
```

## Testing the App

### Add a Discipline
1. Go to **Tracker** tab
2. Tap the **+ button**
3. Enter a discipline name (e.g., "Morning run")
4. Choose an icon
5. Tap **Create Discipline**

### Complete a Discipline
1. In **Tracker** tab
2. Tap the checkbox next to your discipline
3. See it turn green ✅

### View Statistics
1. Go to **Stats** tab
2. See your completion rate, streaks, and performance

### Customize Settings
1. Go to **Profile** tab
2. Toggle notifications and dark mode
3. Explore other options

## What's Next?

### Recommended Features to Add
1. **Push Notifications** - Remind users daily
2. **Dark Mode** - Complete theme implementation  
3. **Data Export** - Download disciplines as CSV
4. **Discipline Goals** - Set weekly targets
5. **Calendar View** - Monthly heat map

### Customization Ideas
- Change theme colors in screen files
- Add new discipline icons
- Modify stat calculations
- Create custom charts

## Development Commands

```bash
# Start development server
npm start

# Start with cache cleared
expo start --clear

# Run on Android emulator
npm run android

# Run on iOS simulator (Mac only)
npm run ios

# Run on web browser
npm run web
```

## Building for Production

### 1. Android APK
```bash
expo build:android
```

### 2. iOS IPA (Mac + Apple Developer account)
```bash
expo build:ios
```

### 3. Or use EAS Build (recommended)
```bash
npm install -g eas-cli
eas build --platform android
```

## Resources

- 📚 [Full README](./README.md)
- 🔥 [Firebase Setup Guide](./FIREBASE_SETUP.md)
- 📱 [Expo Documentation](https://docs.expo.dev/)
- 🎨 [Ionicons](https://ionic.io/ionicons)
- 💬 [React Native Docs](https://reactnative.dev/)

## Need Help?

1. Check the [README](./README.md) for detailed info
2. Review [FIREBASE_SETUP.md](./FIREBASE_SETUP.md) for Firebase issues
3. Check Expo documentation
4. Search Stack Overflow
5. Review Firebase Console for errors

---

**Happy Coding! 🎉**

Build stronger disciplines, one line of code at a time.
