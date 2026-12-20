package users

import (
	"context"
	"errors"
	"log/slog"
	"net/http"

	"github.com/AbnerWillclefy/Homeowner/backend/internal/identity"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/onboarding"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/clock"
	"github.com/AbnerWillclefy/Homeowner/backend/internal/platform/httpx"
)

// maxOnboardingBody is far above any valid body; it only bounds abuse.
const maxOnboardingBody = 1024

// Homes says whether a User already lives in a Home. homes.Store is one; it is
// an interface because homes imports users.
type Homes interface {
	HasHome(ctx context.Context, userID string) (bool, error)
}

// Handler serves the /me and /me/onboarding routes.
type Handler struct {
	store    *Store
	homes    Homes
	photoURL func(*string) *string
	finance  func(email string) bool
	clock    clock.Clock
	log      *slog.Logger
}

// maxNameBody bounds PUT /me/name; a 40-code-point name fits many times over.
const maxNameBody = 1024

// NewHandler returns a Handler over store. photoURL turns a stored photo key
// into its public URL (nil when photos are off). finance says whether an email
// may use Finances.
func NewHandler(store *Store, homes Homes, photoURL func(*string) *string, finance func(email string) bool, clk clock.Clock, log *slog.Logger) *Handler {
	return &Handler{store: store, homes: homes, photoURL: photoURL, finance: finance, clock: clk, log: log}
}

// onboardingState is the body of GET and PUT /me/onboarding and the
// /me/onboarding section of GET /boot. Joined is true when the User's current
// Home was joined through an Invite rather than created.
type onboardingState struct {
	Step   string `json:"step"`
	Joined bool   `json:"joined"`
}

// Me answers GET /me.
func (h *Handler) Me(w http.ResponseWriter, r *http.Request) {
	u := identity.CurrentUser(r.Context())
	httpx.WriteJSON(w, http.StatusOK, NewMeResponse(u, h.photoURL, h.finance(u.Email)))
}

// SetName answers PUT /me/name: it stores the trimmed name, or clears it when
// the name is null or blank, and answers the updated User.
func (h *Handler) SetName(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name string `json:"name"`
	}
	if !httpx.DecodeBody(w, r, &body, maxNameBody, true) {
		return
	}
	name, err := NormalizeName(body.Name)
	switch {
	case errors.Is(err, ErrNameTooLong):
		httpx.WriteError(w, http.StatusBadRequest, "too_long")
		return
	case errors.Is(err, ErrNameInvalid):
		httpx.WriteError(w, http.StatusBadRequest, "invalid")
		return
	}
	u := identity.CurrentUser(r.Context())
	if err := h.store.SetDisplayName(r.Context(), u.ID, name, h.clock.Now()); err != nil {
		httpx.InternalError(w, h.log, "set display name", err)
		return
	}
	u.DisplayName = nil
	if name != "" {
		u.DisplayName = &name
	}
	httpx.WriteJSON(w, http.StatusOK, NewMeResponse(u, h.photoURL, h.finance(u.Email)))
}

// SetNickname answers PUT /me/nickname: it opts the caller in to the ranking
// or renames them. A reserved nickname answers like a taken one, so the list
// cannot be probed.
func (h *Handler) SetNickname(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Nickname string `json:"nickname"`
	}
	if !httpx.DecodeBody(w, r, &body, maxNameBody, true) {
		return
	}
	nickname, err := NormalizeNickname(body.Nickname)
	if err == nil {
		err = h.store.SetNickname(r.Context(), identity.CurrentUser(r.Context()).ID, nickname, h.clock.Now())
	}
	switch {
	case err == nil:
		httpx.WriteJSON(w, http.StatusOK, map[string]string{"nickname": nickname})
	case errors.Is(err, ErrNicknameTooShort):
		httpx.WriteError(w, http.StatusBadRequest, "nickname_too_short")
	case errors.Is(err, ErrNicknameTooLong):
		httpx.WriteError(w, http.StatusBadRequest, "nickname_too_long")
	case errors.Is(err, ErrNicknameInvalid):
		httpx.WriteError(w, http.StatusBadRequest, "nickname_invalid")
	case errors.Is(err, ErrNicknameTaken), errors.Is(err, ErrNicknameReserved):
		httpx.WriteJSON(w, http.StatusConflict, map[string]string{"error": "nickname taken", "code": "nickname_taken"})
	default:
		httpx.InternalError(w, h.log, "set nickname", err)
	}
}

