# Sourced by ui-screenshots.yml before it builds Revenue, for the pull request and for main alike, so both read the same values.
# Public dummy values: the fake answers every API call, and a signed-in route's stored session never asks Cognito (the signed-out states do, and the fake answers it). Needs API_URL.
export VITE_API_URL="$API_URL" VITE_COGNITO_REGION=us-east-1 VITE_COGNITO_CLIENT_ID=screenshots
export VITE_PASSWORD_POLICY='{"minimum_length":10,"require_lowercase":true,"require_uppercase":true,"require_numbers":true,"require_symbols":false}'
