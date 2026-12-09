import { createCognito } from "../../../shared/auth/cognito";
import { config } from "../config";

export type { CognitoFailure, CognitoResult, RefreshResult, SignInResult } from "../../../shared/auth/cognito";

// No sign-up: Revenue's people are invited, so only the calls its screens use are exported.
export const { signIn, refreshSession, forgotPassword, confirmForgotPassword } = createCognito({
  region: config.cognitoRegion,
  clientId: config.cognitoClientId,
});
