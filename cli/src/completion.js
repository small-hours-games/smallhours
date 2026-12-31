// Tab completion for fish, bash and zsh. Commands and flags come from COMPLETE; nothing is asked from a server.
const SERVER = ['server-login'];
const TV = ['device', 'force'];
export const COMPLETE = {
  new: { flags: ['label'] },
  dev: { flags: ['phones', 'set', 'tv', 'open', 'port', ...TV] },
  check: { flags: [] },
  bench: { flags: ['runs', 'seconds', 'warmup', 'phones', 'set', 'save', 'against', 'min-fps', 'auto', 'pixels', 'no-control', 'json', 'cdp', ...TV] },
  stress: { flags: ['minutes', 'phones', 'set', 'save', 'auto', 'pixels', 'json', 'cdp', ...TV] },
  release: { flags: ['dry-run', 'yes'] },
  tv: { words: ['status', 'open', 'shot', 'restart'], flags: [...TV, 'json', 'yes'] },
  phone: { flags: [...SERVER, 'save', 'seconds'] },
  connect: { flags: [...SERVER, 'api-key'] },
  disconnect: { flags: SERVER },
  whoami: { flags: [...SERVER, 'json'] },
  status: { flags: ['json'] },
  doctor: { flags: SERVER },
  games: { flags: [...SERVER, 'json'] },
  quiz: { words: ['push', 'list', 'pull', 'delete'], flags: [...SERVER, 'id', 'label', 'dry-run', 'json', 'yes'] },
  play: { flags: [...SERVER, 'phones', 'open'] },
  room: { flags: [...SERVER, 'json'] },
  stats: { flags: [...SERVER, 'days', 'questions', 'csv', 'json'] },
  update: { words: ['server'], flags: [...SERVER, 'check', 'yes', 'force'] },
  completion: { words: ['fish', 'bash', 'zsh'], flags: [] },
  version: { flags: [] },
  help: { flags: [] },
};
const names = Object.keys(COMPLETE);
const options = c => [...(c.words || []), ...c.flags.map(f => `--${f}`)].join(' ');

const SHELLS = {
  fish: () => [
    'complete -c smallhours -f',
    'complete -c smallhours -n __fish_use_subcommand -a "' + names.join(' ') + '"',
    ...Object.entries(COMPLETE).flatMap(([name, c]) => {
      const on = `complete -c smallhours -n "__fish_seen_subcommand_from ${name}"`;
      return [
        ...(c.words ? [`${on} -a "${c.words.join(' ')}"`] : []),
        ...c.flags.map(f => `${on} -l ${f}`),
      ];
    }),
    'complete -c smallhours -n "__fish_seen_subcommand_from quiz; and __fish_seen_subcommand_from push" -F',
    `complete -c smallhours -n "__fish_seen_subcommand_from help" -a "${names.join(' ')}"`,
  ].join('\n'),
  bash: () => `_smallhours() {
  local cur="\${COMP_WORDS[COMP_CWORD]}" words=""
  COMPREPLY=()
  if [ "$COMP_CWORD" -eq 1 ]; then words="${names.join(' ')}"
  else case "\${COMP_WORDS[1]}" in
${Object.entries(COMPLETE).map(([name, c]) => `    ${name}) words="${name === 'help' ? names.join(' ') : options(c)}" ;;`).join('\n')}
  esac; fi
  while IFS= read -r word; do COMPREPLY+=("$word"); done < <(compgen -W "$words" -- "$cur")
  if [ "\${COMP_WORDS[1]} \${COMP_WORDS[2]}" = "quiz push" ]; then
    while IFS= read -r word; do COMPREPLY+=("$word"); done < <(compgen -f -- "$cur")
  fi
}
complete -F _smallhours smallhours`,
  zsh: () => `#compdef smallhours
_smallhours() {
  if (( CURRENT == 2 )); then compadd ${names.join(' ')}; return; fi
  case "$words[2]" in
${Object.entries(COMPLETE).filter(([name, c]) => name === 'help' || options(c)).map(([name, c]) => `    ${name}) compadd -- ${name === 'help' ? names.join(' ') : options(c)} ;;`).join('\n')}
  esac
  [[ "$words[2] $words[3]" == "quiz push" ]] && _files
  return 0
}
compdef _smallhours smallhours`,
};

export const completionFor = shell => (Object.hasOwn(SHELLS, shell) ? SHELLS[shell]() : null);
