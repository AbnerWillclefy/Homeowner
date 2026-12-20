package ranks

// rankingResponse is GET /ranking on the wire.
//
// This file is the privacy boundary of the ranking, the first body that tells a
// Resident about people outside their Home. The types here are plain structs
// filled field by field: they embed no User, Resident or Home type, so a field
// added to one of those can never reach this body by accident. Nothing but a
// nickname, a tier and points identifies a row: no user or Resident id, Home,
// name, photo, email or away dates.
type rankingResponse struct {
	// Rows is the top RankingSize opted-in Users.
	Rows []rankingRow `json:"rows"`
	// Me is the caller's row wherever it is, null when they are not opted in.
	Me *rankingRow `json:"me"`
}

// rankingRow is one opted-in User.
type rankingRow struct {
	// Position is competition ranking: ties share it and the next one skips.
	Position int    `json:"position"`
	Nickname string `json:"nickname"`
	Tier     string `json:"tier"`
	Points   int    `json:"points"`
	You      bool   `json:"you"`
}
