import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { GoogleOAuthProvider } from "@react-oauth/google";
import {
  clearStoredTokens,
  completePhoneOnboarding,
  fetchAuthConfig,
  fetchMe,
  getStoredAccessToken,
  loginDemoSession,
  loginWithGoogle,
  loginWithPassword,
  logoutAccount,
  registerAccount,
  setOnUnauthorized,
  verifyOtp,
} from "../api/client";
import type {
  AuthConfigResponse,
  AuthUser,
  CompletePhonePayload,
  SandboxGoogleUser,
} from "../types/dawalens";

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  authConfig: AuthConfigResponse;
  login: (identifier: string, password: string) => Promise<void>;
  register: (payload: {
    full_name: string;
    email: string;
    phone_e164: string;
    password: string;
  }) => Promise<void>;
  verifyOtpLogin: (
    phone_e164: string,
    code: string,
    full_name?: string
  ) => Promise<void>;
  loginGoogle: (payload: {
    id_token?: string;
    sandbox_google_user?: SandboxGoogleUser;
  }) => Promise<void>;
  completePhone: (payload: CompletePhonePayload) => Promise<AuthUser>;
  enterDemoSession: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [authConfig, setAuthConfig] = useState<AuthConfigResponse>({
    google_client_id: "",
    google_oauth_enabled: false,
    sms_provider: "mock",
  });

  useEffect(() => {
    setOnUnauthorized(() => {
      setUser(null);
    });

    fetchAuthConfig()
      .then(setAuthConfig)
      .catch(() => {});

    const token = getStoredAccessToken();
    if (!token) {
      setLoading(false);
      return;
    }
    fetchMe()
      .then(setUser)
      .catch(() => {
        clearStoredTokens();
        setUser(null);
      })
      .finally(() => setLoading(false));

    return () => setOnUnauthorized(null);
  }, []);

  const login = async (identifier: string, password: string) => {
    const res = await loginWithPassword(identifier, password);
    setUser(res.user);
  };

  const register = async (payload: {
    full_name: string;
    email: string;
    phone_e164: string;
    password: string;
  }) => {
    const res = await registerAccount(payload);
    setUser(res.user);
  };

  const verifyOtpLogin = async (
    phone_e164: string,
    code: string,
    full_name?: string
  ) => {
    const res = await verifyOtp(phone_e164, code, full_name);
    setUser(res.user);
  };

  const loginGoogle = async (payload: {
    id_token?: string;
    sandbox_google_user?: SandboxGoogleUser;
  }) => {
    const res = await loginWithGoogle(payload);
    setUser(res.user);
  };

  const completePhone = async (payload: CompletePhonePayload) => {
    const updated = await completePhoneOnboarding(payload);
    setUser(updated);
    return updated;
  };

  const enterDemoSession = async () => {
    const res = await loginDemoSession();
    setUser(res.user);
  };

  const logout = async () => {
    await logoutAccount();
    setUser(null);
  };

  const providerTree = (
    <AuthContext.Provider
      value={{
        user,
        loading,
        authConfig,
        login,
        register,
        verifyOtpLogin,
        loginGoogle,
        completePhone,
        enterDemoSession,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );

  if (authConfig.google_oauth_enabled && authConfig.google_client_id) {
    return (
      <GoogleOAuthProvider clientId={authConfig.google_client_id}>
        {providerTree}
      </GoogleOAuthProvider>
    );
  }
  return providerTree;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
