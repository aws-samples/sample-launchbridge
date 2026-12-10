// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
/**
 * UI Utilities
 *
 * Shared terminal formatting helpers. Everything the installer prints sits on
 * the same vertical guide rail as its @clack/prompts prompts:
 *
 *   ┌  Install the LaunchBridge skills
 *   │
 *   ◇  Configure Installation
 *   │  ✓ Cloned LaunchBridge into ~/.launchbridge
 *   │
 *   ▲  A warning
 *   │
 *   └  Done
 *
 * The rail is drawn here with console.log, using clack's own symbols (and
 * their ASCII fallbacks on terminals without Unicode), so the output matches
 * the prompts and tests can capture it.
 */

import chalk from 'chalk';
import {
    S_BAR,
    S_BAR_END,
    S_BAR_H,
    S_BAR_START,
    S_CONNECT_LEFT,
    S_CORNER_BOTTOM_RIGHT,
    S_CORNER_TOP_RIGHT,
    S_ERROR,
    S_STEP_SUBMIT,
    S_WARN,
} from '@clack/prompts';

// ─── Primitives ──────────────────────────────────────────────────────────────

export const dim = (s) => chalk.dim(s);

const bar = () => chalk.gray(S_BAR);

// Whether the last line printed was the rail alone, so blank rail lines
// asked for back to back (a header after a spacer) print once.
let lastWasBlank = false;

/** Prints a line, remembering whether it was the rail alone. */
function print(line, blank = false) {
    console.log(line);
    lastWasBlank = blank;
}

/**
 * Called after a prompt, which prints its own lines: the next blank rail line
 * is needed again.
 */
export function afterPrompt() {
    lastWasBlank = false;
}

/**
 * Splits `text` to fit `width` in a terminal; elsewhere (pipes, CI logs, the
 * tests) it stays one line, so its words can be found as written.
 */
function fit(text, width) {
    if (!process.stdout.isTTY || !process.stdout.columns) return [text];
    return wrapText(text, Math.max(20, width));
}

/**
 * Prints one line on the rail. `text` keeps its own indent (status lines start
 * with two spaces); an empty line is the rail alone, printed once however
 * many are asked for in a row.
 * @param {string} [text]
 */
export function rail(text = '') {
    for (const line of String(text).split('\n')) {
        if (line) print(`${bar()}${line}`);
        else if (!lastWasBlank) print(bar(), true);
    }
}

/**
 * Prints a message with `symbol` in the rail's column, after a rail line that
 * separates it from what came before. A long message wraps onto the rail in a
 * terminal, as do later lines of a multi-line one. `style` colours the text.
 */
function marked(symbol, msg, style = (t) => t) {
    rail();
    const width = (process.stdout.columns || 80) - 3;
    const lines = String(msg)
        .split('\n')
        .flatMap((line) => fit(line, width));
    const [first, ...rest] = lines;
    print(`${symbol}  ${style(first)}`);
    for (const line of rest) print(`${bar()}  ${style(line)}`);
}

// ─── Opening and closing lines ───────────────────────────────────────────────

/** Starts the rail: `┌  title`. */
export function open(title) {
    print(`${chalk.gray(S_BAR_START)}  ${chalk.bold(title)}`);
}

/** Ends the rail: `└  msg`. */
export function close(msg) {
    rail();
    print(`${chalk.gray(S_BAR_END)}  ${msg}`);
}

// ─── Status lines ─────────────────────────────────────────────────────────────

export const success = (msg) => rail(chalk.green(`  ✓ ${msg}`));
export const warn = (msg) => marked(chalk.yellow(S_WARN), msg, chalk.yellow);
export const error = (msg) => marked(chalk.red(S_ERROR), msg, chalk.red);
export const info = (msg) => marked(chalk.cyan('ℹ'), msg);
export const muted = (msg) => rail(chalk.dim(`    ${msg}`));

// ─── Section / step headers ───────────────────────────────────────────────────

/**
 * Prints a step header on the rail, e.g.
 *   ◇  Configure Installation
 * `n` is kept for callers; the rail shows the steps in order without numbers.
 */
export function step(_n, title) {
    marked(chalk.cyan(S_STEP_SUBMIT), title, chalk.bold.cyan);
}

/** Prints a plain section header on the rail. */
export function section(title) {
    marked(chalk.gray(S_STEP_SUBMIT), title, chalk.bold);
}

// ─── Dividers ─────────────────────────────────────────────────────────────────

export const divider = () => rail();
export const spacer = () => rail();

// ─── Key/value pairs (used in summary) ───────────────────────────────────────

export function kv(key, value) {
    const paddedKey = chalk.dim(key.padEnd(14));
    // 1 rail + 2 spaces + 14 key + 1 space before the value
    const [first, ...rest] = fit(
        String(value),
        (process.stdout.columns || 80) - 18
    );
    rail(`  ${paddedKey} ${chalk.white(first)}`);
    for (const line of rest) rail(`${' '.repeat(17)}${chalk.white(line)}`);
}

