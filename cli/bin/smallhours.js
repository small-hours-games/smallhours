#!/usr/bin/env node
import { main, defaultIo } from '../src/main.js';
import { notice } from '../src/self.js';

const argv = process.argv.slice(2);
main(argv).then(
  async code => {
    process.exitCode = code || 0;
    // Only for somebody at a terminal, and not where it would repeat what was just said.
    if (process.stderr.isTTY && !['update', 'doctor', 'completion'].includes(argv[0])) await notice(defaultIo());
  },
  err => { process.stderr.write(`smallhours: ${err.message}\n`); process.exitCode = 1; },
);
