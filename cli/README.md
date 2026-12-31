# smallhours: developer CLI for Small Hours Games

Build and try games on **dev.smallhours.se** from your terminal. No dependencies; Node 22+.

```bash
yay -S smallhours-dev            # Arch (AUR)
node cli/bin/smallhours.js       # anywhere with Node 22, from a clone of this repo

smallhours                       # lists every command
smallhours connect --server-login dev.smallhours.se --api-key=sh_live_...
smallhours status                # dev and production: version, commit, rooms
smallhours quiz push questions.csv
smallhours play quiz-questions   # opens a room, prints the TV and phone links (+ QR with qrencode)
smallhours play quiz --phones 3  # the same with three pretend phones that vote and answer
smallhours room ABCD             # who is in a room and what they play
smallhours quiz list             # uploaded quizzes; also: quiz pull <id>, quiz delete <id>
smallhours stats --days 7        # what was played (needs the stats:read permission)
smallhours doctor                # checks the CLI, the server, your key and what it may do
smallhours update                # updates this CLI (yay or paru for the Arch package)
smallhours update server         # updates a server now (warns if people are playing; needs server:update)
```

## Getting a key

Ask an admin for an API key from `https://dev.smallhours.se/admin` (API keys). Keys are shown
once. `connect` checks the key and saves it per server in `~/.config/smallhours/config.json`
(mode 600). A key typed as a flag stays in your shell history, so prefer
`smallhours connect --api-key -` (paste on stdin) or `SMALLHOURS_API_KEY`.

## Updates and tab completion

Once a day the CLI looks for a newer version (in the AUR, or on GitHub for a clone) and says so.
`SMALLHOURS_NO_UPDATE_CHECK=1` turns that off.

Tab completion for fish: `smallhours completion fish > ~/.config/fish/completions/smallhours.fish`.
For bash and zsh see `smallhours help completion`.

## Quiz files

CSV with a header row: `question, correct, wrong1, wrong2, wrong3` and optional `category`,
`difficulty` (easy/medium/hard) and `image` (URL). Commas or semicolons; quote fields with commas.
JSON: an array of `{ question, correctAnswer, incorrectAnswers: [] }` or a full quiz spec.
Pushing again with the same `--id` replaces the quiz. `--dry-run` shows what would be sent.

## Development

The CLI lives in the platform repo so it is tested against the real `/api/v1`:
`npx vitest run tests/cli` from the repo root. Run it locally with `node cli/bin/smallhours.js`.
The AUR recipe is `cli/aur/PKGBUILD`; it installs the `smallhours-cli-<version>.tar.gz` asset (cli/ only) that the "CLI release" workflow attaches to the `cli-v<version>` GitHub release.
MIT licensed (see `LICENSE`).
