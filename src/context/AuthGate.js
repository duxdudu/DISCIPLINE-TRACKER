import { createContext, useContext } from 'react';

/**
 * AuthGateContext — allows any screen to trigger the auth modal
 * without needing navigation access to AuthScreen.
 *
 * Usage:
 *   const { openAuth } = useAuthGate();
 *   <TouchableOpacity onPress={openAuth}>Sign In</TouchableOpacity>
 */
export const AuthGateContext = createContext({ openAuth: () => {} });
export const useAuthGate = () => useContext(AuthGateContext);