// ─── Next-step panel ──────────────────────────────────────────────────────────

/**
 * Splits plain `text` into lines of at most `width` characters at spaces. A
 * numbered line ("2. Run …") continues under its text, not under the number.
 * A word longer than `width` gets a line of its own.
 */
export function wrapText(text, width) {
    const indent = ' '.repeat((text.match(/^\d+\. /) || [''])[0].length);
    const lines = [];
    let line = '';
    for (const word of text.split(' ')) {
        const candidate = line ? `${line} ${word}` : word;
        if (line && candidate.length > width) {
            lines.push(line);
            line = indent + word;
        } else {
            line = candidate;
        }
    }
    lines.push(line);
    return lines;
}

const BADGE = ' NEXT STEP ';

/**
 * Prints the step the user has to take next in a box hanging off the rail, so
 * it stands out from the report above it:
 *
 *   │
 *   ◇   NEXT STEP   Run lb-setup in this project ──────────╮
 *   │                                                       │
 *   │  1. Open your agent in this project.                  │
 *   │                                                       │
 *   ├───────────────────────────────────────────────────────╯
 *
 * The title sits in the top border when it fits, and in the box's first rows
 * when it doesn't. `lines` are plain text, wrapped to the box (an empty string
 * is a blank line). Every occurrence of `highlight` is shown in bold yellow.
 */
export function nextStepPanel(title, lines, { highlight } = {}) {
    const width = Math.max(40, Math.min(76, process.stdout.columns || 76));
    const textWidth = width - 5; // two borders, two spaces before, one after
    const emphasise = (s) =>
        highlight ? s.split(highlight).join(chalk.bold.yellow(highlight)) : s;
    const row = (styled, length) =>
        print(
            bar() +
                '  ' +
                styled +
                ' '.repeat(Math.max(0, textWidth - length)) +
                ' ' +
                bar()
        );
    const badge = chalk.bold.black.bgCyan(BADGE);
    const corner = chalk.gray(S_CORNER_TOP_RIGHT);
    const rule = (n) => chalk.gray(S_BAR_H.repeat(Math.max(0, n)));

    // `◇  ` + badge + `  ` + title + ` ` + rule + `╮`
    const titleInBorder = 3 + BADGE.length + 2 + title.length + 2 <= width;

    rail();
    if (titleInBorder) {
        const used = 3 + BADGE.length + 2 + title.length + 1;
        print(
            `${chalk.cyan(S_STEP_SUBMIT)}  ${badge}  ${chalk.bold(emphasise(title))} ` +
                rule(width - used - 1) +
                corner
        );
    } else {
        const used = 3 + BADGE.length + 1;
        print(
            `${chalk.cyan(S_STEP_SUBMIT)}  ${badge} ` +
                rule(width - used - 1) +
                corner
        );
    }
    row('', 0);
    if (!titleInBorder) {
        for (const part of wrapText(title, textWidth)) {
            row(chalk.bold(emphasise(part)), part.length);
        }
        row('', 0);
    }
    for (const line of lines) {
        for (const part of wrapText(line, textWidth)) {
            row(emphasise(part), part.length);
        }
    }
    row('', 0);
    print(
        chalk.gray(
            `${S_CONNECT_LEFT}${S_BAR_H.repeat(width - 2)}${S_CORNER_BOTTOM_RIGHT}`
        )
    );
}

// ─── Spinner ──────────────────────────────────────────────────────────────────

const SPINNER_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

/**
 * Starts a spinner with a label on the rail. Returns a stop function that
 * clears the line and prints a final status line.
 *
 * @param {string} label
 * @returns {{ stop: (finalMsg?: string, failed?: boolean) => void }}
 */
export function spinner(label) {
    // Don't spin in non-TTY environments (CI logs, pipes)
    if (!process.stdout.isTTY) {
        rail(`  ${label}...`);
        return {
            stop: (finalMsg) => {
                if (finalMsg) rail(`  ${finalMsg}`);
            },
        };
    }

    let i = 0;
    const interval = setInterval(() => {
        process.stdout.write(
            `\r${bar()}  ${chalk.cyan(SPINNER_FRAMES[i % SPINNER_FRAMES.length])} ${chalk.dim(label)}`
        );
        i++;
    }, 80);

    return {
        stop: (finalMsg, failed = false) => {
            clearInterval(interval);
            process.stdout.write('\r\x1b[K'); // clear the spinner line
            if (finalMsg) {
                const icon = failed ? chalk.red('✗') : chalk.green('✓');
                rail(`  ${icon} ${finalMsg}`);
            }
        },
    };
}
