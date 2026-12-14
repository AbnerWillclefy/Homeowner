import { createCognito } from "../../../shared/auth/cognito";
import { config } from "../config";

export type { CognitoFailure, CognitoResult, RefreshResult, SignInResult } from "../../../shared/auth/cognito";

// Sign-up goes to the same pool as the Homeowner PWA; who gets in is decided by the API's allowlist (ADR 0034).
export const { signIn, refreshSession, signUp, confirmSignUp, resendCode, forgotPassword, confirmForgotPassword } = createCognito({
  region: config.cognitoRegion,
  clientId: config.cognitoClientId,
});
