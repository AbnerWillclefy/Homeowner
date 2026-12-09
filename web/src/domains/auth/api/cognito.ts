import { createCognito } from "../../../../../shared/auth/cognito";
import { config } from "../../../shared/config";

export type { CognitoFailure, CognitoResult, RefreshResult, SignInResult } from "../../../../../shared/auth/cognito";

export const { signUp, confirmSignUp, resendCode, signIn, refreshSession, forgotPassword, confirmForgotPassword } = createCognito({
  region: config.cognitoRegion,
  clientId: config.cognitoClientId,
});
