# 🔥 Firebase Setup Guide

Complete guide to setting up Firebase for Discipline Tracker.

## Step 1: Create Firebase Project

1. Go to [Firebase Console](https://console.firebase.google.com/)
2. Click **"Add project"** or **"Create a project"**
3. Enter project name: `discipline-tracker` (or your preferred name)
4. Click **Continue**
5. (Optional) Enable Google Analytics
6. Click **Create project**
7. Wait for setup to complete, then click **Continue**

## Step 2: Register Your App

1. In your Firebase project, click the **Web icon** (`</>`) to add a web app
2. Enter app nickname: `Discipline Tracker Web`
3. **Don't check** "Also set up Firebase Hosting"
4. Click **Register app**
5. You'll see your Firebase configuration - **keep this page open**

## Step 3: Get Your Configuration

You'll see something like this:

```javascript
const firebaseConfig = {
  apiKey: "AIzaSyXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
  authDomain: "your-app.firebaseapp.com",
  projectId: "your-app-id",
  storageBucket: "your-app.appspot.com",
  messagingSenderId: "123456789012",
  appId: "1:123456789012:web:abcdef123456"
};
```

**Copy this entire configuration block!**

## Step 4: Update Your App

1. Open `src/config/firebase.js` in your code editor
2. Replace the placeholder config with your actual config:

```javascript
import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

// YOUR ACTUAL CONFIG HERE
const firebaseConfig = {
  apiKey: "YOUR_ACTUAL_API_KEY",
  authDomain: "YOUR_ACTUAL_AUTH_DOMAIN",
  projectId: "YOUR_ACTUAL_PROJECT_ID",
  storageBucket: "YOUR_ACTUAL_STORAGE_BUCKET",
  messagingSenderId: "YOUR_ACTUAL_SENDER_ID",
  appId: "YOUR_ACTUAL_APP_ID"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export default app;
```

## Step 5: Enable Authentication

1. In Firebase Console, click **Authentication** in the left sidebar
2. Click **Get started**
3. Click on **Email/Password** sign-in method
4. Toggle **Enable** switch ON
5. Click **Save**

### Optional: Enable Anonymous Authentication
1. Still in Sign-in method tab
2. Click **Anonymous**
3. Toggle **Enable** switch ON
4. Click **Save**

## Step 6: Set Up Cloud Firestore

1. In Firebase Console, click **Firestore Database** in the left sidebar
2. Click **Create database**
3. Choose **Start in test mode** (for development)
   - ⚠️ **Important**: Test mode allows read/write for 30 days. Change to production rules before launch!
4. Select your Cloud Firestore location (choose closest to your users)
5. Click **Enable**

## Step 7: Configure Firestore Security Rules

1. Once Firestore is created, go to the **Rules** tab
2. Replace the default rules with these production-ready rules:

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Habits collection - users can only access their own habits
    match /habits/{habitId} {
      allow read, write: if request.auth != null && 
                            resource.data.userId == request.auth.uid;
      allow create: if request.auth != null && 
                       request.resource.data.userId == request.auth.uid;
    }
    
    // Users collection (if you add user profiles later)
    match /users/{userId} {
      allow read, write: if request.auth != null && 
                            request.auth.uid == userId;
    }
  }
}
```

3. Click **Publish**

### Understanding the Rules:
- `request.auth != null` - User must be logged in
- `resource.data.userId == request.auth.uid` - User can only read/write their own data
- These rules protect user privacy and prevent unauthorized access

## Step 8: Test Your Connection

1. Run your app:
   ```bash
   npm start
   ```

2. Try to sign up with a test account
3. Check if it appears in Firebase:
   - Go to **Authentication** → **Users** tab
   - You should see your test user

4. Try adding a discipline
5. Check if it appears in Firestore:
   - Go to **Firestore Database** → **Data** tab
   - You should see a `habits` collection with your discipline

## Step 9: Optional Enhancements

### Enable Email Verification
1. Go to Authentication → Templates
2. Customize the email verification template
3. In your code, after signup:
   ```javascript
   await sendEmailVerification(auth.currentUser);
   ```

### Set Up Password Reset
1. Go to Authentication → Templates → Password reset
2. Customize the email template
3. In your code:
   ```javascript
   await sendPasswordResetEmail(auth, email);
   ```

### Add Custom Claims (for admin users)
1. Use Firebase Admin SDK
2. Set custom claims for user roles
3. Check in security rules:
   ```javascript
   allow write: if request.auth.token.admin == true;
   ```

## Troubleshooting

### Error: "Firebase: Error (auth/configuration-not-found)"
- Check that you copied the config correctly
- Ensure all fields are filled (no empty strings)
- Verify project exists in Firebase Console

### Error: "Missing or insufficient permissions"
- Check Firestore security rules
- Ensure userId field matches authenticated user
- Verify user is logged in before accessing Firestore

### Error: "FirebaseError: Quota exceeded"
- You've hit the free tier limits
- Go to Spark (free) or Blaze (pay-as-you-go) plan
- Check Firebase Console → Usage tab

### Disciplines not saving
1. Check browser console for errors
2. Verify Firestore rules allow writes
3. Ensure userId is being set correctly:
   ```javascript
   userId: auth.currentUser?.uid
   ```

### Can't sign in
1. Verify Email/Password is enabled in Authentication
2. Check for typos in email/password
3. Look at Firebase Console → Authentication → Users for error messages

## Database Structure

Your Firestore database will look like this:

```
📁 habits (collection)
  📄 habit_id_1 (document)
    ├─ userId: "abc123"
    ├─ name: "Morning meditation"
    ├─ icon: "leaf"
    ├─ color: "#ec4899"
    ├─ completions: {
    │   "2024-02-15": true,
    │   "2024-02-16": true
    │  }
    └─ createdAt: "2024-02-14T08:00:00Z"
  
  📄 habit_id_2 (document)
    ├─ userId: "abc123"
    ├─ name: "Exercise"
    └─ ...
```

## Cost Estimates (Free Tier)

Firebase Free Tier includes:
- **Authentication**: 10K phone auths/month (unlimited email/password)
- **Firestore**: 
  - 50K reads/day
  - 20K writes/day
  - 20K deletes/day
  - 1 GB storage
- **Hosting**: 10 GB storage, 360 MB/day transfer

For a small personal discipline tracker with 1-10 users, you'll stay well within free limits.

## Security Best Practices

1. ✅ **Never commit** `firebase.js` with real credentials to public repos
2. ✅ Use environment variables for sensitive data
3. ✅ Enable App Check to prevent API abuse
4. ✅ Set up billing alerts in Firebase Console
5. ✅ Review security rules regularly
6. ✅ Use test mode only during development
7. ✅ Enable 2FA on your Firebase/Google account

## Next Steps

1. ✅ Test all CRUD operations (Create, Read, Update, Delete)
2. ✅ Add error handling for network issues
3. ✅ Implement offline persistence
4. ✅ Set up Firebase Analytics
5. ✅ Configure Cloud Functions for advanced features

## Useful Links

- [Firebase Documentation](https://firebase.google.com/docs)
- [Firestore Data Modeling](https://firebase.google.com/docs/firestore/manage-data/structure-data)
- [Security Rules Guide](https://firebase.google.com/docs/firestore/security/get-started)
- [Firebase Pricing](https://firebase.google.com/pricing)

---

**Need help?** Check the [Firebase Support](https://firebase.google.com/support) page or Stack Overflow.
