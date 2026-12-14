import { Route, Routes } from "react-router";
import { useState } from "react";
import { ScreenPlaceholder } from "../shared/ScreenPlaceholder";
import { Confirm } from "../auth/Confirm";
import { ForgotPassword } from "../auth/ForgotPassword";
import { SignIn } from "../auth/SignIn";
import { SignUp } from "../auth/SignUp";
import { SignUpDone } from "../auth/SignUpDone";
import { useAuth } from "../auth/AuthContext";
import { OnboardingPage } from "../domains/onboarding/OnboardingPage";
import { Gate } from "./Gate";
import { ROUTES } from "./screens";
import { resendCode } from "../auth/cognito";
import { Shell } from "./Shell";

/** The signed-out screens, with the email carried between them. */
type Screen = { name: "sign-in" | "sign-up" | "forgot"; email?: string } | { name: "done"; email: string } | { name: "confirm"; email: string; from: "sign-in" | "sign-up" };

/**
 * Signed out: sign-in, sign-up, confirm, done or forgot password. Signed in: the Gate, then the shell with the screens.
 * shortcut: the signed-out screens are state, not routes, so the phone's Back button leaves the app instead of stepping back; add routes only if that matters.
 */
export function App() {
  const { signedIn } = useAuth();
  const [screen, setScreen] = useState<Screen>({ name: "sign-in" });
  if (!signedIn) {
    const signIn = (email?: string) => setScreen({ name: "sign-in", email });
    switch (screen.name) {
      case "sign-up":
        return <SignUp onConfirm={(email) => setScreen({ name: "confirm", email, from: "sign-up" })} onSignIn={() => signIn()} />;
      case "confirm":
        return <Confirm email={screen.email} onConfirmed={() => setScreen({ name: "done", email: screen.email })} onBack={() => (screen.from === "sign-in" ? signIn(screen.email) : setScreen({ name: "sign-up" }))} />;
      case "done":
        return <SignUpDone onSignIn={() => signIn(screen.email)} />;
      case "forgot":
        return <ForgotPassword onBack={() => signIn()} />;
      default:
        return (
          <SignIn
            // Remount on a new email so its field starts with it.
            key={screen.email}
            initialEmail={screen.email}
            onForgot={() => setScreen({ name: "forgot" })}
            onSignUp={() => setScreen({ name: "sign-up" })}
            onNeedsConfirm={(email) => {
              // Cognito sends no code on a refused sign-in, and Confirm says one was just sent.
              void resendCode(email);
              setScreen({ name: "confirm", email, from: "sign-in" });
            }}
          />
        );
    }
  }
  return (
    <Gate>
      <Routes>
        {/* The first-run flow has its own frame and is not in the navigation. */}
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route element={<Shell />}>
          {ROUTES.map(({ path, element }) => (path === "/" ? <Route key={path} index element={element} /> : <Route key={path} path={path} element={element} />))}
          <Route path="*" element={<ScreenPlaceholder titleKey="page.notFound" />} />
        </Route>
      </Routes>
    </Gate>
  );
}
