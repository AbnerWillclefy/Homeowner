# 0034: Revenue offers sign-up into the shared pool (amends 0023)

[ADR 0023](0023-move-finances-into-a-second-installable-app-named-revenue.md) kept sign-up in the Homeowner PWA only: Revenue offered sign-in and forgot password. People who use only Revenue had to install another app to make an account.

## Decision

Revenue signs people up into the same Cognito pool through the same public app client, with the PWA's steps: email, password checked against the pool's policy, confirmation of the password, the emailed code, then sign-in. Access is still decided only by the API's finance allowlist (SSM). A new account that is not on the list gets `403` from `GET /me/finance` and sees "no access", which says the administrator grants access. Both apps call Cognito through one module in `shared/auth/`.

## Alternatives rejected

- **A second app client for Revenue:** the same reason as 0023. One pool and one client keep one User row and one set of tokens' keys.
- **Keeping sign-up in the PWA only:** this is the problem this solves.

## Consequences

- Account creation does not widen: the Cognito `SignUp` API was already open to anyone holding the public client id.
- A Revenue-only person gets a `users` row with no Home on their first request.
- Both apps now share the confirmation email's wording and the default sender's daily cap (about 50 emails a day, [#61](https://github.com/AbnerWillclefy/Homeowner/issues/61)), so the confirmation screen tells the person to check their spam folder.
