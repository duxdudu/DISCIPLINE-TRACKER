import { useState, useMemo, useEffect } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from "react-native";
import * as Linking from "expo-linking";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "../config/supabase";
import { useTheme } from "../context/ThemeContext";
import TextInput from "../components/AppTextInput";

const OTP_COOLDOWN_MS = 60000;
const getAuthRedirectUrl = () => Linking.createURL("auth/callback");

export default function AuthScreen({ onBlockClose, onUnblockClose, onPasswordRecovery }) {
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);

  const [authMode, setAuthMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showNewConfirmPassword, setShowNewConfirmPassword] = useState(false);
  const [pendingPassword, setPendingPassword] = useState("");
  const [verificationEmail, setVerificationEmail] = useState("");
  const [otpCooldownUntil, setOtpCooldownUntil] = useState(0);
  const [currentTime, setCurrentTime] = useState(Date.now());
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    if (
      (authMode !== "otp" && authMode !== "reset-verify") ||
      otpCooldownUntil <= Date.now()
    ) {
      return undefined;
    }

    const timer = setInterval(() => {
      const now = Date.now();
      setCurrentTime(now);
      if (now >= otpCooldownUntil) clearInterval(timer);
    }, 1000);

    return () => clearInterval(timer);
  }, [authMode, otpCooldownUntil]);

  const normalizeEmail = (value = "") => value.trim().toLowerCase();

  const formatError = (error) => {
    if (!error || !error.message)
      return "Something went wrong. Please try again.";

    const message = String(error.message || "").toLowerCase();
    if (
      message.includes("email not confirmed") ||
      message.includes("not verified") ||
      message.includes("email_verification")
    ) {
      return "Your account is not verified yet. Please verify your email with the code we sent.";
    }
    if (
      message.includes("invalid login credentials") ||
      message.includes("invalid email or password")
    ) {
      return "Invalid email or password.";
    }
    if (
      message.includes("already registered") ||
      message.includes("user already registered") ||
      message.includes("already exists")
    ) {
      return "An account with this email already exists.";
    }
    if (message.includes("email address not authorized")) {
      return "Supabase's built-in email sender only sends to your organization's team members. Configure custom SMTP to send signup codes to other addresses.";
    }
    if (message.includes("rate limit") || message.includes("too many requests")) {
      return "Email sending is temporarily rate limited. Wait before trying again, or configure custom SMTP in Supabase.";
    }
    if (
      message.includes("otp") ||
      message.includes("verification code") ||
      message.includes("token")
    ) {
      return "The verification code is invalid or has expired.";
    }
    if (message.includes("password")) {
      return "Password update failed. Please try again.";
    }
    return error.message;
  };

  const clearAuthFields = () => {
    setEmail("");
    setPassword("");
    setConfirmPassword("");
    setOtp("");
    setNewPassword("");
    setConfirmNewPassword("");
    setPendingPassword("");
    setVerificationEmail("");
  };

  const setAuthView = (nextMode) => {
    setAuthMode(nextMode);
    if (nextMode === "login") {
      setPassword("");
      setConfirmPassword("");
      setOtp("");
      setPendingPassword("");
      setVerificationEmail("");
    }
  };

  const canRequestOtp = () => {
    const now = Date.now();
    if (now < otpCooldownUntil) {
      const remainingSeconds = Math.ceil((otpCooldownUntil - now) / 1000);
      Alert.alert(
        "Please wait",
        `Please wait ${remainingSeconds} seconds before requesting another code.`,
      );
      return false;
    }
    return true;
  };

  const startOtpVerification = (targetEmail, nextMode) => {
    setVerificationEmail(targetEmail);
    setOtp("");
    setOtpCooldownUntil(Date.now() + OTP_COOLDOWN_MS);
    setCurrentTime(Date.now());
    setAuthMode(nextMode);
  };

  const requestOtp = async ({ targetEmail, nextMode }) => {
    const trimmedEmail = normalizeEmail(targetEmail);
    if (!trimmedEmail) {
      Alert.alert("Missing email", "Please enter your email address.");
      return;
    }
    if (!canRequestOtp()) return;

    setLoading(true);
    try {
      if (nextMode === "reset-verify") {
        const { error } =
          await supabase.auth.resetPasswordForEmail(trimmedEmail);
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.resend({
          type: "signup",
          email: trimmedEmail,
          options: { emailRedirectTo: getAuthRedirectUrl() },
        });
        if (error) throw error;
      }

      startOtpVerification(trimmedEmail, nextMode);
      Alert.alert(
        "Code sent",
        nextMode === "reset-verify"
          ? `A password reset code has been sent to ${trimmedEmail}.`
          : `A new verification code has been sent to ${trimmedEmail}.`,
      );
    } catch (error) {
      Alert.alert("Could not send code", formatError(error));
    } finally {
      setLoading(false);
    }
  };

  const requestPasswordReset = async ({ targetEmail }) => {
    const trimmedEmail = normalizeEmail(targetEmail);
    if (!trimmedEmail) {
      Alert.alert("Missing email", "Please enter your email address.");
      return;
    }
    if (!canRequestOtp()) return;

    setLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail);

      if (error) throw error;

      startOtpVerification(trimmedEmail, "reset-verify");
      Alert.alert(
        "Reset code sent",
        `A password reset code has been sent to ${trimmedEmail}.`,
      );
    } catch (error) {
      Alert.alert("Could not send code", formatError(error));
    } finally {
      setLoading(false);
    }
  };

  const formatRemaining = (ms) => {
    if (!ms || ms <= 0) return "0:00";
    const totalSec = Math.ceil(ms / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  const handleLogin = async () => {
    const trimmedEmail = normalizeEmail(email);
    if (!trimmedEmail || !password) {
      Alert.alert("Missing Fields", "Please enter your email and password.");
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) {
        const lowerMessage = error.message.toLowerCase();
        if (
          lowerMessage.includes("not verified") ||
          lowerMessage.includes("email not confirmed")
        ) {
          setPendingPassword(password);
          await requestOtp({
            targetEmail: trimmedEmail,
            nextMode: "otp",
          });
          return;
        }
        throw error;
      }
    } catch (error) {
      Alert.alert("Login Error", formatError(error));
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async () => {
    const trimmedEmail = normalizeEmail(email);
    if (!trimmedEmail || !password) {
      Alert.alert("Missing Fields", "Please enter your email and password.");
      return;
    }
    if (password !== confirmPassword) {
      Alert.alert("Password Mismatch", "Passwords do not match.");
      return;
    }
    if (password.length < 6) {
      Alert.alert(
        "Weak Password",
        "Password must be at least 6 characters long.",
      );
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo: getAuthRedirectUrl(),
          data: { habitflow_onboarding_complete: false },
        },
      });

      if (error) throw error;

      if (
        data.user &&
        Array.isArray(data.user.identities) &&
        data.user.identities.length === 0
      ) {
        Alert.alert(
          "Email already in use",
          "An account may already exist with this email, including one that still needs verification. Try signing in; if it is unverified, we’ll offer to resend the code. You can also use Forgot password.",
        );
        return;
      }

      if (data.session) {
        Alert.alert(
          "Account created",
          "This project does not require email confirmation, so no OTP was sent. Your account is ready to use.",
        );
        return;
      }

      setPendingPassword(password);
      startOtpVerification(trimmedEmail, "otp");
      Alert.alert(
        "Check your email",
        `Open the email sent to ${trimmedEmail} and tap “Verify & open Discipline Tracker” to continue automatically. You can also enter the code here.`,
      );
    } catch (error) {
      Alert.alert("Signup Error", formatError(error));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    const code = otp.trim();
    const targetEmail = normalizeEmail(verificationEmail || email);

    if (!targetEmail || !code) {
      Alert.alert(
        "Missing code",
        "Please enter the verification code sent to your email.",
      );
      return;
    }

    if (code.length < 6 || code.length > 8) {
      Alert.alert(
        "Invalid code",
        "The verification code must be between 6 and 8 digits.",
      );
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: targetEmail,
        token: code,
        type: "signup",
      });

      if (error) throw error;

      const loginPassword = pendingPassword || password;
      if (!data.session && !loginPassword) {
        Alert.alert(
          "Verification complete",
          "Your email is verified. Please sign in to continue.",
        );
        setAuthView("login");
        clearAuthFields();
        onUnblockClose?.();
        return;
      }

      if (!data.session) {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: targetEmail,
          password: loginPassword,
        });
        if (signInError) throw signInError;
      }

      Alert.alert(
        "Verified",
        "Your account has been verified and you are now signed in.",
      );
      setAuthView("login");
      clearAuthFields();
      onUnblockClose?.();
    } catch (error) {
      Alert.alert("Verification failed", formatError(error));
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPasswordRequest = async () => {
    const trimmedEmail = normalizeEmail(email);
    if (!trimmedEmail) {
      Alert.alert(
        "Missing email",
        "Please enter the email address for your account.",
      );
      return;
    }

    setLoading(true);
    try {
      await requestPasswordReset({ targetEmail: trimmedEmail });
    } finally {
      setLoading(false);
    }
  };

  const handleResetOtpVerification = async () => {
    const code = otp.trim();
    const targetEmail = normalizeEmail(verificationEmail || email);

    if (!targetEmail || !code) {
      Alert.alert(
        "Missing code",
        "Please enter the reset code sent to your email.",
      );
      return;
    }

    if (code.length < 6 || code.length > 8) {
      Alert.alert(
        "Invalid code",
        "The reset code must be between 6 and 8 digits.",
      );
      return;
    }

    setLoading(true);
    try {
      onPasswordRecovery?.();
      const { error } = await supabase.auth.verifyOtp({
        email: targetEmail,
        token: code,
        // Use 'recovery' so Supabase issues a recovery session allowing
        // the client to call updateUser({ password }) afterwards.
        type: "recovery",
      });

      if (error) throw error;

      setAuthMode("reset-password");
      // Show an inline confirmation and move to the Create New Password screen.
      setStatusMessage("Code confirmed — create a new password below.");
    } catch (error) {
      onUnblockClose?.();
      Alert.alert("Reset failed", formatError(error));
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!newPassword || !confirmNewPassword) {
      Alert.alert(
        "Missing Fields",
        "Please enter and confirm your new password.",
      );
      return;
    }
    if (newPassword !== confirmNewPassword) {
      Alert.alert("Password Mismatch", "The new passwords do not match.");
      return;
    }
    if (newPassword.length < 6) {
      Alert.alert(
        "Weak Password",
        "Your password must be at least 6 characters long.",
      );
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) throw error;

      // After successful password update, automatically sign in and close auth.
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: normalizeEmail(verificationEmail || email),
        password: newPassword,
      });
      if (signInError) throw signInError;

      Alert.alert(
        "Password updated",
        "Your password has been updated and you are signed in.",
      );
      clearAuthFields();
      setStatusMessage("");
      onUnblockClose?.();
    } catch (error) {
      Alert.alert("Password reset failed", formatError(error));
    } finally {
      setLoading(false);
    }
  };

  const switchMode = () => {
    setAuthView(authMode === "login" ? "signup" : "login");
    setPassword("");
    setConfirmPassword("");
  };

  const renderHeader = () => {
    const titles = {
      login: "Welcome back",
      signup: "Create account",
      otp: "Verify your email",
      forgot: "Reset password",
      "reset-verify": "Enter reset code",
      "reset-password": "Set new password",
    };

    const subtitles = {
      login: "Sign in to continue your discipline streak.",
      signup: "Set up your account in a few seconds.",
      otp: "Enter the verification code sent to your inbox.",
      forgot: "We will send a reset code to your email.",
      "reset-verify": "Enter the code we sent to your email.",
      "reset-password": "Choose a strong new password.",
    };

    return (
      <View style={styles.brand}>
        <View style={styles.logoRing}>
          <Ionicons name="checkmark-circle" size={52} color={theme.primary} />
        </View>
        <Text style={styles.appName}>Discipline Tracker</Text>
        <Text style={styles.appTagline}>
          {titles[authMode] || "Account access"}
        </Text>
        <Text style={styles.subtitle}>{subtitles[authMode] || ""}</Text>
      </View>
    );
  };

  const renderLoginForm = () => (
    <>
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tab, authMode === "login" && styles.tabActive]}
          onPress={() => setAuthView("login")}
          activeOpacity={0.8}
        >
          <Text
            style={[
              styles.tabText,
              authMode === "login" && styles.tabTextActive,
            ]}
          >
            Sign In
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, authMode === "signup" && styles.tabActive]}
          onPress={() => setAuthView("signup")}
          activeOpacity={0.8}
        >
          <Text
            style={[
              styles.tabText,
              authMode === "signup" && styles.tabTextActive,
            ]}
          >
            Sign Up
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Email address</Text>
        <View style={styles.inputRow}>
          <Ionicons
            name="mail-outline"
            size={18}
            color={theme.subtext}
            style={styles.fieldIcon}
          />
          <TextInput
            style={styles.textInput}
            placeholder="you@example.com"
            placeholderTextColor={theme.border}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Password</Text>
        <View style={styles.inputRow}>
          <Ionicons
            name="lock-closed-outline"
            size={18}
            color={theme.subtext}
            style={styles.fieldIcon}
          />
          <TextInput
            style={styles.textInput}
            placeholder="••••••••"
            placeholderTextColor={theme.border}
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPassword}
          />
          <TouchableOpacity
            onPress={() => setShowPassword((v) => !v)}
            style={styles.eyeBtn}
          >
            <Ionicons
              name={showPassword ? "eye-off-outline" : "eye-outline"}
              size={18}
              color={theme.subtext}
            />
          </TouchableOpacity>
        </View>
      </View>

      <TouchableOpacity
        onPress={() => setAuthView("forgot")}
        style={styles.forgotRow}
      >
        <Text style={styles.forgotText}>Forgot password?</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.ctaBtn, loading && styles.ctaBtnDisabled]}
        onPress={handleLogin}
        disabled={loading}
        activeOpacity={0.85}
      >
        {loading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.ctaBtnText}>Sign In</Text>
        )}
      </TouchableOpacity>

      <TouchableOpacity onPress={switchMode} style={styles.switchRow}>
        <Text style={styles.switchText}>
          Don&apos;t have an account?{" "}
          <Text style={styles.switchHighlight}>Sign Up</Text>
        </Text>
      </TouchableOpacity>
    </>
  );

  const renderSignupForm = () => (
    <>
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tab, authMode === "login" && styles.tabActive]}
          onPress={() => setAuthView("login")}
          activeOpacity={0.8}
        >
          <Text
            style={[
              styles.tabText,
              authMode === "login" && styles.tabTextActive,
            ]}
          >
            Sign In
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, authMode === "signup" && styles.tabActive]}
          onPress={() => setAuthView("signup")}
          activeOpacity={0.8}
        >
          <Text
            style={[
              styles.tabText,
              authMode === "signup" && styles.tabTextActive,
            ]}
          >
            Sign Up
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Email address</Text>
        <View style={styles.inputRow}>
          <Ionicons
            name="mail-outline"
            size={18}
            color={theme.subtext}
            style={styles.fieldIcon}
          />
          <TextInput
            style={styles.textInput}
            placeholder="you@example.com"
            placeholderTextColor={theme.border}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Password</Text>
        <View style={styles.inputRow}>
          <Ionicons
            name="lock-closed-outline"
            size={18}
            color={theme.subtext}
            style={styles.fieldIcon}
          />
          <TextInput
            style={styles.textInput}
            placeholder="••••••••"
            placeholderTextColor={theme.border}
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPassword}
          />
          <TouchableOpacity
            onPress={() => setShowPassword((v) => !v)}
            style={styles.eyeBtn}
          >
            <Ionicons
              name={showPassword ? "eye-off-outline" : "eye-outline"}
              size={18}
              color={theme.subtext}
            />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Confirm password</Text>
        <View style={styles.inputRow}>
          <Ionicons
            name="lock-closed-outline"
            size={18}
            color={theme.subtext}
            style={styles.fieldIcon}
          />
          <TextInput
            style={styles.textInput}
            placeholder="••••••••"
            placeholderTextColor={theme.border}
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry={!showConfirm}
          />
          <TouchableOpacity
            onPress={() => setShowConfirm((v) => !v)}
            style={styles.eyeBtn}
          >
            <Ionicons
              name={showConfirm ? "eye-off-outline" : "eye-outline"}
              size={18}
              color={theme.subtext}
            />
          </TouchableOpacity>
        </View>
      </View>

      <TouchableOpacity
        style={[styles.ctaBtn, loading && styles.ctaBtnDisabled]}
        onPress={handleSignup}
        disabled={loading}
        activeOpacity={0.85}
      >
        {loading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.ctaBtnText}>Create Account</Text>
        )}
      </TouchableOpacity>

      <TouchableOpacity
        onPress={() => setAuthView("login")}
        style={styles.switchRow}
      >
        <Text style={styles.switchText}>
          Already have an account?{" "}
          <Text style={styles.switchHighlight}>Sign In</Text>
        </Text>
      </TouchableOpacity>
    </>
  );

  const renderOtpForm = () => (
    <>
      <Text style={{ color: theme.subtext, fontSize: 13, marginBottom: 16 }}>
        A confirmation code was sent to {verificationEmail || email}. Check your
        inbox and spam folder.
      </Text>
      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Verification code</Text>
        <View style={styles.inputRow}>
          <Ionicons
            name="keypad-outline"
            size={18}
            color={theme.subtext}
            style={styles.fieldIcon}
          />
          <TextInput
            style={styles.textInput}
            placeholder="Enter verification code"
            placeholderTextColor={theme.border}
            value={otp}
            onChangeText={setOtp}
            keyboardType="number-pad"
            maxLength={8}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
      </View>
      {currentTime < otpCooldownUntil ? (
        <View style={{ alignItems: "center", marginBottom: 12 }}>
          <Text style={{ color: theme.subtext, fontSize: 12 }}>
            Resend available in{" "}
            {formatRemaining(otpCooldownUntil - currentTime)}
          </Text>
        </View>
      ) : null}

      <TouchableOpacity
        style={[styles.ctaBtn, loading && styles.ctaBtnDisabled]}
        onPress={handleVerifyOtp}
        disabled={loading}
        activeOpacity={0.85}
      >
        {loading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.ctaBtnText}>Verify Email</Text>
        )}
      </TouchableOpacity>

      <TouchableOpacity
        onPress={() =>
          requestOtp({
            targetEmail: verificationEmail || email,
            nextMode: "otp",
          })
        }
        style={styles.secondaryBtn}
        disabled={loading || currentTime < otpCooldownUntil}
      >
        <Text style={styles.secondaryBtnText}>
          {currentTime < otpCooldownUntil
            ? `Resend code (${formatRemaining(otpCooldownUntil - currentTime)})`
            : "Resend code"}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        onPress={() => setAuthView("login")}
        style={styles.switchRow}
      >
        <Text style={styles.switchText}>Back to sign in</Text>
      </TouchableOpacity>
    </>
  );

  const renderForgotForm = () => (
    <>
      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Email address</Text>
        <View style={styles.inputRow}>
          <Ionicons
            name="mail-outline"
            size={18}
            color={theme.subtext}
            style={styles.fieldIcon}
          />
          <TextInput
            style={styles.textInput}
            placeholder="you@example.com"
            placeholderTextColor={theme.border}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
      </View>

      <TouchableOpacity
        style={[styles.ctaBtn, loading && styles.ctaBtnDisabled]}
        onPress={handleForgotPasswordRequest}
        disabled={loading}
        activeOpacity={0.85}
      >
        {loading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.ctaBtnText}>Send reset code</Text>
        )}
      </TouchableOpacity>

      <TouchableOpacity
        onPress={() => setAuthView("login")}
        style={styles.switchRow}
      >
        <Text style={styles.switchText}>Back to sign in</Text>
      </TouchableOpacity>
    </>
  );

  const renderResetVerifyForm = () => (
    <>
      <Text style={{ color: theme.subtext, fontSize: 13, marginBottom: 16 }}>
        A reset code was sent to {verificationEmail || email}. Check your inbox
        and spam folder.
      </Text>
      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Reset code</Text>
        <View style={styles.inputRow}>
          <Ionicons
            name="keypad-outline"
            size={18}
            color={theme.subtext}
            style={styles.fieldIcon}
          />
          <TextInput
            style={styles.textInput}
            placeholder="12345678"
            placeholderTextColor={theme.border}
            value={otp}
            onChangeText={setOtp}
            keyboardType="number-pad"
            maxLength={8}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
      </View>
      {currentTime < otpCooldownUntil ? (
        <View style={{ alignItems: "center", marginBottom: 12 }}>
          <Text style={{ color: theme.subtext, fontSize: 12 }}>
            Resend available in{" "}
            {formatRemaining(otpCooldownUntil - currentTime)}
          </Text>
        </View>
      ) : null}

      <TouchableOpacity
        style={[styles.ctaBtn, loading && styles.ctaBtnDisabled]}
        onPress={handleResetOtpVerification}
        disabled={loading}
        activeOpacity={0.85}
      >
        {loading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.ctaBtnText}>Verify reset code</Text>
        )}
      </TouchableOpacity>

      <TouchableOpacity
        onPress={() =>
          requestOtp({
            targetEmail: verificationEmail || email,
            nextMode: "reset-verify",
          })
        }
        style={styles.secondaryBtn}
        disabled={loading || currentTime < otpCooldownUntil}
      >
        <Text style={styles.secondaryBtnText}>
          {currentTime < otpCooldownUntil
            ? `Resend reset code (${formatRemaining(otpCooldownUntil - currentTime)})`
            : "Resend reset code"}
        </Text>
      </TouchableOpacity>
    </>
  );

  const renderResetPasswordForm = () => (
    <>
      {statusMessage ? (
        <View style={styles.statusRow}>
          <Text style={styles.statusText}>{statusMessage}</Text>
        </View>
      ) : null}
      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>New password</Text>
        <View style={styles.inputRow}>
          <Ionicons
            name="lock-closed-outline"
            size={18}
            color={theme.subtext}
            style={styles.fieldIcon}
          />
          <TextInput
            style={styles.textInput}
            placeholder="••••••••"
            placeholderTextColor={theme.border}
            value={newPassword}
            onChangeText={setNewPassword}
            secureTextEntry={!showNewPassword}
          />
          <TouchableOpacity
            onPress={() => setShowNewPassword((v) => !v)}
            style={styles.eyeBtn}
          >
            <Ionicons
              name={showNewPassword ? "eye-off-outline" : "eye-outline"}
              size={18}
              color={theme.subtext}
            />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Confirm new password</Text>
        <View style={styles.inputRow}>
          <Ionicons
            name="lock-closed-outline"
            size={18}
            color={theme.subtext}
            style={styles.fieldIcon}
          />
          <TextInput
            style={styles.textInput}
            placeholder="••••••••"
            placeholderTextColor={theme.border}
            value={confirmNewPassword}
            onChangeText={setConfirmNewPassword}
            secureTextEntry={!showNewConfirmPassword}
          />
          <TouchableOpacity
            onPress={() => setShowNewConfirmPassword((v) => !v)}
            style={styles.eyeBtn}
          >
            <Ionicons
              name={showNewConfirmPassword ? "eye-off-outline" : "eye-outline"}
              size={18}
              color={theme.subtext}
            />
          </TouchableOpacity>
        </View>
      </View>

      <TouchableOpacity
        style={[styles.ctaBtn, loading && styles.ctaBtnDisabled]}
        onPress={handlePasswordReset}
        disabled={loading}
        activeOpacity={0.85}
      >
        {loading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.ctaBtnText}>Update password</Text>
        )}
      </TouchableOpacity>
    </>
  );

  const renderActiveView = () => {
    switch (authMode) {
      case "signup":
        return renderSignupForm();
      case "otp":
        return renderOtpForm();
      case "forgot":
        return renderForgotForm();
      case "reset-verify":
        return renderResetVerifyForm();
      case "reset-password":
        return renderResetPasswordForm();
      case "login":
      default:
        return renderLoginForm();
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {renderHeader()}
          <View style={styles.card}>{renderActiveView()}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function makeStyles(theme) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: theme.isDark ? theme.bg : "#f0fdf8" },
    flex: { flex: 1 },
    scroll: {
      flexGrow: 1,
      paddingHorizontal: 24,
      paddingTop: 52,
      paddingBottom: 40,
    },

    brand: { alignItems: "center", marginBottom: 32 },
    logoRing: {
      width: 90,
      height: 90,
      borderRadius: 45,
      backgroundColor: theme.isDark ? "#134e3a" : "#d1fae5",
      justifyContent: "center",
      alignItems: "center",
      marginBottom: 18,
      shadowColor: "#10b981",
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.25,
      shadowRadius: 16,
    },
    appName: {
      fontSize: 34,
      fontWeight: "700",
      color: theme.isDark ? theme.text : "#064e3b",
      letterSpacing: -0.8,
      marginBottom: 6,
    },
    appTagline: { fontSize: 15, color: theme.subtext },
    subtitle: {
      marginTop: 8,
      fontSize: 13,
      color: theme.subtext,
      textAlign: "center",
    },

    card: {
      backgroundColor: theme.card,
      borderRadius: 28,
      padding: 24,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: theme.isDark ? 0.3 : 0.07,
      shadowRadius: 24,
      elevation: 6,
    },

    tabBar: {
      flexDirection: "row",
      backgroundColor: theme.mutedBg,
      borderRadius: 14,
      padding: 4,
      marginBottom: 24,
    },
    tab: {
      flex: 1,
      paddingVertical: 10,
      borderRadius: 11,
      alignItems: "center",
    },
    tabActive: {
      backgroundColor: theme.card,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.08,
      shadowRadius: 4,
    },
    tabText: { fontSize: 14, fontWeight: "500", color: theme.subtext },
    tabTextActive: { color: theme.text, fontWeight: "700" },

    fieldGroup: { marginBottom: 18 },
    fieldLabel: {
      fontSize: 13,
      fontWeight: "600",
      color: theme.text,
      marginBottom: 8,
      letterSpacing: 0.1,
    },
    inputRow: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: theme.inputBg,
      borderRadius: 14,
      borderWidth: 1.5,
      borderColor: theme.border,
      paddingHorizontal: 14,
      height: 52,
    },
    fieldIcon: { marginRight: 10 },
    textInput: { flex: 1, fontSize: 15, color: theme.text, paddingVertical: 0 },
    eyeBtn: { padding: 4, marginLeft: 4 },

    statusRow: { alignItems: "center", marginBottom: 12 },
    statusText: { color: theme.primary, fontWeight: "600" },

    forgotRow: { alignItems: "flex-end", marginBottom: 18 },
    forgotText: { color: "#10b981", fontWeight: "600" },

    ctaBtn: {
      backgroundColor: "#10b981",
      borderRadius: 14,
      height: 52,
      justifyContent: "center",
      alignItems: "center",
      marginTop: 8,
      marginBottom: 16,
      shadowColor: "#10b981",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.35,
      shadowRadius: 10,
    },
    ctaBtnDisabled: { opacity: 0.6 },
    ctaBtnText: {
      fontSize: 16,
      fontWeight: "700",
      color: "#fff",
      letterSpacing: 0.3,
    },

    secondaryBtn: {
      backgroundColor: "transparent",
      borderRadius: 14,
      paddingVertical: 10,
      alignItems: "center",
      marginBottom: 16,
      borderWidth: 1,
      borderColor: theme.border,
    },
    secondaryBtnText: { fontSize: 14, fontWeight: "600", color: theme.text },

    switchRow: { alignItems: "center" },
    switchText: { fontSize: 14, color: theme.subtext },
    switchHighlight: { color: "#10b981", fontWeight: "700" },
  });
}
