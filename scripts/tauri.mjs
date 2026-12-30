import { run } from '@tauri-apps/cli';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';

// GUI terminals and IDEs don't always source rustup's shell environment.
const cargoHome = process.env.CARGO_HOME || join(homedir(), '.cargo');
process.env.PATH += delimiter + join(cargoHome, 'bin');
await run(process.argv.slice(2), 'tauri');
