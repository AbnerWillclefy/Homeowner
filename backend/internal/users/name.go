package users

import (
	"errors"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

// MaxNameLength is the longest display name, in code points.
const MaxNameLength = 40

// What NormalizeName rejects a name for.
var (
	ErrNameTooLong = errors.New("name too long")
	ErrNameInvalid = errors.New("name invalid")
)

// NormalizeName trims raw and checks it. A blank name clears the display name
// (""). Length counts code points, not graphemes, so a family emoji
// counts as several. Control characters (category Cc, including NUL, which
// Postgres rejects in text) and the bidi override and isolate characters,
// which can make a name render as someone else's, are invalid. Other format
// characters stay: ZWJ builds family and skin-tone emoji.
func NormalizeName(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	for _, r := range trimmed {
		if unicode.IsControl(r) || isBidiControl(r) {
			return "", ErrNameInvalid
		}
	}
	if utf8.RuneCountInString(trimmed) > MaxNameLength {
		return "", ErrNameTooLong
	}
	return trimmed, nil
}

func isBidiControl(r rune) bool {
	return (r >= 0x202A && r <= 0x202E) || (r >= 0x2066 && r <= 0x2069)
}

// Nickname length, in code points, and what NormalizeNickname rejects one for.
const (
	MinNicknameLength = 3
	MaxNicknameLength = 20
)

var (
	ErrNicknameTooShort = errors.New("nickname too short")
	ErrNicknameTooLong  = errors.New("nickname too long")
	ErrNicknameInvalid  = errors.New("nickname invalid")
	ErrNicknameReserved = errors.New("nickname reserved")
)

// reservedNicknames are words that could pass for the app; compared without case.
var reservedNicknames = []string{"admin", "homeowner", "suporte", "support", "moderador", "sistema"}

// NormalizeNickname trims raw and checks it like NormalizeName, then wants
// 3 to 20 code points and not a reserved word.
// shortcut: confusable nicknames (fullwidth, Cyrillic) are not folded, upgrade with moderation.
func NormalizeNickname(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	for _, r := range trimmed {
		if unicode.IsControl(r) || unicode.Is(unicode.Cf, r) {
			return "", ErrNicknameInvalid
		}
	}
	switch n := utf8.RuneCountInString(trimmed); {
	case n < MinNicknameLength:
		return "", ErrNicknameTooShort
	case n > MaxNicknameLength:
		return "", ErrNicknameTooLong
	}
	if slices.ContainsFunc(reservedNicknames, func(w string) bool { return strings.EqualFold(w, trimmed) }) {
		return "", ErrNicknameReserved
	}
	return trimmed, nil
}