// ClearNickname answers DELETE /me/nickname: the caller leaves the ranking on
// the next read. Doing it twice is fine.
func (h *Handler) ClearNickname(w http.ResponseWriter, r *http.Request) {
	if err := h.store.ClearNickname(r.Context(), identity.CurrentUser(r.Context()).ID, h.clock.Now()); err != nil {
		httpx.InternalError(w, h.log, "clear nickname", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// Onboarding answers the step to show: the one after the stored step, home
// for a User with no Home, or done (see writeNextStep), and whether they joined
// their Home by Invite.
func (h *Handler) Onboarding(w http.ResponseWriter, r *http.Request) {
	u := identity.CurrentUser(r.Context())
	stored, err := h.store.OnboardingStep(r.Context(), u.ID)
	if err != nil {
		httpx.InternalError(w, h.log, "read onboarding", err)
		return
	}
	h.writeNextStep(w, r, u.ID, stored)
}

// AdvanceOnboarding records a step as completed or skipped and answers the
// step to show next, with whether they joined their Home by Invite. Writing a step at or before the stored one changes
// nothing.
func (h *Handler) AdvanceOnboarding(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Step string `json:"step"`
	}
	if !httpx.DecodeBody(w, r, &body, maxOnboardingBody, true) {
		return
	}
	if !onboarding.Valid(body.Step) {
		httpx.WriteJSON(w, http.StatusBadRequest, map[string]any{"error": "invalid step", "code": "invalid_step"})
		return
	}
	userID := identity.CurrentUser(r.Context()).ID
	stored, err := h.store.AdvanceOnboarding(r.Context(), userID, body.Step, h.clock.Now())
	if err != nil {
		httpx.InternalError(w, h.log, "advance onboarding", err)
		return
	}
	h.writeNextStep(w, r, userID, stored)
}

// writeNextStep answers the step to show for stored. Done stays done. A User
// with no Home is always at the Home step, whatever is stored. A User who
// lives in a Home without having created it (they joined by Invite) has
// "home" stored and walks the rest. Reaching the end stores done, so a
// finished User's value does not depend on the step order.
func (h *Handler) writeNextStep(w http.ResponseWriter, r *http.Request, userID, stored string) {
	next := onboarding.Done
	if stored != onboarding.Done {
		inHome, err := h.homes.HasHome(r.Context(), userID)
		if err != nil {
			httpx.InternalError(w, h.log, "look up home for onboarding", err)
			return
		}
		if !inHome {
			next = onboarding.HomeStep
		} else {
			// A joiner (nothing stored) is at "home"; a User past the last step is done.
			if stored == "" {
				stored = onboarding.HomeStep
			}
			next = onboarding.Next(stored)
			toStore := stored
			if next == onboarding.Done {
				toStore = onboarding.Done
			}
			if stored == onboarding.HomeStep || toStore == onboarding.Done {
				if _, err := h.store.AdvanceOnboarding(r.Context(), userID, toStore, h.clock.Now()); err != nil {
					httpx.InternalError(w, h.log, "store onboarding progress", err)
					return
				}
			}
		}
	}
	joined, err := h.store.JoinedByInvite(r.Context(), userID)
	if err != nil {
		httpx.InternalError(w, h.log, "look up invite for onboarding", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, onboardingState{Step: next, Joined: joined})
}
